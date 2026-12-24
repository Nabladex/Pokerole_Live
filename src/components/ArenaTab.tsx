import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  Heart,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Shield,
  SkipForward,
  Sparkles,
  Swords,
  Target,
  Trash2,
  UserPlus,
  Users,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import {
  COVER_CONFIGS,
  ENV_CHALLENGE_CONFIGS,
  FREE_SWITCHES_PER_ROUND,
  HAZARD_LABELS_IT,
  NEUTRAL_MANEUVERS,
  POKEBALL_CONFIGS,
  RANK_CONFIGS,
  SCENE_ENVIRONMENT_LABELS_IT,
  SCREEN_LABELS_IT,
  SOFT_MAX_ACTIONS_PER_ROUND,
  STATUS_LABELS_IT,
  TERRAIN_LABELS_IT,
  TIME_OF_DAY_LABELS_IT,
  TRANSFORMATION_LABELS_IT,
  activateDynamax,
  activateMegaEvolution,
  activateTerastallize,
  adjustCombatantActions,
  adjustInventory,
  advanceTurn,
  applyDamageToPokemon,
  applyItemToPokemon,
  applyNonStackingStatChange,
  applyPerishSongToCombatant,
  applyTransformToPokemon,
  applyVolatileBadges,
  attemptCapture,
  buildBattleVictorySummary,
  calculateAccuracyPool,
  calculateCaptureParameters,
  calculateDamagePool,
  calculateDerivedStats,
  calculateTrainerDerivedStats,
  canUseMoveAsPriorityReaction,
  canUserAdvanceTurn,
  canUserRespondToPendingReaction,
  checkOutOfRangeIntangibility,
  cleanPokemonAfterBattle,
  clearFlinchAfterAction,
  clearSwitchResetVolatiles,
  createDefaultTurnTracker,
  createEmptyBattlefield,
  createEmptyTransformation,
  createSubstituteForPokemon,
  createTrainerTurnEntry,
  delayActiveTurn,
  deriveCaptureFlagsFromSceneClock,
  detectEntryAbilityPrompt,
  detectMoveMultiHit,
  detectMoveRecoil,
  detectMoveTwoTurn,
  detectTwoTurnMove,
  doesMoveBypassSubstitute,
  evaluateTwoTurnMoveStart,
  evaluateWildEscape,
  extractBatonPassPayload,
  findNpcTrainerForPokemon,
  getAliveNpcTeamPokemon,
  getCombatDisobedienceInfo,
  getDefenderEffectiveAbilityForAttack,
  getDynamaxMoveNameIt,
  getEffectiveAbilityId,
  getEffectiveMoveFlags,
  getEffectiveMoveType,
  getInventoryCount,
  getMorphosynchroInfo,
  getMoveEffectivenessPreview,
  getNextActionNumberForEntry,
  getZMoveMaxEffects,
  hasAbility,
  inflictStatus,
  isImmuneToIndirectDamage,
  isOverRoundActionLimit,
  isOverRoundSwitchLimit,
  jumpToCombatantTurn,
  maintainMegaEvolution,
  normalizeSceneClock,
  normalizeTrainer,
  processEndOfRoundStatuses,
  recordCombatantAction,
  recruitWildByFriendship,
  removeCombatantFromTracker,
  replaceCombatantOnSwitch,
  resolveArenaTurnBannerState,
  resolveBallFetchRecovery,
  resolveContactStatusAbilities,
  resolveDynamicMoveBonus,
  resolveEntryHazardsOnSwitch,
  resolveMoxieOnKo,
  resolveMultiHitAttack,
  resolvePostMoveEffects,
  resolveReaction,
  resolveSpecialDamageFormula,
  resolveSpecialPostMoveEffects,
  revertTransformOnPokemon,
  rollAccuracy,
  rollCombatDisobedienceCheck,
  rollDamage,
  rollTurnTrackerInitiatives,
  shouldRestoreIceFace,
  sortTurnEntries,
  spendMoveWillPoint,
  startNextRoundInTracker,
  stripWildNicknameSuffix,
  upsertCombatantInTracker,
  type BatonPassPayload,
  type EvaluateWildEscapeResult,
  type TurnTrackerCombatantInput,
  type TurnTrackerSwitchInput,
  rollDicePool,
  rollEnvChallengeEndOfRound,
  rollInitiative,
  rollMorphosynchroStatusCure,
  rollPokemonManeuver,
  rollRecoilDamage,
  rollStatusRecovery,
  rollTrainerManeuver,
  tickTransformationEndOfRound,
  tickVolatileBadgesEndOfRound,
  type ArenaTurnBannerTone,
  type AccuracyRollResult,
  type CaptureAttemptResult,
  type DamageRollResult,
  type InitiativeRollResult,
  type NeutralManeuverId,
  type ReactionResult,
} from '../engine';
import {
  getHeldItemBattleMetadata,
  getHeldItemWarnings,
  isAirBalloonActive,
  isHeldItemActive,
  tryTriggerHeldBerry,
} from '../engine/heldItems';
import {
  getTypeRedirectAbility,
  hasTelepathyAbility,
} from '../engine/abilities';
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
import type { GameData } from '../hooks/useGameData';
import {
  applyEndOfRoundTickInArena,
  buildRoomCombatants,
  createPendingReactionBatch,
  createPendingReactionPrompt,
  formatPendingReactionPromptLog,
  formatPendingReactionResolutionLog,
  formatTurnTrackerLog,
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
  type BattleVictorySummary,
  type CombatLogEntry,
  type CombatantTurnEntry,
  type CombatantTurnSide,
  type CoverLevel,
  type DetailedStatModifiers,
  type EntryHazardId,
  type EnvChallengeId,
  type MasterArenaReactionRequest,
  type MasterBattleOptions,
  type MasterSwitchPokemonRequest,
  type MoveData,
  type NpcTrainer,
  type OneTapHitChecklist,
  type PendingEntryAbilityPrompt,
  type PendingReactionChoice,
  type PendingReactionPrompt,
  type PokeBallId,
  type PokemonInstance,
  type PokemonSpecies,
  type PokemonType,
  type ScreenId,
  type StatModifiers,
  type StatusAilmentId,
  type TargetRedirectionEffect,
  type TerrainId,
  type Trainer,
  type TurnTrackerState,
  type WeatherId,
} from '../types';
import {
  D6SuccessIcon,
  HpHeartIcon,
  MoveCategoryIcon,
  PokeballIcon,
  RankIcon,
  StatusIcon,
  WillShieldIcon,
} from './icons';
import { DiceTray } from './DiceTray';
import { PlayerArenaView, type PlayerCombatantGroup } from './PlayerArenaView';
import { PokemonSprite } from './PokemonSprite';
import { RankBadge } from './RankBadge';
import { TypeBadge } from './TypeBadge';

interface ArenaTabProps {
  data: GameData;
  pendingArenaRequest?:
    | MasterArenaReactionRequest
    | MasterSwitchPokemonRequest
    | null;
  arenaFocusToken?: number;
  onCompleteMasterRequest?: (outcome: string) => void;
  onDismissMasterRequest?: () => void;
}

type MasterArenaTabId = 'fight' | 'switch' | 'actions' | 'controls';

interface CombatantOwnerBadge {
  kind: 'player' | 'npc' | 'wild';
  label: string;
}

function resolveCombatantOwnerBadge(params: {
  pkmn: PokemonInstance | null;
  refId: string | null;
  isLive: boolean;
  roomCombatants: readonly RoomCombatant[];
  npcRoster: readonly NpcTrainer[];
  activeNpcTrainerId?: string | null;
  localTrainerName: string;
}): CombatantOwnerBadge {
  const {
    pkmn,
    refId,
    isLive,
    roomCombatants,
    npcRoster,
    activeNpcTrainerId,
    localTrainerName,
  } = params;
  if (pkmn) {
    const npc = findNpcTrainerForPokemon(
      npcRoster,
      pkmn.instanceId,
      activeNpcTrainerId,
    );
    if (npc) {
      return { kind: 'npc', label: npc.name };
    }
  }
  if (isLive && refId) {
    const rc = resolveRoomCombatant([...roomCombatants], refId);
    if (rc && rc.ownerId !== 'wild') {
      return { kind: 'player', label: rc.ownerName || 'Allenatore' };
    }
  }
  if (pkmn?.isWild) {
    return { kind: 'wild', label: 'Selvatico' };
  }
  if (!isLive && pkmn) {
    return { kind: 'player', label: localTrainerName || 'Allenatore' };
  }
  return { kind: 'wild', label: 'Selvatico' };
}

function formatCombatantDisplayName(
  pkmn: PokemonInstance | null | undefined,
  isNpcOwned = false,
): string {
  if (!pkmn) return '—';
  if (pkmn.isWild || isNpcOwned) {
    return stripWildNicknameSuffix(pkmn.nickname);
  }
  return pkmn.nickname;
}

const BALL_IDS: PokeBallId[] = [
  'poke-ball',
  'great-ball',
  'ultra-ball',
  'dusk-ball',
  'fast-ball',
  'heavy-ball',
  'quick-ball',
  'luxury-ball',
  'net-ball',
  'dive-ball',
  'timer-ball',
  'heal-ball',
  'repeat-ball',
  'premier-ball',
  'nest-ball',
  'safari-ball',
  'dynamax-ball',
  'master-ball',
];

const MODIFIER_KEYS: Array<{ key: keyof StatModifiers; label: string }> = [
  { key: 'strength', label: 'For' },
  { key: 'special', label: 'Spe' },
  { key: 'dexterity', label: 'Des' },
  { key: 'defense', label: 'Dif' },
  { key: 'spDefense', label: 'D.Sp' },
  { key: 'accuracy', label: 'Prec' },
];

const MODIFIER_LABELS_IT: Record<keyof StatModifiers, string> = {
  strength: 'Forza',
  special: 'Speciale',
  dexterity: 'Destrezza',
  defense: 'Difesa',
  spDefense: 'Dif. Sp.',
  accuracy: 'Precisione',
};

const STATUS_OPTIONS: StatusAilmentId[] = [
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

  const groupedRoomCombatants = useMemo(() => {
    if (!isLive) return [];
    const groups: Array<{
      key: string;
      label: string;
      items: RoomCombatant[];
    }> = [];
    const groupMap = new Map<string, RoomCombatant[]>();
    const groupLabels = new Map<string, string>();
    for (const c of roomCombatants) {
      let groupKey = c.ownerId;
      let label = c.isLocalOwner
        ? `Tua Squadra (${c.ownerName})`
        : `Squadra di ${c.ownerName}`;
      if (c.ownerId === 'wild') {
        const npc = findNpcTrainerForPokemon(
          activeNpcRoster,
          c.pokemon.instanceId,
          activeArena.activeNpcTrainerId,
        );
        if (npc) {
          groupKey = `npc:${npc.id}`;
          label = npc.name;
        } else {
          groupKey = 'wild';
          label = 'Selvatico';
        }
      }
      if (!groupMap.has(groupKey)) {
        groupMap.set(groupKey, []);
        groupLabels.set(groupKey, label);
      }
      groupMap.get(groupKey)!.push(c);
    }
    for (const [key, items] of groupMap.entries()) {
      groups.push({ key, label: groupLabels.get(key) ?? key, items });
    }
    return groups;
  }, [isLive, roomCombatants, activeNpcRoster, activeArena.activeNpcTrainerId]);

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

  const groupedLocalCombatants = useMemo(() => {
    const groups: Array<{
      key: string;
      label: string;
      items: PokemonInstance[];
    }> = [];
    const localTrainerLabel = trainer.name.trim() || 'Squadra';
    if (team.length > 0) {
      groups.push({
        key: 'team',
        label: localTrainerLabel,
        items: team,
      });
    }
    const npcSeen = new Set<string>();
    for (const npc of activeNpcRoster) {
      const members = npc.team.map((np) => {
        npcSeen.add(np.instanceId);
        return wildRoster.find((w) => w.instanceId === np.instanceId) ?? np;
      });
      if (members.length > 0) {
        groups.push({
          key: `npc:${npc.id}`,
          label: npc.name,
          items: members,
        });
      }
    }
    const trueWilds = wildRoster.filter((w) => !npcSeen.has(w.instanceId));
    if (trueWilds.length > 0) {
      groups.push({
        key: 'wild',
        label: 'Selvatico',
        items: trueWilds,
      });
    }
    return groups;
  }, [team, wildRoster, activeNpcRoster, trainer.name]);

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
  const [addCombatantRefId, setAddCombatantRefId] = useState<string>('');
  const [switchLimitWarning, setSwitchLimitWarning] = useState<string | null>(
    null,
  );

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
  const [victoryFormOverrides, setVictoryFormOverrides] = useState<{
    key: string;
    money: number;
    tp: number;
    cleanArena: boolean;
    selectedPlayerIds: string[];
  } | null>(null);
  const [lastCapturedWildInfo, setLastCapturedWildInfo] = useState<{
    pokemonId: string;
    name: string;
    isBossOrAlpha: boolean;
    round: number;
  } | null>(null);
  const [escapeMasterOverride, setEscapeMasterOverride] = useState(false);
  const [lastWildEscapeResult, setLastWildEscapeResult] =
    useState<EvaluateWildEscapeResult | null>(null);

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

  const koNpcPrompt = useMemo(() => {
    const checkSlot = (
      side: 'attacker' | 'defender',
      pkmn: PokemonInstance | null,
      refId: string | null,
    ) => {
      if (!pkmn || !refId || pkmn.currentHp > 0) return null;
      const npc = findNpcTrainerForPokemon(
        activeNpcRoster,
        pkmn.instanceId,
        activeArena.activeNpcTrainerId,
      );
      if (!npc) return null;
      const aliveMembers = getAliveNpcTeamPokemon(npc);
      if (aliveMembers.length === 0) return null;
      return {
        side,
        koPokemon: pkmn,
        koRefId: refId,
        npcTrainer: npc,
        aliveMembers,
        totalCount: npc.team.length,
      };
    };
    return (
      checkSlot('defender', defender, defenderRefId) ??
      checkSlot('attacker', attacker, attackerRefId)
    );
  }, [
    activeNpcRoster,
    activeArena.activeNpcTrainerId,
    attacker,
    attackerRefId,
    defender,
    defenderRefId,
  ]);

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

  const victoryCandidate = useMemo<{
    key: string;
    summary: BattleVictorySummary;
    reasonLabel: string;
  } | null>(() => {
    // Collect participant player-side Pokémon IDs
    const participantIds = new Set<string>();
    for (const entry of activeTurnTracker.entries) {
      if (entry.entityKind === 'trainer' || entry.side !== 'players') continue;
      if (isLive) {
        const c = roomCombatants.find((rc) => rc.refId === entry.refId);
        if (c && c.ownerId !== 'wild') participantIds.add(c.pokemon.instanceId);
      } else {
        const p = team.find((tp) => tp.instanceId === entry.refId);
        if (p) participantIds.add(p.instanceId);
      }
    }
    if (isLive) {
      if (attackerCombatant && attackerCombatant.ownerId !== 'wild') {
        participantIds.add(attackerCombatant.pokemon.instanceId);
      }
      if (defenderCombatant && defenderCombatant.ownerId !== 'wild') {
        participantIds.add(defenderCombatant.pokemon.instanceId);
      }
    } else {
      if (attacker && !attacker.isWild) participantIds.add(attacker.instanceId);
      if (defender && !defender.isWild) participantIds.add(defender.instanceId);
    }
    if (participantIds.size === 0 && !isLive) {
      for (const p of team) {
        if (p.currentHp > 0) participantIds.add(p.instanceId);
      }
    }
    const participantList = Array.from(participantIds);

    // 1. NPC battle victory: all Pokémon in activeNpcTrainer.team are KO
    if (
      activeNpcTrainer &&
      activeNpcTrainer.team.length > 0 &&
      activeNpcTrainer.team.every((p) => p.currentHp <= 0)
    ) {
      const key = `npc:${activeNpcTrainer.id}:${activeNpcTrainer.team.map((p) => p.instanceId).join(',')}`;
      return {
        key,
        summary: buildBattleVictorySummary({
          encounterKind: 'npc',
          npcTrainer: activeNpcTrainer,
          participantPokemonIds: participantList,
          grantVictory: true,
        }),
        reasonLabel: `Squadra di ${activeNpcTrainer.name} sconfitta`,
      };
    }

    // 2. Wild battle victory: at least 1 wild opponent involved and all wild opponents are KO or just captured
    if (!activeNpcTrainer) {
      const wildMap = new Map<string, PokemonInstance>();
      if (isLive) {
        for (const entry of activeTurnTracker.entries) {
          if (entry.entityKind === 'trainer' || entry.side !== 'foes') continue;
          const c = roomCombatants.find((rc) => rc.refId === entry.refId);
          if (c && c.ownerId === 'wild') {
            wildMap.set(c.pokemon.instanceId, c.pokemon);
          }
        }
        if (defenderCombatant && defenderCombatant.ownerId === 'wild') {
          wildMap.set(
            defenderCombatant.pokemon.instanceId,
            defenderCombatant.pokemon,
          );
        }
        if (attackerCombatant && attackerCombatant.ownerId === 'wild') {
          wildMap.set(
            attackerCombatant.pokemon.instanceId,
            attackerCombatant.pokemon,
          );
        }
      } else {
        for (const entry of activeTurnTracker.entries) {
          if (entry.entityKind === 'trainer' || entry.side !== 'foes') continue;
          const p = allLocalCombatants.find(
            (cp) => cp.instanceId === entry.refId,
          );
          if (p && p.isWild) wildMap.set(p.instanceId, p);
        }
        if (localDefender?.isWild) {
          wildMap.set(localDefender.instanceId, localDefender);
        }
        if (localAttacker?.isWild) {
          wildMap.set(localAttacker.instanceId, localAttacker);
        }
      }

      const wildOpponents = Array.from(wildMap.values());
      const allWildDefeatedOrCaught =
        wildOpponents.length > 0 &&
        wildOpponents.every(
          (p) =>
            p.currentHp <= 0 ||
            p.instanceId === lastCapturedWildInfo?.pokemonId,
        );
      const lastWildWasJustCaptured =
        wildOpponents.length === 0 && lastCapturedWildInfo !== null;

      if (allWildDefeatedOrCaught || lastWildWasJustCaptured) {
        const isBossOrAlphaWild =
          wildOpponents.some(
            (p) => p.isAlpha || p.specialWildTag === 'boss',
          ) || Boolean(lastCapturedWildInfo?.isBossOrAlpha);
        const ids = Array.from(
          new Set([
            ...wildOpponents.map((p) => p.instanceId),
            ...(lastCapturedWildInfo ? [lastCapturedWildInfo.pokemonId] : []),
          ]),
        ).sort();
        const key = `wild:${ids.join(',')}`;
        return {
          key,
          summary: buildBattleVictorySummary({
            encounterKind: 'wild',
            isBossOrAlphaWild,
            participantPokemonIds: participantList,
            grantVictory: true,
          }),
          reasonLabel: lastCapturedWildInfo
            ? `${lastCapturedWildInfo.name} catturato!`
            : wildOpponents.length > 1
              ? `Tutti i ${wildOpponents.length} selvatici sconfitti`
              : `${wildOpponents[0]?.nickname ?? 'Selvatico'} sconfitto`,
        };
      }
    }

    return null;
  }, [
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
  ]);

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
  const [ballFetchMsg, setBallFetchMsg] = useState<string | null>(null);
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
  const [inCaveOverride, setInCaveOverride] = useState<boolean | null>(null);
  const [isNightOverride, setIsNightOverride] = useState<boolean | null>(null);
  const [inWaterOverride, setInWaterOverride] = useState<boolean | null>(null);
  const {
    inCave,
    isNight,
    inWater,
    hasOverride: hasCaptureEnvOverride,
  } = deriveCaptureFlagsFromSceneClock(activeSceneClock, {
    inCave: inCaveOverride,
    isNight: isNightOverride,
    inWater: inWaterOverride,
  });
  const [consumeBallFromBag, setConsumeBallFromBag] = useState(true);
  const [teraSelect, setTeraSelect] = useState<PokemonType>('Fire');
  const [useZMoveNext, setUseZMoveNext] = useState(false);
  const [throwRollResult, setThrowRollResult] =
    useState<RoomThrowRollResult | null>(null);
  const [captureResult, setCaptureResult] =
    useState<CaptureAttemptResult | null>(null);
  const [addedCaughtMsg, setAddedCaughtMsg] = useState<string | null>(null);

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
  const addingCaughtRef = useRef(false);
  const clashAppliedRef = useRef(false);
  const endRoundInFlightRef = useRef(false);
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
  const [addCaughtBusy, setAddCaughtBusy] = useState(false);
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

  const allyBenchCandidates = useMemo(() => {
    const activeSet = new Set(battleSides.allActiveIds);
    if (isLive) {
      return roomCombatants
        .filter(
          (c) =>
            c.ownerId !== 'wild' &&
            c.pokemon.currentHp > 0 &&
            !activeSet.has(c.refId),
        )
        .map((c) => ({
          refId: c.refId,
          pokemon: c.pokemon,
          ownerId: c.ownerId,
          label: `${c.pokemon.nickname} (${c.ownerName} · ${c.pokemon.currentHp} PS)`,
        }));
    }
    return team
      .filter((p) => p.currentHp > 0 && !activeSet.has(p.instanceId))
      .map((p) => ({
        refId: p.instanceId,
        pokemon: p,
        ownerId: 'local-player',
        label: `${p.nickname} (${p.currentHp} PS)`,
      }));
  }, [battleSides.allActiveIds, isLive, roomCombatants, team]);

  const foeBenchCandidates = useMemo(() => {
    const activeSet = new Set(battleSides.allActiveIds);
    if (isLive) {
      return roomCombatants
        .filter(
          (c) =>
            c.ownerId === 'wild' &&
            c.pokemon.currentHp > 0 &&
            !activeSet.has(c.refId),
        )
        .map((c) => {
          const npc = findNpcTrainerForPokemon(
            activeNpcRoster,
            c.pokemon.instanceId,
            activeArena.activeNpcTrainerId,
          );
          const displayName = formatCombatantDisplayName(
            c.pokemon,
            Boolean(npc),
          );
          const ownerTag = npc ? npc.name : 'Selvatico';
          return {
            refId: c.refId,
            pokemon: c.pokemon,
            ownerId: 'wild',
            label: `${displayName} (${ownerTag} · ${c.pokemon.currentHp} PS)`,
          };
        });
    }
    const seen = new Set<string>();
    const list: Array<{
      refId: string;
      pokemon: PokemonInstance;
      ownerId: string;
      label: string;
    }> = [];
    for (const npc of activeNpcRoster) {
      for (const np of npc.team) {
        const liveMon =
          wildRoster.find((w) => w.instanceId === np.instanceId) ?? np;
        if (
          liveMon.currentHp > 0 &&
          !activeSet.has(liveMon.instanceId) &&
          !seen.has(liveMon.instanceId)
        ) {
          seen.add(liveMon.instanceId);
          list.push({
            refId: liveMon.instanceId,
            pokemon: liveMon,
            ownerId: 'wild',
            label: `${formatCombatantDisplayName(liveMon, true)} (${npc.name} · ${liveMon.currentHp} PS)`,
          });
        }
      }
    }
    for (const w of wildRoster) {
      if (w.currentHp > 0 && !activeSet.has(w.instanceId) && !seen.has(w.instanceId)) {
        seen.add(w.instanceId);
        list.push({
          refId: w.instanceId,
          pokemon: w,
          ownerId: 'wild',
          label: `${formatCombatantDisplayName(w)} (Selvatico · ${w.currentHp} PS)`,
        });
      }
    }
    return list;
  }, [
    battleSides.allActiveIds,
    isLive,
    roomCombatants,
    wildRoster,
    activeNpcRoster,
    activeArena.activeNpcTrainerId,
  ]);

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

  const resolveAbilityNameIt = (abilityId: string): string => {
    const exact = data.abilitiesMap[abilityId];
    if (exact) return exact.nameIt;
    const norm = abilityId.trim().toLowerCase();
    const found = data.abilities.find(
      (a) =>
        a.id.toLowerCase() === norm ||
        a.name.toLowerCase() === norm ||
        a.nameIt.toLowerCase() === norm,
    );
    return found?.nameIt ?? abilityId;
  };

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

  const selectedMoveFormulaPills = useMemo(() => {
    if (!selectedMove || !attacker) return [];
    const pills: Array<{ kind: 'formula' | 'dynamic'; text: string }> = [];
    if (defender) {
      const special = resolveSpecialDamageFormula({
        move: selectedMove,
        attacker,
        defender,
      });
      if (special) {
        pills.push({
          kind: 'formula',
          text: `📐 Formula Speciale: ${special.labelIt}`,
        });
      }
      if (attackerDerived && defenderDerived) {
        const dynamic = resolveDynamicMoveBonus({
          move: selectedMove,
          attacker,
          defender,
          attackerSpecies,
          defenderSpecies,
          attackerDexterity: attackerDerived.effectiveDexterity,
          defenderDexterity: defenderDerived.effectiveDexterity,
          attackerModifiers: activeArena.attackerModifiers,
          defenderModifiers: activeArena.defenderModifiers,
          weather: activeWeather,
          itemsMap: data.itemsMap,
        });
        if (
          dynamic.bonusDice !== 0 ||
          dynamic.notes.length > 0 ||
          dynamic.knockOffDefenderItem
        ) {
          const desc =
            dynamic.notes.length > 0
              ? dynamic.notes.join(' • ')
              : `${dynamic.bonusDice > 0 ? `+${dynamic.bonusDice}` : dynamic.bonusDice} d6`;
          pills.push({
            kind: 'dynamic',
            text: `⚡ Bonus Dinamico: ${desc}`,
          });
        }
      }
    }
    const specialPost = resolveSpecialPostMoveEffects({
      move: selectedMove,
      attacker,
      defender: defender ?? undefined,
      attackerTypes: attackerSpecies?.types,
      defenderTypes: defenderSpecies?.types,
      attackerMaxHp: attackerDerived?.maxHp,
      attackerTransform: activeBattlefield.attackerTransform,
      defenderTransform: activeBattlefield.defenderTransform,
    });
    if (specialPost.eventsIt.length > 0) {
      pills.push({
        kind: 'formula',
        text: `📐 Formula Speciale: ${specialPost.eventsIt[0]}`,
      });
    }
    return pills;
  }, [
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
  ]);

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

  const captureParams = useMemo(() => {
    if (!defender || !defenderSpecies) return null;
    return calculateCaptureParameters(defender, defenderSpecies, effectiveBallId, {
      inCave,
      isNight,
      inWater,
      round: activeArena.round,
      defenseMode: activeDefenseMode,
    });
  }, [
    defender,
    defenderSpecies,
    effectiveBallId,
    inCave,
    isNight,
    inWater,
    activeArena.round,
    activeDefenseMode,
  ]);

  // Unified mutation dispatchers (Firestore Live Room vs Local Store)
  const sanitizeTwoTurnState = (p: PokemonInstance): PokemonInstance => {
    if (!p.chargingMove && !p.outOfRange) return p;
    const isInterrupted =
      p.currentHp <= 0 ||
      Boolean(p.flinched) ||
      p.statuses.some((s) => s.id === 'sleep' || s.id === 'frozen');
    if (!isInterrupted) return p;
    return {
      ...p,
      chargingMove: null,
      outOfRange: null,
    };
  };

  const buildCombatLogEntry = (
    kind: CombatLogEntry['kind'],
    text: string,
    suffix = '',
  ): CombatLogEntry => ({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${suffix}`,
    timestamp: new Date().toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
    round: activeArena.round,
    kind,
    text,
  });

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

  const resolveCombatantByRef = (refId: string | null): PokemonInstance | null => {
    if (!refId) return null;
    if (isLive) {
      return resolveRoomCombatant(roomCombatants, refId)?.pokemon ?? null;
    }
    return (
      allLocalCombatants.find((p) => p.instanceId === refId) ??
      combatantsById[refId] ??
      null
    );
  };

  const resolveTrainerEntryHp = (entry: CombatantTurnEntry): number => {
    const isSelfTrainer =
      entry.refId === 'trainer:local' ||
      (isLive && roomPlayerId && entry.ownerId === roomPlayerId);
    if (isSelfTrainer) {
      const normT = normalizeTrainer(trainer);
      return normT.currentHp ?? Math.max(1, (normT.vitality ?? 1) + 4);
    }
    return 5;
  };

  const buildHpByRefId = (
    overrides?: Record<string, number>,
  ): Record<string, number> => {
    const map: Record<string, number> = {};
    if (isLive) {
      for (const c of roomCombatants) {
        map[c.refId] = c.pokemon.currentHp;
      }
    } else {
      for (const p of allLocalCombatants) {
        map[p.instanceId] = p.currentHp;
      }
    }
    for (const entry of activeTurnTracker.entries) {
      if (entry.entityKind === 'trainer') {
        map[entry.refId] = resolveTrainerEntryHp(entry);
      }
    }
    if (overrides) {
      for (const [k, v] of Object.entries(overrides)) {
        map[k] = v;
      }
    }
    return map;
  };

  const hpByRefId = useMemo(() => {
    const map: Record<string, number> = {};
    if (isLive) {
      for (const c of roomCombatants) {
        map[c.refId] = c.pokemon.currentHp;
      }
    } else {
      for (const p of allLocalCombatants) {
        map[p.instanceId] = p.currentHp;
      }
    }
    const normT = normalizeTrainer(trainer);
    const selfTrainerHp =
      normT.currentHp ?? Math.max(1, (normT.vitality ?? 1) + 4);
    for (const entry of activeTurnTracker.entries) {
      if (entry.entityKind === 'trainer') {
        const isSelfTrainer =
          entry.refId === 'trainer:local' ||
          (isLive && roomPlayerId && entry.ownerId === roomPlayerId);
        map[entry.refId] = isSelfTrainer ? selfTrainerHp : 5;
      }
    }
    return map;
  }, [
    isLive,
    roomCombatants,
    allLocalCombatants,
    activeTurnTracker.entries,
    trainer,
    roomPlayerId,
  ]);

  const nextTurnPreview = useMemo(() => {
    if (!activeTurnTracker.active) return null;
    return advanceTurn(activeTurnTracker, hpByRefId, { trickRoomActive });
  }, [activeTurnTracker, hpByRefId, trickRoomActive]);

  const buildTurnCombatantInput = (
    refId: string,
  ): TurnTrackerCombatantInput | null => {
    const isAtkRef = refId === attackerRefId;
    const isDefRef = refId === defenderRefId;
    const sideMods = isAtkRef
      ? activeArena.attackerModifiers
      : isDefRef
        ? activeArena.defenderModifiers
        : undefined;
    const derivedOpts = {
      weather: activeWeather,
      terrain: activeBattlefield.terrain,
      tailwindActive: isAtkRef
        ? (activeBattlefield.attackerTailwindRounds ?? 0) > 0
        : isDefRef
          ? (activeBattlefield.defenderTailwindRounds ?? 0) > 0
          : false,
    };
    if (isLive) {
      const rc = resolveRoomCombatant(roomCombatants, refId);
      if (!rc) return null;
      const sp = data.speciesMap[rc.pokemon.speciesId];
      if (!sp) return null;
      const dv = calculateDerivedStats(
        rc.pokemon,
        sp,
        activeDefenseMode,
        sideMods,
        derivedOpts,
      );
      const side: CombatantTurnSide = rc.ownerId === 'wild' ? 'foes' : 'players';
      return {
        refId: rc.refId,
        ownerId: rc.ownerId,
        displayName: rc.pokemon.nickname,
        side,
        baseInitiative: dv.baseInitiative,
        currentHp: rc.pokemon.currentHp,
      };
    }
    const pkmn = allLocalCombatants.find((p) => p.instanceId === refId);
    if (!pkmn) return null;
    const sp = data.speciesMap[pkmn.speciesId];
    if (!sp) return null;
    const dv = calculateDerivedStats(
      pkmn,
      sp,
      activeDefenseMode,
      sideMods,
      derivedOpts,
    );
    const isPlayerSide = team.some((p) => p.instanceId === refId);
    return {
      refId: pkmn.instanceId,
      ownerId: isPlayerSide ? 'local-player' : 'wild',
      displayName: pkmn.nickname,
      side: isPlayerSide ? 'players' : 'foes',
      baseInitiative: dv.baseInitiative,
      currentHp: pkmn.currentHp,
    };
  };

  const syncTurnTrackerUpdate = (params: {
    tracker: TurnTrackerState;
    round?: number;
    attackerId?: string | null;
    defenderId?: string | null;
    attackerActionNumber?: number;
    defenderActionNumber?: number;
    clearPendingReaction?: boolean;
    logEntry?: { kind: CombatLogEntry['kind']; text: string };
  }) => {
    if (isLive) {
      void setRoomTurnTracker({
        tracker: params.tracker,
        ...(params.round !== undefined ? { round: params.round } : {}),
        ...(params.attackerId !== undefined
          ? { attackerId: params.attackerId }
          : {}),
        ...(params.defenderId !== undefined
          ? { defenderId: params.defenderId }
          : {}),
        ...(params.attackerActionNumber !== undefined
          ? { attackerActionNumber: params.attackerActionNumber }
          : {}),
        ...(params.defenderActionNumber !== undefined
          ? { defenderActionNumber: params.defenderActionNumber }
          : {}),
        ...(params.clearPendingReaction ? { pendingReaction: null } : {}),
        ...(params.logEntry ? { logEntry: params.logEntry } : {}),
      });
    } else {
      applyTurnSelectionToArena({
        tracker: params.tracker,
        ...(params.round !== undefined ? { round: params.round } : {}),
        ...(params.attackerId !== undefined
          ? { attackerId: params.attackerId }
          : {}),
        ...(params.defenderId !== undefined
          ? { defenderId: params.defenderId }
          : {}),
        ...(params.attackerActionNumber !== undefined
          ? { attackerActionNumber: params.attackerActionNumber }
          : {}),
        ...(params.defenderActionNumber !== undefined
          ? { defenderActionNumber: params.defenderActionNumber }
          : {}),
        ...(params.clearPendingReaction ? { clearPendingReaction: true } : {}),
      });
      if (params.logEntry) {
        appendCombatLog(params.logEntry.kind, params.logEntry.text);
      }
    }
  };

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

  const incrementCombatantActions = (
    refId: string | null,
    side: 'attacker' | 'defender' | null,
    count = 1,
  ) => {
    if (!refId || !isTrackerAutoCounting || count <= 0) return;
    if (!activeTurnTracker.entries.some((e) => e.refId === refId)) return;
    if (isLive) {
      void adjustRoomCombatantActions(refId, { count });
    } else {
      const nextTracker = recordCombatantAction(activeTurnTracker, refId, count);
      const updatedEntry = nextTracker.entries.find((e) => e.refId === refId);
      applyTurnSelectionToArena({
        tracker: nextTracker,
        ...(side === 'attacker' && updatedEntry
          ? { attackerActionNumber: getNextActionNumberForEntry(updatedEntry) }
          : {}),
        ...(side === 'defender' && updatedEntry
          ? { defenderActionNumber: getNextActionNumberForEntry(updatedEntry) }
          : {}),
      });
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

  const handleAttemptWildEscape = (masterOverride = escapeMasterOverride) => {
    if (!attacker || !defender) return;
    const res = evaluateWildEscape(attacker, defender, { masterOverride });
    if (res.canAttempt && isTrackerAutoCounting) {
      const targetRef = activeTurnTracker.activeTurnRefId ?? attackerRefId;
      const targetSide =
        targetRef === attackerRefId
          ? 'attacker'
          : targetRef === defenderRefId
            ? 'defender'
            : null;
      incrementCombatantActions(targetRef, targetSide, 1);
    }
    logCombatEvent('info', res.summaryText);
    setLastWildEscapeResult(res);
  };

  const handleRollCombatDisobedience = () => {
    if (!attacker || !attackerOwnerTrainer) return;
    const res = rollCombatDisobedienceCheck(attacker, attackerOwnerTrainer);
    logCombatEvent('status', res.summaryIt);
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

  const handleStartBattleRollInitiatives = () => {
    const collected = new Map<string, TurnTrackerCombatantInput>();
    const addByRef = (refId: string | null | undefined) => {
      if (!refId || collected.has(refId)) return;
      const input = buildTurnCombatantInput(refId);
      if (input) collected.set(refId, input);
    };

    for (const refId of battleSides.allActiveIds) {
      const m = resolveCombatantByRef(refId);
      if (m && m.currentHp > 0) addByRef(refId);
    }

    if (isLive) {
      if (attackerCombatant && attackerCombatant.pokemon.currentHp > 0) {
        addByRef(attackerCombatant.refId);
      }
      if (defenderCombatant && defenderCombatant.pokemon.currentHp > 0) {
        addByRef(defenderCombatant.refId);
      }
      for (const group of groupedRoomCombatants) {
        if (group.key === 'wild') {
          for (const c of group.items) {
            if (c.pokemon.currentHp > 0 && c.pokemon.isWild) {
              addByRef(c.refId);
            }
          }
        } else if (group.key.startsWith('npc:')) {
          const npcId = group.key.slice(4);
          if (activeNpcTrainer && npcId === activeNpcTrainer.id) {
            const activeNpcIds = new Set(
              activeNpcTrainer.team.map((p) => p.instanceId),
            );
            const alreadyHasNpcMember = group.items.some(
              (c) =>
                activeNpcIds.has(c.pokemon.instanceId) &&
                collected.has(c.refId),
            );
            if (!alreadyHasNpcMember) {
              const firstAliveNpc = group.items.find(
                (c) =>
                  activeNpcIds.has(c.pokemon.instanceId) &&
                  c.pokemon.currentHp > 0,
              );
              if (firstAliveNpc) addByRef(firstAliveNpc.refId);
            }
          }
        } else {
          const alreadyHasOwner = group.items.some((c) =>
            collected.has(c.refId),
          );
          if (!alreadyHasOwner) {
            const firstAlive = group.items.find((c) => c.pokemon.currentHp > 0);
            if (firstAlive) addByRef(firstAlive.refId);
          }
        }
      }
      if (collected.size === 0) {
        addByRef(attackerCombatant?.refId);
        addByRef(defenderCombatant?.refId);
      }
    } else {
      if (localAttacker && localAttacker.currentHp > 0) {
        addByRef(localAttacker.instanceId);
      } else {
        const firstTeamAlive = team.find((p) => p.currentHp > 0);
        if (firstTeamAlive) addByRef(firstTeamAlive.instanceId);
      }
      if (localDefender && localDefender.currentHp > 0) {
        addByRef(localDefender.instanceId);
      }
      for (const w of wildRoster) {
        if (w.currentHp > 0) addByRef(w.instanceId);
      }
      if (collected.size === 0) {
        addByRef(localAttacker?.instanceId);
        addByRef(localDefender?.instanceId);
      }
    }

    const inputs = Array.from(collected.values());
    if (inputs.length === 0) return;

    const nextTracker = rollTurnTrackerInitiatives(inputs, {
      round: activeArena.round,
      trickRoomActive,
    });
    const firstAliveRefId = nextTracker.activeTurnRefId;
    const firstAliveEntry = nextTracker.entries.find(
      (e) => e.refId === firstAliveRefId,
    );

    let suggestedDefenderId: string | undefined;
    if (firstAliveEntry) {
      const otherSide: CombatantTurnSide =
        firstAliveEntry.side === 'players' ? 'foes' : 'players';
      const aliveOpponents = nextTracker.entries.filter(
        (e) =>
          e.entityKind !== 'trainer' &&
          e.side === otherSide &&
          (hpByRefId[e.refId] ?? 1) > 0,
      );
      if (aliveOpponents.length === 1) {
        suggestedDefenderId = aliveOpponents[0].refId;
      }
    }

    setSwitchLimitWarning(null);
    setLastCapturedWildInfo(null);
    setLastWildEscapeResult(null);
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
    patchLiveBattle({
      accuracyResult: null,
      reactionResult: null,
      damageResult: null,
      damageApplied: false,
      effectsApplied: false,
    });

    syncTurnTrackerUpdate({
      tracker: nextTracker,
      ...(firstAliveRefId && firstAliveEntry?.entityKind !== 'trainer'
        ? { attackerId: firstAliveRefId }
        : {}),
      ...(suggestedDefenderId ? { defenderId: suggestedDefenderId } : {}),
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      clearPendingReaction: true,
      logEntry: {
        kind: 'info',
        text: formatTurnTrackerLog({
          event: 'roll',
          round: nextTracker.round,
          actorName: firstAliveEntry?.displayName,
        }),
      },
    });

    // Detect & enqueue entry ability prompts for all combatants entering battle (2v2/Horde multi-target aware)
    const startAllyIds = inputs
      .filter((i) => i.side === 'players')
      .map((i) => i.refId);
    const startFoeIds = inputs
      .filter((i) => i.side === 'foes')
      .map((i) => i.refId);
    const startSides = resolveBattleSides({
      attackerId: startAllyIds[0] ?? firstAliveRefId ?? null,
      defenderId: startFoeIds[0] ?? suggestedDefenderId ?? null,
      battlefield: syncBattlefieldSides(
        activeBattlefield,
        startAllyIds.length > 0 ? startAllyIds : battleSides.allySideIds,
        startFoeIds.length > 0 ? startFoeIds : battleSides.foeSideIds,
        battleSides.format,
      ),
    });

    const enteringCombatants: Array<{
      refId: string;
      pokemon: PokemonInstance;
      side: 'attacker' | 'defender' | 'player' | 'foe';
    }> = [];
    for (const inp of inputs) {
      const pkmn = resolveCombatantByRef(inp.refId);
      if (!pkmn || pkmn.currentHp <= 0) continue;
      const side: 'attacker' | 'defender' | 'player' | 'foe' =
        inp.refId === firstAliveRefId
          ? 'attacker'
          : inp.refId === suggestedDefenderId
            ? 'defender'
            : inp.side === 'players'
              ? 'player'
              : 'foe';
      enteringCombatants.push({ refId: inp.refId, pokemon: pkmn, side });
    }

    const multiEntryPrompts = detectMultiEntryAbilities({
      enteringCombatants,
      sides: startSides,
      combatantsById,
      speciesById: data.speciesMap,
      activeBattlefield: {
        terrain: activeBattlefield.terrain,
        weather: activeWeather,
      },
      itemsById: data.itemsMap,
    });
    if (multiEntryPrompts.length > 0) {
      if (isLive) {
        void enqueueRoomEntryAbilityPrompts(multiEntryPrompts);
      } else {
        enqueueEntryAbilityPrompts(multiEntryPrompts);
      }
    }
  };

  const handleAddCombatantToTracker = (refId: string) => {
    if (!refId) return;
    if (refId.startsWith('trainer:')) {
      let trainerEntry: CombatantTurnEntry | null = null;
      if (refId === 'trainer:local') {
        const normT = normalizeTrainer(trainer);
        trainerEntry = createTrainerTurnEntry(normT, {
          refId: 'trainer:local',
          trainerId: 'local',
          side: 'players',
          displayName: normT.name.trim() || 'Allenatore',
        });
      } else if (refId.startsWith('trainer:player:')) {
        const pid = refId.slice('trainer:player:'.length);
        const p = roomDoc?.players?.[pid];
        if (p) {
          const isSelf = pid === roomPlayerId;
          const tSource = isSelf
            ? normalizeTrainer(trainer)
            : {
                name: p.trainerName,
                dexterity: 2,
                skills: { athletic: 1, alert: 1 },
              };
          trainerEntry = createTrainerTurnEntry(tSource, {
            refId,
            ownerId: pid,
            trainerId: pid,
            side: 'players',
            displayName: p.trainerName,
          });
        }
      } else if (refId.startsWith('trainer:npc:')) {
        const npcId = refId.slice('trainer:npc:'.length);
        const npc = activeNpcRoster.find((n) => n.id === npcId);
        if (npc) {
          trainerEntry = createTrainerTurnEntry(
            {
              name: npc.name,
              dexterity: 2,
              skills: { athletic: 1, alert: 1 },
            },
            {
              refId,
              trainerId: npc.id,
              side: 'foes',
              displayName: `${npc.name} (PNG)`,
            },
          );
        }
      }
      if (!trainerEntry) return;
      const baseTracker = activeTurnTracker.active
        ? activeTurnTracker
        : { ...activeTurnTracker, active: true };
      const filtered = baseTracker.entries.filter(
        (e) => e.refId !== trainerEntry.refId,
      );
      const nextEntries = sortTurnEntries([...filtered, trainerEntry], {
        trickRoomActive,
      });
      const nextTracker: TurnTrackerState = {
        ...baseTracker,
        active: true,
        entries: nextEntries,
        activeTurnRefId: baseTracker.activeTurnRefId ?? trainerEntry.refId,
      };
      setAddCombatantRefId('');
      syncTurnTrackerUpdate({
        tracker: nextTracker,
        logEntry: {
          kind: 'info',
          text: `🧑 ${trainerEntry.displayName} entra nell'ordine turni (Iniz. ${trainerEntry.initiativeTotal}).`,
        },
      });
      return;
    }

    const input = buildTurnCombatantInput(refId);
    if (!input) return;
    const baseTracker = activeTurnTracker.active
      ? activeTurnTracker
      : { ...activeTurnTracker, active: true };
    const nextTracker = upsertCombatantInTracker(baseTracker, input, {
      trickRoomActive,
    });
    const addedEntry = nextTracker.entries.find((e) => e.refId === refId);
    setAddCombatantRefId('');
    syncTurnTrackerUpdate({
      tracker: nextTracker,
      logEntry: {
        kind: 'info',
        text: `➕ ${input.displayName} entra nell'ordine turni (Iniz. ${addedEntry?.initiativeTotal ?? input.baseInitiative}).`,
      },
    });
  };

  const handleRemoveCombatantFromTracker = (refId: string) => {
    const removed = activeTurnTracker.entries.find((e) => e.refId === refId);
    const nextTracker = removeCombatantFromTracker(
      activeTurnTracker,
      refId,
      buildHpByRefId(),
      { trickRoomActive },
    );
    const nextActiveEntry = nextTracker.entries.find(
      (e) => e.refId === nextTracker.activeTurnRefId,
    );
    syncTurnTrackerUpdate({
      tracker: nextTracker,
      ...(activeTurnTracker.activeTurnRefId === refId &&
      nextActiveEntry &&
      nextActiveEntry.entityKind !== 'trainer'
        ? {
            attackerId: nextActiveEntry.refId,
            attackerActionNumber: getNextActionNumberForEntry(nextActiveEntry),
          }
        : {}),
      logEntry: removed
        ? {
            kind: 'info',
            text: `✖️ ${removed.displayName} rimosso dalla barra turni.`,
          }
        : undefined,
    });
  };

  const handleJumpToTurn = (refId: string) => {
    const nextTracker = jumpToCombatantTurn(activeTurnTracker, refId);
    const targetEntry = nextTracker.entries.find((e) => e.refId === refId);
    if (!targetEntry) return;
    setHitResolved(false);
    setWillSpentForRoll(false);
    setOverrideOutOfRange(false);
    patchLiveBattle({
      accuracyResult: null,
      reactionResult: null,
      damageResult: null,
      damageApplied: false,
      effectsApplied: false,
    });
    syncTurnTrackerUpdate({
      tracker: nextTracker,
      ...(targetEntry.entityKind !== 'trainer'
        ? {
            attackerId: refId,
            attackerActionNumber: getNextActionNumberForEntry(targetEntry),
          }
        : {}),
      clearPendingReaction: true,
      logEntry: {
        kind: 'info',
        text: formatTurnTrackerLog({
          event: 'jump',
          actorName: targetEntry.displayName,
        }),
      },
    });
  };

  const handleAdjustTrackerActions = (refId: string, delta: number) => {
    if (delta === 0) return;
    if (isLive) {
      void adjustRoomCombatantActions(refId, { delta });
    } else {
      const nextTracker = adjustCombatantActions(activeTurnTracker, refId, delta);
      const entry = nextTracker.entries.find((e) => e.refId === refId);
      setArenaTurnTracker(nextTracker);
      if (entry) {
        const nextNum = getNextActionNumberForEntry(entry);
        if (refId === attackerRefId) setArenaActionNumber('attacker', nextNum);
        if (refId === defenderRefId) setArenaActionNumber('defender', nextNum);
      }
    }
  };

  const handleDelayActiveTurn = () => {
    if (!activeTurnTracker.active || !activeTurnTracker.activeTurnRefId) return;
    const delayedName = activeTurnEntry?.displayName;
    const nextTracker = delayActiveTurn(
      activeTurnTracker,
      activeTurnTracker.activeTurnRefId,
      buildHpByRefId(),
      trickRoomActive,
    );
    const nextActiveEntry = nextTracker.entries.find(
      (e) => e.refId === nextTracker.activeTurnRefId,
    );
    syncTurnTrackerUpdate({
      tracker: nextTracker,
      ...(nextActiveEntry && nextActiveEntry.entityKind !== 'trainer'
        ? {
            attackerId: nextActiveEntry.refId,
            attackerActionNumber: getNextActionNumberForEntry(nextActiveEntry),
          }
        : {}),
      clearPendingReaction: true,
      logEntry: {
        kind: 'info',
        text: formatTurnTrackerLog({
          event: 'delay',
          actorName: delayedName,
        }),
      },
    });
  };

  const handleToggleFreeplayPause = () => {
    const nextPaused = !activeTurnTracker.freeplayPaused;
    const logText = formatTurnTrackerLog({
      event: 'freeplay',
      paused: nextPaused,
    });
    if (isLive) {
      void setRoomTurnTracker({
        tracker: {
          ...activeTurnTracker,
          freeplayPaused: nextPaused,
        },
        logEntry: { kind: 'info', text: logText },
      });
    } else {
      toggleArenaFreeplayPause(nextPaused);
      appendCombatLog('info', logText);
    }
  };

  const handleToggleTrickRoom = () => {
    const nextTrickRoom = !trickRoomActive;
    setTrickRoomActive(nextTrickRoom);
    if (activeTurnTracker.active && activeTurnTracker.entries.length > 0) {
      const reordered: TurnTrackerState = {
        ...activeTurnTracker,
        entries: sortTurnEntries(activeTurnTracker.entries, {
          trickRoomActive: nextTrickRoom,
        }),
      };
      syncTurnTrackerUpdate({
        tracker: reordered,
        logEntry: {
          kind: 'info',
          text: nextTrickRoom
            ? '🌀 Distortozona attiva: ordine turni invertito (lenti prima)!'
            : '🌀 Distortozona terminata: ordine turni ripristinato.',
        },
      });
    } else {
      logCombatEvent(
        'info',
        nextTrickRoom
          ? '🌀 Distortozona attivata (ordine iniziativa invertito).'
          : '🌀 Distortozona disattivata.',
      );
    }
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

  const handleEndRound = async () => {
    if (endRoundInFlightRef.current) return;
    endRoundInFlightRef.current = true;
    try {
    const messages: string[] = [];
    const activeEnv = activeBattlefield.envChallenge ?? 'none';
    const postRoundHpOverrides: Record<string, number> = {};

    const eor = applyEndOfRoundTickInArena({
      arena: activeArena,
      weather: activeWeather,
      attacker: attacker ?? undefined,
      defender:
        defender && defenderRefId !== attackerRefId ? defender : undefined,
      attackerSpecies,
      defenderSpecies,
      attackerMaxHp: attackerDerived?.maxHp,
      defenderMaxHp: defenderDerived?.maxHp,
      defenseMode: activeDefenseMode,
      attackerTransform: activeBattlefield.attackerTransform,
      defenderTransform: activeBattlefield.defenderTransform,
      itemsMap: data.itemsMap,
      advanceRound: false,
    });
    messages.push(...eor.events);

    const prevAtkDex = activeArena.attackerModifiers.dexterity ?? 0;
    const nextAtkDex = eor.nextArena.attackerModifiers.dexterity ?? 0;
    if (nextAtkDex !== prevAtkDex) {
      const delta = nextAtkDex - prevAtkDex;
      if (isLive) await applyRoomMoveStatChange('attacker', 'dexterity', delta);
      else applyArenaMoveStatChange('attacker', 'dexterity', delta);
    }
    const prevDefDex = activeArena.defenderModifiers.dexterity ?? 0;
    const nextDefDex = eor.nextArena.defenderModifiers.dexterity ?? 0;
    if (nextDefDex !== prevDefDex) {
      const delta = nextDefDex - prevDefDex;
      if (isLive) await applyRoomMoveStatChange('defender', 'dexterity', delta);
      else applyArenaMoveStatChange('defender', 'dexterity', delta);
    }

    const applyEndOfRoundSlotExtras = (
      mon: PokemonInstance,
      sp: PokemonSpecies,
      derivedMaxHp: number | undefined,
    ): PokemonInstance => {
      let updated = mon;
      if (
        activeWeather === 'rain' &&
        hasAbility(updated, 'rain-dish') &&
        derivedMaxHp !== undefined &&
        updated.currentHp > 0
      ) {
        updated = {
          ...updated,
          currentHp: Math.min(derivedMaxHp, updated.currentHp + 1),
        };
        messages.push(`${updated.nickname} recupera 1 PS (Copripioggia).`);
      }
      if (
        activeWeather === 'sunny' &&
        hasAbility(updated, 'solar-power') &&
        !isImmuneToIndirectDamage(updated) &&
        updated.currentHp > 0
      ) {
        updated = { ...updated, currentHp: Math.max(0, updated.currentHp - 1) };
        messages.push(`${updated.nickname} subisce 1 danno (Solarpotere).`);
      }
      if (activeEnv !== 'none') {
        const envRes = rollEnvChallengeEndOfRound(updated, sp, activeEnv);
        if (envRes.triggered && envRes.statusToApply && envRes.summaryIt) {
          const st = inflictStatus(updated, sp, envRes.statusToApply);
          if (!st.blockedReason) updated = st.updatedPokemon;
          messages.push(envRes.summaryIt);
        }
      }
      const volTick = tickVolatileBadgesEndOfRound(updated);
      updated = volTick.updatedPokemon;
      messages.push(...volTick.events);

      const berry = applyHeldBerryCheck(updated, sp);
      updated = berry.pokemon;
      if (berry.logText) messages.push(berry.logText);

      return updated;
    };

    let finalAttacker: PokemonInstance | null = eor.updatedAttacker ?? null;
    if (finalAttacker && attackerRefId && attackerSpecies) {
      finalAttacker = applyEndOfRoundSlotExtras(
        finalAttacker,
        attackerSpecies,
        attackerDerived?.maxHp,
      );
    }

    let finalDefender: PokemonInstance | null = eor.updatedDefender ?? null;
    if (
      finalDefender &&
      defenderRefId &&
      defenderSpecies &&
      defenderRefId !== attackerRefId
    ) {
      finalDefender = applyEndOfRoundSlotExtras(
        finalDefender,
        defenderSpecies,
        defenderDerived?.maxHp,
      );
    }

    // Tick Weather, Terrain, Tailwind & Screen round counters
    const bfPatch: Partial<BattlefieldState> = {};
    if ((activeBattlefield.activeRedirections?.length ?? 0) > 0) {
      bfPatch.activeRedirections = [];
    }
    const prevAtkTw = activeBattlefield.attackerTailwindRounds ?? 0;
    const prevDefTw = activeBattlefield.defenderTailwindRounds ?? 0;
    const nextAtkTw = eor.nextArena.battlefield?.attackerTailwindRounds ?? 0;
    const nextDefTw = eor.nextArena.battlefield?.defenderTailwindRounds ?? 0;
    if (nextAtkTw !== prevAtkTw) {
      bfPatch.attackerTailwindRounds = nextAtkTw;
      if (nextAtkTw === 0) messages.push('🍃 Ventoincoda (Attaccante) svanisce.');
    }
    if (nextDefTw !== prevDefTw) {
      bfPatch.defenderTailwindRounds = nextDefTw;
      if (nextDefTw === 0) messages.push('🍃 Ventoincoda (Difensore) svanisce.');
    }
    if (weatherRoundsLeft > 0) {
      const nextW = weatherRoundsLeft - 1;
      setWeatherRoundsLeft(nextW);
      if (nextW === 0 && activeWeather !== 'none') {
        applyWeatherChangeUnified('none');
        messages.push('Il Meteo torna normale.');
      }
    }
    if (terrainRoundsLeft > 0) {
      const nextT = terrainRoundsLeft - 1;
      setTerrainRoundsLeft(nextT);
      if (nextT === 0 && activeBattlefield.terrain !== 'none') {
        bfPatch.terrain = 'none';
        messages.push('Il Campo svanisce.');
      }
    }
    const nextScreenTimers: Record<
      'attacker' | 'defender',
      Partial<Record<ScreenId, number>>
    > = { attacker: {}, defender: {} };
    const expiredAttackerScreens: ScreenId[] = [];
    const expiredDefenderScreens: ScreenId[] = [];
    for (const [scKey, rounds] of Object.entries(screenRoundsLeft.attacker)) {
      const sc = scKey as ScreenId;
      if (typeof rounds === 'number' && rounds > 0) {
        if (rounds - 1 <= 0) {
          expiredAttackerScreens.push(sc);
        } else {
          nextScreenTimers.attacker[sc] = rounds - 1;
        }
      }
    }
    for (const [scKey, rounds] of Object.entries(screenRoundsLeft.defender)) {
      const sc = scKey as ScreenId;
      if (typeof rounds === 'number' && rounds > 0) {
        if (rounds - 1 <= 0) {
          expiredDefenderScreens.push(sc);
        } else {
          nextScreenTimers.defender[sc] = rounds - 1;
        }
      }
    }
    setScreenRoundsLeft(nextScreenTimers);
    if (expiredAttackerScreens.length > 0) {
      bfPatch.attackerScreens = activeBattlefield.attackerScreens.filter(
        (sc) => !expiredAttackerScreens.includes(sc),
      );
      messages.push(
        ...expiredAttackerScreens.map(
          (sc) => `${SCREEN_LABELS_IT[sc]} (Attaccante) svanisce.`,
        ),
      );
    }
    if (expiredDefenderScreens.length > 0) {
      bfPatch.defenderScreens = activeBattlefield.defenderScreens.filter(
        (sc) => !expiredDefenderScreens.includes(sc),
      );
      messages.push(
        ...expiredDefenderScreens.map(
          (sc) => `${SCREEN_LABELS_IT[sc]} (Difensore) svanisce.`,
        ),
      );
    }

    // Tick Dynamax / Gigamax round counters
    if (finalAttacker && attackerRefId && attackerSpecies && activeBattlefield.attackerTransform) {
      const tRes = tickTransformationEndOfRound(
        finalAttacker,
        attackerSpecies,
        activeDefenseMode,
        activeBattlefield.attackerTransform,
      );
      if (tRes.eventIt) {
        messages.push(tRes.eventIt);
        bfPatch.attackerTransform = tRes.transform;
        if (tRes.updatedPokemon.currentHp !== finalAttacker.currentHp) {
          finalAttacker = tRes.updatedPokemon;
        }
      }
    }
    if (
      finalDefender &&
      defenderRefId &&
      defenderSpecies &&
      defenderRefId !== attackerRefId &&
      activeBattlefield.defenderTransform
    ) {
      const tRes = tickTransformationEndOfRound(
        finalDefender,
        defenderSpecies,
        activeDefenseMode,
        activeBattlefield.defenderTransform,
      );
      if (tRes.eventIt) {
        messages.push(tRes.eventIt);
        bfPatch.defenderTransform = tRes.transform;
        if (tRes.updatedPokemon.currentHp !== finalDefender.currentHp) {
          finalDefender = tRes.updatedPokemon;
        }
      }
    }

    if (finalAttacker && attackerRefId) {
      postRoundHpOverrides[attackerRefId] = finalAttacker.currentHp;
      mutateCombatantPokemon(attackerRefId, finalAttacker);
    }
    if (finalDefender && defenderRefId && defenderRefId !== attackerRefId) {
      postRoundHpOverrides[defenderRefId] = finalDefender.currentHp;
      mutateCombatantPokemon(defenderRefId, finalDefender);
    }

    // Tick full end-of-round pipeline on ALL extra active slots (2v2 / Horde slots 3-5)
    const extraTransformsUpdate: Record<string, ActiveTransformation | null> = {
      ...(activeBattlefield.transformsByRefId ?? {}),
    };
    let extraTransformsChanged = false;
    const allSlotIds = new Set<string>(battleSides.allActiveIds);
    for (const id of activeBattlefield.allySideIds ?? []) {
      if (id) allSlotIds.add(id);
    }
    for (const id of activeBattlefield.foeSideIds ?? []) {
      if (id) allSlotIds.add(id);
    }
    for (const refId of allSlotIds) {
      if (refId === attackerRefId || refId === defenderRefId) continue;
      const extraMon = combatantsById[refId];
      if (!extraMon || extraMon.currentHp <= 0) continue;
      const extraSp = data.speciesMap[extraMon.speciesId];
      const extraRes = processEndOfRoundStatuses(
        extraMon,
        extraSp,
        activeDefenseMode,
        {
          weather: activeWeather,
          terrain: activeBattlefield.terrain,
          itemsMap: data.itemsMap,
        },
      );
      const { lastDamageTakenThisRound: _droppedDmg, ...restExtra } =
        extraRes.updatedPokemon;
      void _droppedDmg;
      let nextExtra: PokemonInstance = {
        ...restExtra,
        ...(extraRes.perishSongFainted ? { currentHp: 0 } : {}),
      };
      if (extraRes.events.length > 0) {
        messages.push(...extraRes.events);
      }
      if (extraSp) {
        const extraDerived = calculateDerivedStats(
          nextExtra,
          extraSp,
          activeDefenseMode,
        );
        nextExtra = applyEndOfRoundSlotExtras(
          nextExtra,
          extraSp,
          extraDerived.maxHp,
        );
        const extraTransform = extraTransformsUpdate[refId];
        if (extraTransform) {
          const tRes = tickTransformationEndOfRound(
            nextExtra,
            extraSp,
            activeDefenseMode,
            extraTransform,
          );
          if (tRes.eventIt) {
            messages.push(tRes.eventIt);
            extraTransformsUpdate[refId] = tRes.transform;
            extraTransformsChanged = true;
            if (tRes.updatedPokemon.currentHp !== nextExtra.currentHp) {
              nextExtra = tRes.updatedPokemon;
            }
          }
        }
      }
      postRoundHpOverrides[refId] = nextExtra.currentHp;
      mutateCombatantPokemon(refId, nextExtra);
    }
    if (extraTransformsChanged) {
      bfPatch.transformsByRefId = extraTransformsUpdate;
    }

    if (Object.keys(bfPatch).length > 0) {
      if (isLive) await updateRoomBattlefield(bfPatch);
      else updateArenaBattlefield(bfPatch);
    }

    const nextRound = activeArena.round + 1;
    setSwitchLimitWarning(null);
    setHitResolved(false);
    setWillSpentForRoll(false);
    setOverrideOutOfRange(false);
    setClashDamageApplied(false);
    clashAppliedRef.current = false;
    patchLiveBattle({
      accuracyResult: null,
      reactionResult: null,
      damageResult: null,
      damageApplied: false,
      effectsApplied: false,
    });

    if (activeTurnTracker.active) {
      const postHpMap = buildHpByRefId(postRoundHpOverrides);
      const nextTracker = startNextRoundInTracker(activeTurnTracker, postHpMap, {
        nextRound,
        trickRoomActive,
      });
      const firstAliveRefId = nextTracker.activeTurnRefId;
      const firstAliveEntry = nextTracker.entries.find(
        (e) => e.refId === firstAliveRefId,
      );
      let suggestedDefenderId: string | undefined;
      if (firstAliveEntry) {
        const otherSide: CombatantTurnSide =
          firstAliveEntry.side === 'players' ? 'foes' : 'players';
        const aliveOpponents = nextTracker.entries.filter(
          (e) =>
            e.entityKind !== 'trainer' &&
            e.side === otherSide &&
            (postHpMap[e.refId] ?? 0) > 0,
        );
        if (aliveOpponents.length === 1) {
          suggestedDefenderId = aliveOpponents[0].refId;
        }
      }

      const roundLogText = `${formatTurnTrackerLog({
        event: 'next_round',
        round: nextRound,
        actorName: firstAliveEntry?.displayName,
      })}${messages.length > 0 ? ` • ${messages.join(' ')}` : ''}`;

      syncTurnTrackerUpdate({
        tracker: nextTracker,
        round: nextRound,
        ...(firstAliveRefId && firstAliveEntry?.entityKind !== 'trainer'
          ? { attackerId: firstAliveRefId }
          : {}),
        ...(suggestedDefenderId ? { defenderId: suggestedDefenderId } : {}),
        attackerActionNumber: 1,
        defenderActionNumber: 1,
        clearPendingReaction: true,
        logEntry: { kind: 'round', text: roundLogText },
      });
    } else {
      if (isLive) {
        await advanceRoomRound();
      } else {
        advanceArenaRound();
      }
      clearActivePendingReaction();
      logCombatEvent(
        'round',
        `Fine Round ${activeArena.round} → Inizia Round ${nextRound}.${
          messages.length > 0 ? ` ${messages.join(' ')}` : ''
        }`,
      );
    }
    } finally {
      endRoundInFlightRef.current = false;
    }
  };

  const handleCompleteTurn = () => {
    if (!activeTurnTracker.active || !canAdvanceCurrentTurn) return;
    const currentHpMap = buildHpByRefId();
    const adv = advanceTurn(activeTurnTracker, currentHpMap, {
      trickRoomActive,
    });

    if (adv.shouldEndRound) {
      handleEndRound();
      return;
    }

    if (adv.nextActiveRefId) {
      const nextEntry = adv.tracker.entries.find(
        (e) => e.refId === adv.nextActiveRefId,
      );
      const isTrainerTurn = nextEntry?.entityKind === 'trainer';
      const suggestedDefEntry = adv.autoSuggestedDefenderRefId
        ? adv.tracker.entries.find(
            (e) => e.refId === adv.autoSuggestedDefenderRefId,
          )
        : null;
      const validSuggestedDefenderId =
        !isTrainerTurn &&
        suggestedDefEntry &&
        suggestedDefEntry.entityKind !== 'trainer'
          ? adv.autoSuggestedDefenderRefId
          : undefined;
      const nextDefRefId = validSuggestedDefenderId ?? defenderRefId;
      const nextDefEntry = nextDefRefId
        ? adv.tracker.entries.find((e) => e.refId === nextDefRefId)
        : null;

      setHitResolved(false);
      setWillSpentForRoll(false);
      setOverrideOutOfRange(false);
      patchLiveBattle({
        accuracyResult: null,
        reactionResult: null,
        damageResult: null,
        damageApplied: false,
        effectsApplied: false,
      });

      syncTurnTrackerUpdate({
        tracker: adv.tracker,
        ...(!isTrainerTurn
          ? {
              attackerId: adv.nextActiveRefId,
              attackerActionNumber: nextEntry
                ? getNextActionNumberForEntry(nextEntry)
                : 1,
            }
          : {}),
        ...(validSuggestedDefenderId
          ? {
              defenderId: validSuggestedDefenderId,
              defenderActionNumber: nextDefEntry
                ? getNextActionNumberForEntry(nextDefEntry)
                : 1,
            }
          : {}),
        clearPendingReaction: true,
        logEntry: {
          kind: 'info',
          text: formatTurnTrackerLog({
            event: 'advance',
            actorName: nextEntry?.displayName,
            round: adv.tracker.round,
          }),
        },
      });
    }
  };

  const handleConsumeBlockingStatusAndAdvance = () => {
    if (!activeTurnEntry || !canAdvanceCurrentTurn) return;
    const activePkmn = resolveCombatantByRef(activeTurnEntry.refId);
    const consumedLabels: string[] = [];

    if (
      activePkmn?.flinched ||
      activePkmn?.chargingMove ||
      activePkmn?.outOfRange
    ) {
      mutateCombatantPokemon(activeTurnEntry.refId, (p) => ({
        ...p,
        flinched: false,
        chargingMove: null,
        outOfRange: null,
      }));
      if (activePkmn?.flinched) {
        consumedLabels.push('Tentennamento');
      }
    }

    const bfClear: Partial<BattlefieldState> = {};
    if (
      activeTurnEntry.refId === attackerRefId &&
      activeBattlefield.attackerMustRecharge
    ) {
      bfClear.attackerMustRecharge = false;
      consumedLabels.push('Ricarica');
    }
    if (
      activeTurnEntry.refId === defenderRefId &&
      activeBattlefield.defenderMustRecharge
    ) {
      bfClear.defenderMustRecharge = false;
      if (!consumedLabels.includes('Ricarica')) {
        consumedLabels.push('Ricarica');
      }
    }
    if (Object.keys(bfClear).length > 0) {
      patchBattlefield(bfClear);
    }

    if (consumedLabels.length > 0) {
      logCombatEvent(
        'status',
        `⏭️ ${activeTurnEntry.displayName} consuma ${consumedLabels.join(' + ')} e passa il turno.`,
      );
    }
    handleCompleteTurn();
  };

  const handleRollTrainerThrow = () => {
    const pool = Math.max(trainer.dexterity, trainer.strength) + trainer.throwSkill;
    const roll = rollDicePool(pool);
    patchLiveBattle({
      throwRollResult: {
        pool,
        dice: roll.dice,
        successes: roll.successes,
        throwerName: trainer.name,
      },
    });
    logCombatEvent(
      'capture',
      `${trainer.name} lancia la Poké Ball (${pool} d6): ${roll.successes} successi.`,
    );
  };

  const handleAttemptCapture = () => {
    if (!defender || !defenderSpecies) return;
    if (!defender.isWild || activeNpcTrainer) {
      setAddedCaughtMsg(
        'Puoi lanciare Poké Ball solo contro Pokémon selvatici!',
      );
      return;
    }
    const normTrainer = normalizeTrainer(trainer);
    const owned = getInventoryCount(normTrainer, effectiveBallId);
    const isFreeBalls = Boolean(masterBattleOptions.freePokeballs);
    const shouldConsumeBall =
      !isFreeBalls && (uiRole === 'player' || consumeBallFromBag);

    if (shouldConsumeBall && owned <= 0) {
      setAddedCaughtMsg(
        `Nessuna ${POKEBALL_CONFIGS[effectiveBallId]?.nameIt ?? effectiveBallId} disponibile nello Zaino! Acquista dal Pokémarket oppure chiedi al Master di attivare "Poké Ball illimitate".`,
      );
      return;
    }

    const alreadyOwnedSpecies =
      team.some((p) => p.speciesId === defender.speciesId) ||
      (normTrainer.pcBox ?? []).some((p) => p.speciesId === defender.speciesId) ||
      (normTrainer.pokedex?.caughtSpeciesIds ?? []).includes(defender.speciesId);
    const isTargetDynamax =
      activeBattlefield.defenderTransform?.kind === 'dynamax' ||
      activeBattlefield.defenderTransform?.kind === 'gigamax';

    const res = attemptCapture(defender, defenderSpecies, effectiveBallId, {
      inCave,
      isNight,
      inWater,
      round: activeArena.round,
      defenseMode: activeDefenseMode,
      alreadyOwnedSpecies,
      isTargetDynamax,
    });

    let nextTrainerAfterBall = normTrainer;
    if (shouldConsumeBall) {
      nextTrainerAfterBall = adjustInventory(normTrainer, effectiveBallId, -1);
      updateTrainer({ inventory: nextTrainerAfterBall.inventory });
    }

    if (isTrackerAutoCounting) {
      const targetRef = activeTurnTracker.activeTurnRefId ?? attackerRefId;
      const targetSide =
        targetRef === attackerRefId
          ? 'attacker'
          : targetRef === defenderRefId
            ? 'defender'
            : null;
      incrementCombatantActions(targetRef, targetSide, 1);
    }

    let ballFetchNote: string | null = null;
    if (res.caughtPokemon !== null) {
      setLastCapturedWildInfo({
        pokemonId: defender.instanceId,
        name: defender.nickname,
        isBossOrAlpha: Boolean(
          defender.isAlpha || defender.specialWildTag === 'boss',
        ),
        round: activeArena.round,
      });
    } else if (shouldConsumeBall) {
      const activeAllies: Array<{ refId: string; pokemon: PokemonInstance }> = [];
      const seenAllyRefs = new Set<string>();
      for (const refId of battleSides.allySideIds) {
        const mon = combatantsById[refId];
        if (mon && !seenAllyRefs.has(refId)) {
          seenAllyRefs.add(refId);
          activeAllies.push({ refId, pokemon: mon });
        }
      }
      if (activeAllies.length === 0) {
        if (attacker && attackerRefId && !attacker.isWild && !seenAllyRefs.has(attackerRefId)) {
          seenAllyRefs.add(attackerRefId);
          activeAllies.push({ refId: attackerRefId, pokemon: attacker });
        }
        if (defender && defenderRefId && !defender.isWild && !seenAllyRefs.has(defenderRefId)) {
          seenAllyRefs.add(defenderRefId);
          activeAllies.push({ refId: defenderRefId, pokemon: defender });
        }
      }

      const ballFetchRes = resolveBallFetchRecovery({
        captureSucceeded: false,
        thrownBallId: effectiveBallId,
        activeAllies,
        alreadyTriggeredRefIds: activeBattlefield.ballFetchTriggeredByRefIds,
      });
      if (ballFetchRes.triggered && ballFetchRes.allyRefId) {
        const refundedTrainer = adjustInventory(
          nextTrainerAfterBall,
          effectiveBallId,
          1,
        );
        updateTrainer({ inventory: refundedTrainer.inventory });
        if (isLive) {
          void recordRoomBallFetch(ballFetchRes.allyRefId);
        } else {
          recordLocalBallFetch(ballFetchRes.allyRefId);
        }
        ballFetchNote =
          ballFetchRes.noteIt ??
          `🐾 Raccattapalle: recuperata 1× ${POKEBALL_CONFIGS[effectiveBallId].nameIt}!`;
      }
    }

    setAddedCaughtMsg(null);
    setBallFetchMsg(ballFetchNote);
    patchLiveBattle({ captureResult: res });
    logCombatEvent('capture', res.summaryText);
    if (ballFetchNote) {
      logCombatEvent('capture', ballFetchNote);
    }
  };

  const handleAddCaughtToTeam = async () => {
    if (addingCaughtRef.current) return;
    if (!effectiveCaptureResult?.caughtPokemon || !defender) return;
    addingCaughtRef.current = true;
    setAddCaughtBusy(true);
    try {
      const caught = effectiveCaptureResult.caughtPokemon;
      let destination: 'added_to_team' | 'sent_to_pc' = 'added_to_team';

      if (isLive) {
        const res = await addRoomCaughtPokemon(caught);
        if (!res.ok) {
          setAddedCaughtMsg(
            res.reason ?? 'Impossibile salvare il Pokémon catturato.',
          );
          return;
        }
        destination = res.destination ?? 'added_to_team';
        if (defender.isWild) {
          void removeRoomWild(defender.instanceId);
        }
      } else {
        const res = addCaughtOrObtainedPokemon(caught);
        destination = res.destination;
        if (defender.isWild) {
          removeWildPokemon(defender.instanceId);
        }
      }

      // Remove caught wild combatant from Turn Tracker and foeSideIds
      if (defenderRefId) {
        const nextFoes = (activeBattlefield.foeSideIds ?? []).filter(
          (id) => id !== defenderRefId,
        );
        if (nextFoes.length !== (activeBattlefield.foeSideIds?.length ?? 0)) {
          if (isLive) {
            void updateRoomBattlefield({ foeSideIds: nextFoes });
          } else {
            updateArenaBattlefield({ foeSideIds: nextFoes });
          }
        }
        if (
          activeTurnTracker.active &&
          activeTurnTracker.entries.some((e) => e.refId === defenderRefId)
        ) {
          const nextTracker = removeCombatantFromTracker(
            activeTurnTracker,
            defenderRefId,
          );
          syncTurnTrackerUpdate({ tracker: nextTracker });
        }
      }

      const msg =
        destination === 'sent_to_pc'
          ? `Squadra piena (6/6): ${caught.nickname} è stato inviato al Box PC!`
          : `${caught.nickname} aggiunto alla tua squadra!`;
      setAddedCaughtMsg(msg);
      logCombatEvent('capture', msg);
    } finally {
      addingCaughtRef.current = false;
      setAddCaughtBusy(false);
    }
  };

  const renderCombatantCard = (
    side: 'attacker' | 'defender',
    pkmn: PokemonInstance | null,
    combatantRefId: string | null,
    _ownerLabel: string | null,
    derived: ReturnType<typeof calculateDerivedStats> | null,
    initRoll: InitiativeRollResult | null,
    actionNumber: number,
    modifiers: StatModifiers,
    modifierChannels?: DetailedStatModifiers,
  ) => {
    const isAttacker = side === 'attacker';
    const sp = pkmn ? data.speciesMap[pkmn.speciesId] : undefined;
    const displaySpecies = pkmn?.transformedState
      ? (data.speciesMap[pkmn.transformedState.copiedSpeciesId] ?? sp)
      : sp;
    const sideTransform = isAttacker
      ? activeBattlefield.attackerTransform
      : activeBattlefield.defenderTransform;
    const displayTypes: PokemonType[] =
      sideTransform?.kind === 'terastallize' && sideTransform.teraType
        ? [sideTransform.teraType]
        : pkmn?.transformedState?.copiedTypes?.length
          ? pkmn.transformedState.copiedTypes
          : (displaySpecies?.types ?? []);
    const origSpeciesName = pkmn?.transformedState
      ? (data.speciesMap[pkmn.transformedState.originalSpeciesId]?.name ??
        pkmn.transformedState.originalSpeciesId)
      : null;
    const pkmnTargetId = combatantRefId ?? pkmn?.instanceId ?? '';
    const effectiveMaxHp = derived
      ? derived.maxHp +
        (sideTransform?.kind === 'dynamax' || sideTransform?.kind === 'gigamax'
          ? (sideTransform.dynamaxHpBonus ?? 0)
          : 0)
      : 0;
    const hpPct =
      pkmn && effectiveMaxHp > 0
        ? Math.min(100, Math.max(0, Math.round((pkmn.currentHp / effectiveMaxHp) * 100)))
        : 0;
    const ownerBadge = resolveCombatantOwnerBadge({
      pkmn,
      refId: combatantRefId,
      isLive,
      roomCombatants,
      npcRoster: activeNpcRoster,
      activeNpcTrainerId: activeArena.activeNpcTrainerId,
      localTrainerName: trainer.name.trim() || 'Allenatore',
    });
    const displayName = formatCombatantDisplayName(
      pkmn,
      ownerBadge.kind === 'npc',
    );

    return (
      <div className="space-y-3 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide ${
                ownerBadge.kind === 'npc'
                  ? 'border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/20 text-[var(--pr-accent-violet)]'
                  : ownerBadge.kind === 'wild'
                    ? 'border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)]'
                    : 'border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/20 text-[var(--pr-accent-sky)]'
              }`}
            >
              {ownerBadge.kind === 'npc'
                ? `🎭 ${ownerBadge.label}`
                : ownerBadge.kind === 'wild'
                  ? '🌿 Selvatico'
                  : `👤 ${ownerBadge.label}`}
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                isAttacker
                  ? 'border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)]'
                  : 'border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
              }`}
            >
              {isAttacker ? '🎯 In azione' : '⊕ Bersaglio'}
            </span>
            {pkmn?.flinched && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson)]">
                <span>⚡ Tentennamento</span>
                <button
                  type="button"
                  onClick={() =>
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      flinched: false,
                    }))
                  }
                  aria-label="Rimuovi Tentennamento"
                  className="text-[var(--pr-accent-crimson)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn && (pkmn.trappedRounds ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet)]">
                <span>
                  ⛓️ Intrappolato (
                  {(pkmn.trappedRounds ?? 0) >= 99
                    ? 'Scena'
                    : `${pkmn.trappedRounds}R`}
                  )
                </span>
                <button
                  type="button"
                  onClick={() =>
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      trappedRounds: 0,
                    }))
                  }
                  aria-label="Libera da Intrappolamento"
                  className="text-[var(--pr-accent-violet)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn?.chargingMove && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]">
                <span>⚡ Carica: {pkmn.chargingMove.moveNameIt}</span>
                <button
                  type="button"
                  onClick={() =>
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      chargingMove: null,
                    }))
                  }
                  aria-label="Annulla carica"
                  className="text-[var(--pr-accent-gold)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn?.outOfRange && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky)]">
                <span>🕳️ Fuori Tiro: {pkmn.outOfRange.moveNameIt}</span>
                <button
                  type="button"
                  onClick={() =>
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      outOfRange: null,
                    }))
                  }
                  aria-label="Rimuovi Fuori Tiro"
                  className="text-[var(--pr-accent-sky)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn?.choiceLockedMoveId && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet)]">
                <span>
                  🔒{' '}
                  {data.movesMap[pkmn.choiceLockedMoveId]?.nameIt ??
                    pkmn.choiceLockedMoveId}
                </span>
              </span>
            )}
            {pkmn?.itemKnockedOff && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/15 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson)]">
                <span>🚫 Strumento rimosso</span>
                {pkmn.heldItem && (
                  <span className="line-through opacity-70">
                    {data.itemsMap[pkmn.heldItem]?.nameIt ?? pkmn.heldItem}
                  </span>
                )}
              </span>
            )}
            {isAirBalloonActive(pkmn, data.itemsMap) && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky)]">
                🎈 Palloncino
              </span>
            )}
            {pkmn?.isSeeded && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald)]">
                <span>🌱 Parassiseme</span>
                <button
                  type="button"
                  onClick={() =>
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      isSeeded: false,
                    }))
                  }
                  aria-label="Rimuovi Parassiseme"
                  className="text-[var(--pr-accent-emerald)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn?.isCursed && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet)]">
                <span>👻 Maledizione</span>
                <button
                  type="button"
                  onClick={() =>
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      isCursed: false,
                    }))
                  }
                  aria-label="Rimuovi Maledizione"
                  className="text-[var(--pr-accent-violet)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn && hasAbility(pkmn, 'fantasmanto', 'disguise') && (
              <button
                type="button"
                onClick={() =>
                  mutateCombatantPokemon(pkmnTargetId, (p) => ({
                    ...p,
                    disguiseBroken: !p.disguiseBroken,
                  }))
                }
                title="Clicca per alternare Fantasmanto Intatto / Rotto"
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                  pkmn.disguiseBroken
                    ? 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)]/70 text-[var(--pr-text-muted)]'
                    : 'border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/20 text-[var(--pr-accent-violet)]'
                }`}
              >
                🎭 Fantasmanto: {pkmn.disguiseBroken ? 'Rotto' : 'Intatto'}
              </button>
            )}
            {pkmn && hasAbility(pkmn, 'gelofaccia', 'ice-face') && (
              <button
                type="button"
                onClick={() =>
                  mutateCombatantPokemon(pkmnTargetId, (p) => ({
                    ...p,
                    iceFaceBroken: !p.iceFaceBroken,
                  }))
                }
                title="Clicca per alternare Gelofaccia Intatta / Rotta"
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                  pkmn.iceFaceBroken
                    ? 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)]/70 text-[var(--pr-text-muted)]'
                    : 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/20 text-[var(--pr-accent-sky)]'
                }`}
              >
                🧊 Gelofaccia: {pkmn.iceFaceBroken ? 'Rotta' : 'Intatta'}
              </button>
            )}
            {pkmn && hasAbility(pkmn, 'accendilotta', 'stance-change') && (
              <button
                type="button"
                onClick={() =>
                  mutateCombatantPokemon(pkmnTargetId, (p) => ({
                    ...p,
                    bladeFormeActive: !p.bladeFormeActive,
                  }))
                }
                title="Clicca per alternare Forma Scudo / Forma Spada"
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                  pkmn.bladeFormeActive
                    ? 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson)]'
                    : 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/20 text-[var(--pr-accent-sky)]'
                }`}
              >
                {pkmn.bladeFormeActive ? '⚔️ Forma Spada' : '🛡️ Forma Scudo'}
              </button>
            )}
            {pkmn?.volatileAbilityId && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-accent-teal)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-teal)]">
                <span>🧬 Traccia: {resolveAbilityNameIt(pkmn.volatileAbilityId)}</span>
                <button
                  type="button"
                  onClick={() =>
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      volatileAbilityId: undefined,
                    }))
                  }
                  aria-label="Rimuovi Abilità Tracciata"
                  className="text-[var(--pr-accent-teal)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn && (pkmn.substituteHp ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-accent-violet)]/60 bg-[var(--pr-accent-violet)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet)]">
                <span>🪆 Sostituto: {pkmn.substituteHp} PS</span>
                <button
                  type="button"
                  onClick={() => {
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      substituteHp: undefined,
                    }));
                    logCombatEvent(
                      'info',
                      `🪆 Sostituto di ${pkmn.nickname} rimosso manualmente.`,
                    );
                  }}
                  aria-label="Rompi Sostituto"
                  title="Rompi / azzera Sostituto (override Master)"
                  className="text-[var(--pr-accent-violet)] hover:text-[var(--pr-text)]"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn && (pkmn.perishSongRounds ?? 0) > 0 && (
              <span
                title="Ultimocanto: cadrà KO a 0 Round (si azzera sostituendo il Pokémon)"
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                  pkmn.perishSongRounds === 1
                    ? 'border-[var(--pr-accent-crimson)]/80 bg-[var(--pr-accent-crimson)]/30 text-[var(--pr-accent-crimson)]'
                    : 'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)]'
                }`}
              >
                <span>🎵 Ultimocanto: {pkmn.perishSongRounds}</span>
                <button
                  type="button"
                  onClick={() => {
                    mutateCombatantPokemon(pkmnTargetId, (p) => ({
                      ...p,
                      perishSongRounds: undefined,
                    }));
                    logCombatEvent(
                      'info',
                      `🎵 Contatore Ultimocanto di ${pkmn.nickname} azzerato manualmente.`,
                    );
                  }}
                  aria-label="Azzera Ultimocanto"
                  title="Azzera Ultimocanto (override Master)"
                  className="opacity-80 hover:text-[var(--pr-text)] hover:opacity-100"
                >
                  ×
                </button>
              </span>
            )}
            {pkmn?.transformedState && (
              <span className="inline-flex items-center gap-1.5 rounded border border-[var(--pr-accent-violet)]/60 bg-[var(--pr-accent-violet)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet)]">
                <span>
                  🎭 Trasformato in {pkmn.transformedState.copiedName}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    mutateCombatantPokemon(pkmnTargetId, (p) =>
                      revertTransformOnPokemon(p),
                    );
                    logCombatEvent(
                      'info',
                      `↩️ ${pkmn.nickname} torna alla sua forma originale.`,
                    );
                  }}
                  aria-label="Ripristina forma originale"
                  title="Ripristina specie, attributi, abilità e mosse originali"
                  className="rounded border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/25 px-1 py-0.2 text-[9px] font-bold text-[var(--pr-accent-violet)] hover:bg-[var(--pr-accent-violet)]/40"
                >
                  ↩️ Ripristina
                </button>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor={`select-${side}`} className="sr-only">
              Seleziona Pokémon {isAttacker ? 'in azione' : 'bersaglio'}
            </label>
            <select
              id={`select-${side}`}
              value={combatantRefId ?? ''}
              onChange={(e) => {
                const nextId = e.target.value || null;
                handleSwitchCombatant(side, nextId);
              }}
              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs font-medium text-[var(--pr-text)]"
            >
              {isLive
                ? groupedRoomCombatants.map((group) => (
                    <optgroup key={group.key} label={group.label}>
                      {group.items.map((c) => (
                        <option key={c.refId} value={c.refId}>
                          {formatCombatantDisplayName(
                            c.pokemon,
                            group.key.startsWith('npc:'),
                          )}{' '}
                          ({RANK_CONFIGS[c.pokemon.rank].nameIt})
                        </option>
                      ))}
                    </optgroup>
                  ))
                : groupedLocalCombatants.map((group) => (
                    <optgroup key={group.key} label={group.label}>
                      {group.items.map((p) => (
                        <option key={p.instanceId} value={p.instanceId}>
                          {formatCombatantDisplayName(
                            p,
                            group.key.startsWith('npc:'),
                          )}{' '}
                          ({RANK_CONFIGS[p.rank].nameIt})
                        </option>
                      ))}
                    </optgroup>
                  ))}
            </select>
          </div>
        </div>

        {pkmn && sp && derived ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-3">
                <PokemonSprite
                  species={displaySpecies ?? sp}
                  typeChart={data.typeChart}
                  size="lg"
                />
                <div className="min-w-0">
                  <h2 className="font-display truncate text-lg font-bold text-[var(--pr-text)]">
                    {displayName}
                    {pkmn.transformedState && (
                      <span className="ml-1.5 text-xs font-medium text-[var(--pr-accent-violet)]">
                        ({pkmn.transformedState.copiedName}
                        {origSpeciesName ? ` · orig. ${origSpeciesName}` : ''})
                      </span>
                    )}
                  </h2>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {displayTypes.map((t) => (
                      <TypeBadge
                        key={t}
                        type={t}
                        typeChart={data.typeChart}
                        size="sm"
                      />
                    ))}
                    <RankBadge rank={pkmn.rank} />
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-end gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const res = rollInitiative(derived.baseInitiative);
                    patchLiveBattle(
                      isAttacker
                        ? { attackerInit: res }
                        : { defenderInit: res },
                    );
                    logCombatEvent(
                      'info',
                      `Iniziativa ${pkmn.nickname}: ${res.base} + d6(${res.die}) = ${res.total}`,
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-xs font-medium text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  <D6SuccessIcon size={14} className="text-[var(--pr-accent-gold)]" />
                  <span>
                    Iniziativa:{' '}
                    {initRoll ? `${initRoll.total}` : `Base ${derived.baseInitiative}`}
                  </span>
                </button>
                <span className="font-mono-num text-[11px] text-[var(--pr-text-muted)]">
                  Dif {derived.effectiveDefense} • D.Sp {derived.effectiveSpDefense}{' '}
                  • Schiv {derived.evasionPool}d6
                </span>
              </div>
            </div>

            {/* HP Controls */}
            <div className="pr-panel-inset space-y-1.5 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--pr-text-muted)]">
                  <HpHeartIcon size={14} className="text-[var(--pr-accent-crimson)]" />
                  <span>
                    PS: <strong className="font-mono-num text-[var(--pr-text)]">{pkmn.currentHp}/{derived.maxHp}</strong>
                  </span>
                  <span className="text-[var(--pr-text-muted)]">•</span>
                  <span className="inline-flex items-center gap-1 font-mono-num text-[var(--pr-accent-sky)]">
                    <WillShieldIcon size={13} className="text-[var(--pr-accent-sky)]" />
                    PV {pkmn.currentWill}/{derived.maxWill}
                  </span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      mutateCombatantPokemon(pkmnTargetId, (p) => ({
                        ...p,
                        currentHp: Math.max(0, p.currentHp - 1),
                      }))
                    }
                    className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    −1
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutateCombatantPokemon(pkmnTargetId, (p) => ({
                        ...p,
                        currentHp: Math.min(derived.maxHp, p.currentHp + 1),
                      }))
                    }
                    className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    +1
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      mutateCombatantPokemon(pkmnTargetId, {
                        currentHp: derived.maxHp,
                        currentWill: derived.maxWill,
                        statuses: [],
                      })
                    }
                    className="rounded border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-accent-emerald)]/15 px-2 py-0.5 text-xs font-semibold text-[var(--pr-accent-emerald)] hover:bg-[var(--pr-accent-emerald)]/25"
                  >
                    Cura
                  </button>
                </div>
              </div>

              <div className="pr-hp-track">
                <div
                  className="pr-hp-fill"
                  style={{
                    width: `${hpPct}%`,
                    backgroundColor:
                      hpPct > 50
                        ? 'var(--pr-hp-high)'
                        : hpPct > 20
                          ? 'var(--pr-hp-mid)'
                          : 'var(--pr-hp-low)',
                  }}
                />
              </div>

              {derived.pain.fainted || derived.pain.penalty > 0 ? (
                <div className="flex items-center gap-1 text-xs text-[var(--pr-accent-gold)]">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{derived.pain.labelIt}</span>
                </div>
              ) : null}
            </div>

            {/* Action Counter (Multiple Actions) */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[var(--pr-text-muted)]">
                Azione del Round:
              </span>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => {
                      if (
                        isTrackerAutoCounting &&
                        activeTurnTracker.entries.some(
                          (e) => e.refId === pkmnTargetId,
                        )
                      ) {
                        const delta = num - actionNumber;
                        if (delta !== 0) {
                          handleAdjustTrackerActions(pkmnTargetId, delta);
                        }
                        return;
                      }
                      if (isLive) void setRoomActionNumber(side, num);
                      else setArenaActionNumber(side, num);
                    }}
                    aria-pressed={actionNumber === num}
                    className={`font-mono-num rounded-md border px-2 py-1 text-xs font-semibold ${
                      actionNumber === num
                        ? 'border-[var(--pr-accent-crimson)] bg-[var(--pr-accent-crimson)] text-white'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                    }`}
                    title={`${num}ª Azione: richiede ${num} ${num === 1 ? 'successo' : 'successi'}`}
                  >
                    {num}ª
                  </button>
                ))}
              </div>
            </div>

            {/* Buff / Debuff Strip */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[var(--pr-text-muted)]">
                <span>Buff / Debuff Mosse (non cumulabili, pag. 78)</span>
                <button
                  type="button"
                  onClick={() => {
                    if (isLive) void resetRoomModifiers(side);
                    else resetArenaModifiers(side);
                  }}
                  className="text-[11px] text-[var(--pr-text-muted)] underline hover:text-[var(--pr-text)]"
                >
                  Azzera
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                {MODIFIER_KEYS.map(({ key, label }) => {
                  const val = modifiers[key] ?? 0;
                  const ch = modifierChannels?.[key];
                  const hasDualChannel =
                    Boolean(ch && ch.buff > 0 && ch.debuff > 0);
                  return (
                    <div
                      key={key}
                      title={
                        hasDualChannel && ch
                          ? `Aumento ↑${ch.buff} e Riduzione ↓${ch.debuff} attivi (netto ${val > 0 ? `+${val}` : val})`
                          : undefined
                      }
                      className="flex flex-col items-center rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-1.5 py-1"
                    >
                      <span className="text-[10px] text-[var(--pr-text-muted)]">{label}</span>
                      <div className="mt-0.5 flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            if (isLive) void setRoomModifier(side, key, val - 1);
                            else setArenaModifier(side, key, val - 1);
                          }}
                          aria-label={`Riduci ${label}`}
                          className="h-5 w-5 rounded bg-[var(--pr-surface-alt)] text-xs font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                        >
                          −
                        </button>
                        <span
                          className={`font-mono-num min-w-[1.5rem] text-center text-xs font-bold ${
                            val > 0
                              ? 'text-[var(--pr-accent-emerald)]'
                              : val < 0
                                ? 'text-[var(--pr-accent-crimson)]'
                                : 'text-[var(--pr-text-muted)]'
                          }`}
                        >
                          {val > 0 ? `+${val}` : val}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            if (isLive) void setRoomModifier(side, key, val + 1);
                            else setArenaModifier(side, key, val + 1);
                          }}
                          aria-label={`Aumenta ${label}`}
                          className="h-5 w-5 rounded bg-[var(--pr-surface-alt)] text-xs font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Active Statuses */}
            <div className="space-y-1.5 border-t border-[var(--pr-border)] pt-2.5">
              <div className="flex flex-wrap items-center gap-1.5">
                {pkmn.statuses.length === 0 ? (
                  <span className="text-xs text-[var(--pr-text-muted)]">
                    Nessuno stato alterato
                  </span>
                ) : (
                  pkmn.statuses.map((st) => {
                    const canRollRecovery =
                      st.id === 'burn1' ||
                      st.id === 'burn2' ||
                      st.id === 'burn3' ||
                      st.id === 'sleep' ||
                      st.id === 'confusion';
                    return (
                      <div
                        key={st.id}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-accent-gold)]/15 px-2 py-0.5 text-xs text-[var(--pr-accent-gold)]"
                      >
                        <StatusIcon status={st.id} size={13} />
                        <span>{STATUS_LABELS_IT[st.id]}</span>
                        {canRollRecovery && (
                          <button
                            type="button"
                            onClick={() => {
                              const rec = rollStatusRecovery(pkmn, st.id);
                              mutateCombatantPokemon(pkmnTargetId, rec.updatedPokemon);
                              logCombatEvent('status', rec.messageIt);
                            }}
                            className="ml-1 rounded bg-[var(--pr-accent-gold)]/30 px-1.5 py-0.5 text-[10px] font-semibold hover:bg-[var(--pr-accent-gold)]/40"
                            title="Tira per curare/superare lo stato"
                          >
                            Tira
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            mutateCombatantPokemon(pkmnTargetId, (p) => ({
                              ...p,
                              statuses: p.statuses.filter((s) => s.id !== st.id),
                            }))
                          }
                          aria-label={`Rimuovi ${STATUS_LABELS_IT[st.id]}`}
                          className="ml-0.5 text-[var(--pr-accent-gold)] hover:text-[var(--pr-text)]"
                        >
                          ×
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <label htmlFor={`arena-status-${side}`} className="sr-only">
                  Infliggi stato a {pkmn.nickname}
                </label>
                <select
                  id={`arena-status-${side}`}
                  value={inflictTargetSide[side]}
                  onChange={(e) =>
                    setInflictTargetSide((prev) => ({
                      ...prev,
                      [side]: e.target.value as StatusAilmentId,
                    }))
                  }
                  className="min-w-0 flex-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-1 text-xs text-[var(--pr-text)]"
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS_IT[s]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const res = inflictStatus(pkmn, sp, inflictTargetSide[side]);
                    if (res.blockedReason) {
                      logCombatEvent('status', res.blockedReason);
                    } else {
                      const berry = applyHeldBerryCheck(res.updatedPokemon, sp);
                      mutateCombatantPokemon(pkmnTargetId, berry.pokemon);
                      logCombatEvent(
                        'status',
                        `${pkmn.nickname} affetto da ${STATUS_LABELS_IT[res.appliedId!]}${
                          res.immediateDamage > 0
                            ? ` (−${res.immediateDamage} PS)`
                            : ''
                        }.${berry.logText ? ` • ${berry.logText}` : ''}`,
                      );
                    }
                  }}
                  className="rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-xs font-medium text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  Infliggi
                </button>
              </div>
              {(() => {
                const normTrainer = normalizeTrainer(trainer);
                const usable = data.items.filter(
                  (it) =>
                    it.inBattleUsable &&
                    (it.category === 'healing' ||
                      it.category === 'status' ||
                      it.category === 'berry') &&
                    getInventoryCount(normTrainer, it.id) > 0,
                );
                if (usable.length === 0) return null;
                return (
                  <div className="flex max-h-32 flex-wrap items-center gap-1 overflow-y-auto pt-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      Zaino:
                    </span>
                    {usable.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          const res = applyItemToPokemon(
                            normTrainer,
                            pkmn,
                            sp,
                            item,
                            activeDefenseMode,
                            { inBattle: true, consumeFromBag: true },
                          );
                          if (res.ok) {
                            updateTrainer({
                              inventory: res.updatedTrainer.inventory,
                            });
                            mutateCombatantPokemon(
                              pkmnTargetId,
                              res.updatedPokemon,
                            );
                            if (isTrackerAutoCounting) {
                              const actRef =
                                activeTurnTracker.activeTurnRefId ??
                                pkmnTargetId;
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
                        }}
                        className="rounded border border-[var(--pr-accent-emerald)]/35 bg-[var(--pr-accent-emerald)]/10 px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-emerald)] hover:bg-[var(--pr-accent-emerald)]/20"
                      >
                        {item.nameIt} (×{getInventoryCount(normTrainer, item.id)})
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>
          </>
        ) : (
          <p className="text-sm text-[var(--pr-text-muted)]">
            Seleziona un Pokémon per questo slot.
          </p>
        )}
      </div>
    );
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
  ): boolean => {
    if (prompt.defenderRefId.startsWith('wild:')) return true;
    if (
      !prompt.defenderOwnerId ||
      prompt.defenderOwnerId === 'wild' ||
      prompt.defenderOwnerId === 'npc'
    ) {
      return true;
    }
    const mon = resolveCombatantByRef(prompt.defenderRefId);
    if (!mon) return false;
    if (mon.isWild) return true;
    return Boolean(
      findNpcTrainerForPokemon(
        activeNpcRoster,
        mon.instanceId,
        activeArena.activeNpcTrainerId,
      ),
    );
  };

  const resolveMasterOwnerLabel = (
    ownerId?: string,
    refId?: string,
  ): string | null => {
    if (refId?.startsWith('trainer:')) {
      if (refId === 'trainer:local') {
        return trainer.name.trim() || 'Allenatore';
      }
      if (refId.startsWith('trainer:player:')) {
        const pid = refId.slice('trainer:player:'.length);
        return roomDoc?.players?.[pid]?.trainerName || 'Allenatore';
      }
      if (refId.startsWith('trainer:npc:')) {
        const npcId = refId.slice('trainer:npc:'.length);
        return activeNpcRoster.find((n) => n.id === npcId)?.name || 'Master';
      }
    }
    const pkmn = refId ? resolveCombatantByRef(refId) : null;
    if (pkmn || refId) {
      const badge = resolveCombatantOwnerBadge({
        pkmn,
        refId: refId ?? null,
        isLive,
        roomCombatants,
        npcRoster: activeNpcRoster,
        activeNpcTrainerId: activeArena.activeNpcTrainerId,
        localTrainerName: trainer.name.trim() || 'Allenatore',
      });
      if (
        badge.kind === 'wild' &&
        !pkmn &&
        isLive &&
        ownerId &&
        ownerId !== 'wild' &&
        ownerId !== 'npc'
      ) {
        return roomDoc?.players?.[ownerId]?.trainerName || badge.label;
      }
      return badge.label;
    }
    if (ownerId === 'wild') return 'Selvatico';
    if (ownerId === 'npc') return 'Master';
    if (ownerId && isLive) {
      return roomDoc?.players?.[ownerId]?.trainerName || null;
    }
    return null;
  };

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

  const masterBannerToneStyles: Record<
    ArenaTurnBannerTone,
    { container: string; dot: string; badge: string }
  > = {
    action_you: {
      container:
        'border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-accent-emerald)]/12',
      dot: 'bg-[var(--pr-accent-emerald)]',
      badge:
        'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/20 text-[var(--pr-accent-emerald)]',
    },
    reaction_you: {
      container:
        'border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-accent-crimson)]/12',
      dot: 'bg-[var(--pr-accent-crimson)] animate-pulse',
      badge:
        'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson)]',
    },
    waiting: {
      container:
        'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/10',
      dot: 'bg-[var(--pr-accent-sky)] animate-pulse',
      badge:
        'border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/15 text-[var(--pr-accent-sky)]',
    },
    paused: {
      container:
        'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/12',
      dot: 'bg-[var(--pr-accent-gold)]',
      badge:
        'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)]',
    },
    warning: {
      container:
        'border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/12',
      dot: 'bg-[var(--pr-accent-crimson)]',
      badge:
        'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson)]',
    },
    round_end: {
      container:
        'border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-accent-emerald)]/12',
      dot: 'bg-[var(--pr-accent-emerald)]',
      badge:
        'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/20 text-[var(--pr-accent-emerald)]',
    },
    idle: {
      container: 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)]',
      dot: 'bg-[var(--pr-text-muted)]',
      badge:
        'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]',
    },
  };
  const masterBannerTone = masterBannerToneStyles[masterTurnBanner.tone];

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

      {/* Barra Fissa Regia Turno Master — A chi tocca adesso? */}
      <section
        aria-label="Regia Turno Master"
        role="status"
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 shadow-sm transition-colors ${masterBannerTone.container}`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${masterBannerTone.dot}`}
              aria-hidden="true"
            />
            <span className="font-display font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              Regia Turno
            </span>
            <span className="font-mono-num rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-bold text-[var(--pr-text)]">
              Round{' '}
              {activeTurnTracker.active
                ? activeTurnTracker.round
                : activeArena.round}
            </span>
            {masterTurnBanner.ownerLabel && (
              <span
                className={`rounded-md border px-2 py-0.5 font-bold ${masterBannerTone.badge}`}
              >
                {masterTurnBanner.ownerLabel}
              </span>
            )}
            {activeTurnTracker.active && masterTurnBanner.actorName && (
              <span className="font-mono-num rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-semibold text-[var(--pr-text)]">
                Azioni {masterTurnBanner.actionsUsed}/
                {masterTurnBanner.maxActions}
              </span>
            )}
            {activeTurnTracker.active &&
              masterTurnBanner.actionPenaltyDice > 0 && (
                <span className="font-mono-num rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/20 px-2 py-0.5 font-bold text-[var(--pr-accent-gold)]">
                  Penalità −{masterTurnBanner.actionPenaltyDice}d6
                </span>
              )}
          </div>
          <div className="font-display text-sm font-bold text-[var(--pr-text)]">
            {masterTurnBanner.headlineIt}
          </div>
          {masterTurnBanner.subtextIt && (
            <p className="text-xs text-[var(--pr-text-muted)]">
              {masterTurnBanner.subtextIt}
            </p>
          )}
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {masterTurnBanner.phase === 'initiative_needed' && (
            <button
              type="button"
              onClick={handleStartBattleRollInitiatives}
              className="pr-btn-primary text-xs"
            >
              <span>🎲 Avvia Turni (Tira Iniziativa)</span>
            </button>
          )}

          {masterTurnBanner.phase === 'resolve_hit' && (
            <button
              type="button"
              disabled={resolveHitBusy}
              onClick={() => {
                void handleResolveHitOneTap();
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45 ${
                selectedMove?.category === 'Support'
                  ? 'bg-[var(--pr-accent-emerald)]'
                  : 'bg-[var(--pr-accent-crimson)]'
              }`}
            >
              <span>
                {selectedMove?.category === 'Support'
                  ? '✨ Risolvi Mossa'
                  : '⚡ Risolvi Colpo'}
              </span>
            </button>
          )}

          {masterTurnBanner.phase === 'blocking_status' && (
            <button
              type="button"
              disabled={!canAdvanceCurrentTurn}
              onClick={handleConsumeBlockingStatusAndAdvance}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-crimson)] px-3.5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-45"
            >
              <span>⚡ Consuma stato e passa turno</span>
            </button>
          )}

          {masterTurnBanner.phase === 'end_round' && (
            <button
              type="button"
              onClick={handleEndRound}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90"
            >
              <span>🏁 Chiudi Round → Round {activeArena.round + 1}</span>
            </button>
          )}

          {masterTurnBanner.phase === 'active_turn' &&
            (masterTurnBanner.needsAttackerSync &&
            masterTurnBanner.actorRefId ? (
              <button
                type="button"
                onClick={() => {
                  if (masterTurnBanner.actorRefId) {
                    handleSelectSlotAsAttacker(masterTurnBanner.actorRefId);
                    setMasterArenaTab('fight');
                  }
                }}
                className="pr-btn-primary text-xs"
              >
                <span>
                  🎯 Metti in azione{' '}
                  {masterTurnBanner.actorName ?? 'combattente'}
                </span>
              </button>
            ) : (
              <button
                type="button"
                disabled={!canAdvanceCurrentTurn}
                onClick={handleCompleteTurn}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-sky)] px-3.5 py-2 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-45"
              >
                <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Concludi Turno →</span>
              </button>
            ))}

          {masterTurnBanner.phase === 'paused' && (
            <button
              type="button"
              onClick={handleToggleFreeplayPause}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)]/20 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/30"
            >
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Riprendi Tracker</span>
            </button>
          )}
        </div>
      </section>

      {/* Barra Effetti di Campo attivi (Terreno, Ventoincoda, Barriere, Trappole) */}
      {(activeBattlefield.terrain !== 'none' ||
        (activeBattlefield.attackerTailwindRounds ?? 0) > 0 ||
        (activeBattlefield.defenderTailwindRounds ?? 0) > 0 ||
        activeBattlefield.attackerScreens.length > 0 ||
        activeBattlefield.defenderScreens.length > 0 ||
        activeBattlefield.defenderHazards.length > 0) && (
        <div
          aria-label="Effetti di Campo attivi"
          className="pr-panel-inset flex flex-wrap items-center gap-1.5 px-3.5 py-2 text-[11px]"
        >
          <span className="font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
            Campo:
          </span>
          {activeBattlefield.terrain !== 'none' && (
            <span className="rounded-md border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/15 px-2 py-0.5 font-semibold text-[var(--pr-accent-emerald)]">
              {TERRAIN_LABELS_IT[activeBattlefield.terrain]}
              {terrainRoundsLeft > 0 ? ` (${terrainRoundsLeft} Rnd)` : ''}
            </span>
          )}
          {(activeBattlefield.attackerTailwindRounds ?? 0) > 0 && (
            <span className="rounded-md border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-accent-teal)]/15 px-2 py-0.5 font-semibold text-[var(--pr-accent-teal)]">
              🍃 Ventoincoda Att. ({activeBattlefield.attackerTailwindRounds} Rnd)
            </span>
          )}
          {(activeBattlefield.defenderTailwindRounds ?? 0) > 0 && (
            <span className="rounded-md border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-accent-teal)]/15 px-2 py-0.5 font-semibold text-[var(--pr-accent-teal)]">
              🍃 Ventoincoda Dif. ({activeBattlefield.defenderTailwindRounds} Rnd)
            </span>
          )}
          {activeBattlefield.attackerScreens.map((sc) => (
            <span
              key={`bar-atk-sc-${sc}`}
              className="rounded-md border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-accent-emerald)]/10 px-2 py-0.5 font-semibold text-[var(--pr-accent-emerald)]"
            >
              Att: {SCREEN_LABELS_IT[sc]}
            </span>
          ))}
          {activeBattlefield.defenderScreens.map((sc) => (
            <span
              key={`bar-def-sc-${sc}`}
              className="rounded-md border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-accent-sky)]/10 px-2 py-0.5 font-semibold text-[var(--pr-accent-sky)]"
            >
              Dif: {SCREEN_LABELS_IT[sc]}
            </span>
          ))}
          {activeBattlefield.defenderHazards.map((hz) => (
            <span
              key={`bar-def-hz-${hz}`}
              className="rounded-md border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-accent-gold)]/10 px-2 py-0.5 font-semibold text-[var(--pr-accent-gold)]"
            >
              {HAZARD_LABELS_IT[hz]}
            </span>
          ))}
        </div>
      )}

      {/* Toast 1-clic Abilità d'Ingresso (Blocco 2.2-D & 2.4-C Multi-Nemico) */}
      {pendingEntryAbilities.length > 0 && (
        <section
          aria-label="Abilità d'ingresso in campo"
          className="space-y-2"
        >
          {pendingEntryAbilities.map((prompt) => {
            const multiTargetNames =
              prompt.targetRefIds && prompt.targetRefIds.length > 1
                ? prompt.targetRefIds
                    .map((id) => combatantsById[id]?.nickname ?? id)
                    .join(', ')
                : null;
            return (
              <div
                key={prompt.id}
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-4 py-2.5 text-xs text-[var(--pr-accent-gold)] shadow-sm"
              >
                <div className="flex items-center gap-2">
                  <Sparkles
                    className="h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
                    aria-hidden="true"
                  />
                  <span>
                    ✨ <strong>{prompt.pokemonName}</strong> entra in campo con{' '}
                    <strong>{prompt.abilityNameIt}</strong> → {prompt.summaryIt}
                    {multiTargetNames && (
                      <span className="ml-1.5 inline-flex items-center rounded-md border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-accent-gold)]/20 px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold)]">
                        su {multiTargetNames}
                      </span>
                    )}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={entryAbilityBusyId !== null}
                    onClick={() => void handleApplyPendingEntryAbility(prompt.id)}
                    className="rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1 text-xs font-bold text-[var(--pr-on-accent)] transition-colors hover:bg-[var(--pr-accent-gold)]/90 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    Applica
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDismissPendingEntryAbility(prompt.id)}
                    className="rounded-lg border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-surface-inset)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-accent-gold)] transition-colors hover:bg-[var(--pr-accent-gold)]/20"
                  >
                    Ignora
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Banner non bloccante 1-Clic Subentro Multi-KO (Blocco 2.4-C) */}
      {(multiKoQueue.length >= 2 ||
        (battleSides.format !== '1v1' &&
          multiKoQueue.some((slot) => slot.candidateRefIds.length > 0))) && (
        <section
          aria-label="Subentro Multi-KO"
          className="space-y-3 rounded-2xl border border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/15 p-4 text-xs text-[var(--pr-accent-crimson)] shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-[var(--pr-accent-crimson)]">
              🔄 Subentro Multi-KO ({multiKoQueue.length} Pokémon a 0 PS)
            </div>
            <button
              type="button"
              disabled={
                multiKoBusy ||
                !multiKoQueue.some(
                  (slot) =>
                    effectiveMultiKoSelections[slot.koRefId] &&
                    effectiveMultiKoSelections[slot.koRefId] !== '__none__',
                )
              }
              onClick={() => void handleDeployAllMultiKoReplacements()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-crimson)] px-3 py-1.5 text-xs font-bold text-white transition-colors hover:bg-[var(--pr-accent-crimson-hover)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              <span>⚡ Schiera Tutti i Sostituti</span>
            </button>
          </div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {multiKoQueue.map((slot) => {
              const selectedVal =
                effectiveMultiKoSelections[slot.koRefId] ?? '__none__';
              const usedByOtherSlots = new Set<string>();
              for (const other of multiKoQueue) {
                if (other.koRefId === slot.koRefId || other.side !== slot.side) {
                  continue;
                }
                const otherVal = effectiveMultiKoSelections[other.koRefId];
                if (otherVal && otherVal !== '__none__') {
                  usedByOtherSlots.add(otherVal);
                }
              }
              return (
                <div
                  key={`mko-slot-${slot.koRefId}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-crimson)]/35 bg-[var(--pr-surface-inset)]/90 px-3 py-2"
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        slot.side === 'ally'
                          ? 'bg-[var(--pr-accent-sky)]/20 text-[var(--pr-accent-sky)]'
                          : 'bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson)]'
                      }`}
                    >
                      {slot.side === 'ally' ? 'Alleato' : 'Avversario'}
                    </span>
                    <span className="font-semibold text-[var(--pr-accent-crimson)]">
                      💀 {slot.koName}
                    </span>
                  </div>
                  <select
                    aria-label={`Sostituto per ${slot.koName}`}
                    value={selectedVal}
                    onChange={(e) =>
                      setMultiKoSelections((prev) => ({
                        ...prev,
                        [slot.koRefId]: e.target.value,
                      }))
                    }
                    className="rounded-lg border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-surface)] px-2.5 py-1 text-xs font-medium text-[var(--pr-text)]"
                  >
                    {slot.candidateRefIds.map((candId) => {
                      const candMon = combatantsById[candId];
                      const isTakenByOther = usedByOtherSlots.has(candId);
                      return (
                        <option
                          key={candId}
                          value={candId}
                          disabled={isTakenByOther}
                        >
                          {candMon
                            ? `${candMon.nickname} (${candMon.currentHp} PS)`
                            : candId}
                          {isTakenByOther ? ' (già selezionato)' : ''}
                        </option>
                      );
                    })}
                    <option value="__none__">
                      Lascia vuoto / non sostituire
                    </option>
                  </select>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Banner non bloccante: KO Squadra PNG → Cambio 1-clic (Blocco 2.2-D) */}
      {koNpcPrompt && (
        <section
          aria-label="Cambio 1-clic squadra PNG"
          className="space-y-2.5 rounded-2xl border border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/15 p-4 text-xs text-[var(--pr-accent-crimson)] shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-bold text-[var(--pr-accent-crimson)]">
              🔴 {koNpcPrompt.koPokemon.nickname} di{' '}
              {koNpcPrompt.npcTrainer.name} è KO! Manda il prossimo (
              {koNpcPrompt.aliveMembers.length}/{koNpcPrompt.totalCount}{' '}
              disponibili)
            </div>
            <RankBadge rank={koNpcPrompt.npcTrainer.rank} />
          </div>
          <div className="flex flex-wrap gap-2">
            {koNpcPrompt.aliveMembers.map((member) => {
              const memberSp = data.speciesMap[member.speciesId];
              const memberDerived = memberSp
                ? calculateDerivedStats(member, memberSp, activeDefenseMode, undefined, {
                    weather: activeWeather,
                    terrain: activeBattlefield.terrain,
                    tailwindActive:
                      koNpcPrompt.side === 'attacker'
                        ? (activeBattlefield.attackerTailwindRounds ?? 0) > 0
                        : (activeBattlefield.defenderTailwindRounds ?? 0) > 0,
                  })
                : null;
              const maxHp = memberDerived?.maxHp ?? Math.max(member.currentHp, 1);
              return (
                <button
                  key={member.instanceId}
                  type="button"
                  onClick={() =>
                    void handleDeployNpcReplacement(
                      koNpcPrompt.npcTrainer,
                      member,
                      koNpcPrompt.side,
                      koNpcPrompt.koRefId,
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-surface)] px-3 py-1.5 text-left text-xs text-[var(--pr-text)] transition-colors hover:border-[var(--pr-accent-crimson)] hover:bg-[var(--pr-accent-crimson)]/20"
                >
                  {memberSp && (
                    <PokemonSprite
                      species={memberSp}
                      typeChart={data.typeChart}
                      size="sm"
                    />
                  )}
                  <div className="flex flex-col">
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold">{member.nickname}</span>
                      <RankBadge rank={member.rank} />
                    </div>
                    <span className="font-mono-num text-[11px] text-[var(--pr-accent-emerald)]">
                      PS {member.currentHp}/{maxHp}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Card non bloccante: Fine Lotta & Ricompense (Blocco 2.2-D) */}
      {victoryCandidate &&
        victoryCandidate.key !== dismissedVictoryKey &&
        (() => {
          const isMatchingForm =
            victoryFormOverrides?.key === victoryCandidate.key;
          const moneyVal = isMatchingForm
            ? victoryFormOverrides.money
            : victoryCandidate.summary.suggestedMoney;
          const tpVal = isMatchingForm
            ? victoryFormOverrides.tp
            : victoryCandidate.summary.suggestedTrainingPoints;
          const cleanArenaVal = isMatchingForm
            ? victoryFormOverrides.cleanArena
            : true;
          const selectedPlayerIds = isMatchingForm
            ? victoryFormOverrides.selectedPlayerIds
            : defaultVictoryPlayerIds;

          const updateVictoryForm = (
            patch: Partial<{
              money: number;
              tp: number;
              cleanArena: boolean;
              selectedPlayerIds: string[];
            }>,
          ) => {
            setVictoryFormOverrides({
              key: victoryCandidate.key,
              money: patch.money ?? moneyVal,
              tp: patch.tp ?? tpVal,
              cleanArena: patch.cleanArena ?? cleanArenaVal,
              selectedPlayerIds: patch.selectedPlayerIds ?? selectedPlayerIds,
            });
          };

          const toggleRecipientPlayer = (pid: string) => {
            const exists = selectedPlayerIds.includes(pid);
            const next = exists
              ? selectedPlayerIds.filter((id) => id !== pid)
              : [...selectedPlayerIds, pid];
            updateVictoryForm({ selectedPlayerIds: next });
          };

          return (
            <section
              aria-label="Fine Lotta e Ricompense"
              className="space-y-3 rounded-2xl border border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-accent-emerald)]/10 p-4 text-xs text-[var(--pr-accent-emerald)] shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-[var(--pr-accent-emerald)]">
                    🏆 Fine Lotta &amp; Ricompense
                  </h2>
                  <p className="text-[11px] text-[var(--pr-accent-emerald)]/80">
                    {victoryCandidate.reasonLabel}
                    {victoryCandidate.summary.npcRank
                      ? ` • Rango PNG: ${RANK_CONFIGS[victoryCandidate.summary.npcRank].nameIt}`
                      : ''}
                  </p>
                </div>
                <span className="rounded-md border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-accent-emerald)]/20 px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-emerald)]">
                  {victoryCandidate.summary.encounterKind === 'npc'
                    ? 'Lotta Allenatore PNG'
                    : 'Incontro Selvatico'}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                    ₽ Pokédollari
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={moneyVal}
                    onChange={(e) =>
                      updateVictoryForm({
                        money: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="font-mono-num rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-gold)]"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                    +PA (Punti Allenamento)
                  </span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    step={1}
                    value={tpVal}
                    onChange={(e) =>
                      updateVictoryForm({
                        tp: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                    className="font-mono-num rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)]"
                  />
                </label>

                <div className="flex flex-col gap-1">
                  <span className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                    Destinatari
                  </span>
                  {isLive && roomPlayersList.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {roomPlayersList.map((p) => {
                        const checked = selectedPlayerIds.includes(p.playerId);
                        return (
                          <button
                            key={p.playerId}
                            type="button"
                            onClick={() => toggleRecipientPlayer(p.playerId)}
                            className={`rounded-md border px-2 py-1 text-[11px] font-semibold transition-colors ${
                              checked
                                ? 'border-[var(--pr-accent-emerald)]/70 bg-[var(--pr-accent-emerald)]/25 text-[var(--pr-accent-emerald)]'
                                : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                            }`}
                          >
                            {checked ? '✓ ' : ''}
                            {p.trainerName}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-[11px] text-[var(--pr-text)]">
                      {trainer.name || 'Allenatore'} (
                      {victoryCandidate.summary.participantPokemonIds.length}{' '}
                      Pokémon partecipanti)
                    </div>
                  )}
                </div>
              </div>

              <label className="flex items-center gap-2 text-[11px] text-[var(--pr-text)]">
                <input
                  type="checkbox"
                  checked={cleanArenaVal}
                  onChange={(e) =>
                    updateVictoryForm({ cleanArena: e.target.checked })
                  }
                  className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-emerald)]"
                />
                <span>
                  Pulisci Turn Tracker, stati volatili, trasformazioni
                  temporanee e modificatori di scena (preserva PS, PV e stati
                  persistenti)
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={victoryBusy || (isLive && selectedPlayerIds.length === 0)}
                  onClick={() =>
                    void handleCompleteBattleWithRewards(
                      {
                        grantRewards: true,
                        moneyDelta: moneyVal,
                        trainingPointsDelta: tpVal,
                        grantVictory: victoryCandidate.summary.grantVictory,
                        ...(isLive
                          ? { targetPlayerIds: selectedPlayerIds }
                          : {}),
                        participantPokemonIds:
                          victoryCandidate.summary.participantPokemonIds,
                        cleanArena: cleanArenaVal,
                        logMessage: `🏆 Vittoria! ${victoryCandidate.reasonLabel} (+₽${moneyVal}, +${tpVal} PA).`,
                      },
                      victoryCandidate.key,
                    )
                  }
                  className="rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 py-1.5 text-xs font-bold text-[var(--pr-on-accent)] transition-colors hover:bg-[var(--pr-accent-emerald)]/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  🏆 Assegna Ricompense &amp; Chiudi Lotta
                </button>
                <button
                  type="button"
                  disabled={victoryBusy}
                  onClick={() =>
                    void handleCompleteBattleWithRewards(
                      {
                        grantRewards: false,
                        cleanArena: true,
                        logMessage: '🧹 Arena pulita al termine della lotta.',
                      },
                      victoryCandidate.key,
                    )
                  }
                  className="rounded-lg border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/15 px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-sky)] transition-colors hover:bg-[var(--pr-accent-sky)]/25 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  🧹 Solo Pulisci Arena
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedVictoryKey(victoryCandidate.key)}
                  className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-text-muted)] transition-colors hover:bg-[var(--pr-surface-hover)]"
                >
                  Continua Scena (Ignora)
                </button>
              </div>
            </section>
          );
        })()}

      {/* Barra Turni & Iniziativa Unificata (Blocco 2.1-C) */}
      <section
        aria-label="Barra Turni e Iniziativa"
        className="pr-card-editorial"
      >
        <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-display inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--pr-accent-gold)]">
              <Clock className="h-4 w-4" aria-hidden="true" />
              <span>Barra Turni</span>
            </span>
            <span className="font-mono-num rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-text)]">
              Round {activeTurnTracker.active ? activeTurnTracker.round : activeArena.round}
            </span>
            {activeTurnTracker.freeplayPaused && (
              <span className="rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/20 px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold)]">
                Pausa Roleplay (Turno Libero)
              </span>
            )}
            <button
              type="button"
              onClick={handleToggleTrickRoom}
              aria-pressed={trickRoomActive}
              title="Inverti ordine di Iniziativa (Distortozona)"
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-bold transition-colors ${
                trickRoomActive
                  ? 'border-[var(--pr-accent-violet)]/70 bg-[var(--pr-accent-violet)]/25 text-[var(--pr-accent-violet)]'
                  : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
              }`}
            >
              <span>Distortozona ⇅</span>
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleStartBattleRollInitiatives}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-accent)] transition-colors hover:bg-[var(--pr-accent-gold)]/90"
            >
              <D6SuccessIcon size={15} />
              <span>
                {activeTurnTracker.active
                  ? 'Ritira Iniziative'
                  : 'Avvia Lotta / Tira Iniziative'}
              </span>
            </button>

            {activeTurnTracker.active && (
              <>
                <button
                  type="button"
                  onClick={handleCompleteTurn}
                  disabled={!canAdvanceCurrentTurn}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-45 ${
                    nextTurnPreview?.shouldEndRound
                      ? 'bg-[var(--pr-accent-emerald)]'
                      : 'bg-[var(--pr-accent-sky)]'
                  }`}
                >
                  <SkipForward className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {nextTurnPreview?.shouldEndRound
                      ? `Chiudi Round ${activeArena.round} → Round ${activeArena.round + 1}`
                      : 'Concludi Turno →'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleDelayActiveTurn}
                  disabled={!activeTurnTracker.activeTurnRefId}
                  className="inline-flex items-center gap-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-45"
                >
                  <Clock className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]" aria-hidden="true" />
                  <span>Ritarda Turno</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleFreeplayPause}
                  aria-pressed={activeTurnTracker.freeplayPaused}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                    activeTurnTracker.freeplayPaused
                      ? 'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/30'
                      : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                  }`}
                >
                  {activeTurnTracker.freeplayPaused ? (
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {activeTurnTracker.freeplayPaused
                      ? 'Riprendi Tracker'
                      : 'Pausa Roleplay'}
                  </span>
                </button>
              </>
            )}

            {/* Aggiungi Combattente (rinforzi & Allenatori) */}
            {(() => {
              const trackedIds = new Set(
                activeTurnTracker.entries.map((e) => e.refId),
              );
              const availablePokemonOptions = isLive
                ? roomCombatants
                    .filter((c) => !trackedIds.has(c.refId))
                    .map((c) => ({
                      refId: c.refId,
                      label: `${c.pokemon.nickname} (${c.ownerName || (c.ownerId === 'wild' ? 'Selv.' : '')})`,
                    }))
                : allLocalCombatants
                    .filter((p) => !trackedIds.has(p.instanceId))
                    .map((p) => ({
                      refId: p.instanceId,
                      label: `${p.nickname} (${p.isWild ? 'Selv.' : 'Squadra'})`,
                    }));

              const availableTrainerOptions: Array<{
                refId: string;
                label: string;
              }> = [];
              if (isLive) {
                for (const p of roomPlayersList) {
                  const refId = `trainer:player:${p.playerId}`;
                  if (!trackedIds.has(refId)) {
                    availableTrainerOptions.push({
                      refId,
                      label: `🧑 ${p.trainerName}${p.playerId === roomPlayerId ? ' (Tu)' : ''}`,
                    });
                  }
                }
              } else {
                const refId = 'trainer:local';
                if (!trackedIds.has(refId)) {
                  availableTrainerOptions.push({
                    refId,
                    label: `🧑 ${trainer.name.trim() || 'Allenatore'} (Locale)`,
                  });
                }
              }
              for (const npc of activeNpcRoster) {
                const refId = `trainer:npc:${npc.id}`;
                if (!trackedIds.has(refId)) {
                  availableTrainerOptions.push({
                    refId,
                    label: `🧑 ${npc.name} (PNG${activeNpcTrainer?.id === npc.id ? ' attivo' : ''})`,
                  });
                }
              }

              if (
                availablePokemonOptions.length === 0 &&
                availableTrainerOptions.length === 0
              ) {
                return null;
              }
              return (
                <div className="flex items-center gap-1">
                  <select
                    aria-label="Aggiungi combattente alla barra turni"
                    value={addCombatantRefId}
                    onChange={(e) => setAddCombatantRefId(e.target.value)}
                    className="max-w-[180px] rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-1.5 text-xs text-[var(--pr-text)]"
                  >
                    <option value="">+ Combattente…</option>
                    {availablePokemonOptions.length > 0 && (
                      <optgroup label="Pokémon">
                        {availablePokemonOptions.map((opt) => (
                          <option key={opt.refId} value={opt.refId}>
                            {opt.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {availableTrainerOptions.length > 0 && (
                      <optgroup label="Allenatori (Scena d'Azione)">
                        {availableTrainerOptions.map((opt) => (
                          <option key={opt.refId} value={opt.refId}>
                            {opt.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  <button
                    type="button"
                    disabled={!addCombatantRefId}
                    onClick={() => handleAddCombatantToTracker(addCombatantRefId)}
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/15 px-2 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/25 disabled:opacity-40"
                    title="Aggiungi combattente selezionato"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">Aggiungi</span>
                  </button>
                </div>
              );
            })()}
          </div>
        </div>

        {/* Banner compatto Turno Allenatore (Blocco 2.2-D) */}
        {activeTurnTracker.active &&
          activeTurnEntry?.entityKind === 'trainer' && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/15 px-3 py-2 text-xs text-[var(--pr-accent-sky)]"
            >
              <div className="flex items-center gap-2">
                <span className="text-base" aria-hidden="true">
                  🧑
                </span>
                <span>
                  <strong>Turno Allenatore: {activeTurnEntry.displayName}</strong>{' '}
                  — Gli slot Pokémon in campo restano invariati.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={!attacker || !defender || !attackerSpecies || !defenderSpecies}
                  title={
                    !attacker || !defender || !attackerSpecies || !defenderSpecies
                      ? 'Seleziona Attaccante e Bersaglio per aprire la sezione Cattura'
                      : undefined
                  }
                  onClick={() => {
                    scheduleBannerScroll('arena-capture-section');
                  }}
                  className="rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-surface-inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/25 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  🔴 Cattura
                </button>
                <button
                  type="button"
                  onClick={() => {
                    scheduleBannerScroll('arena-maneuvers-section');
                  }}
                  className="rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-surface-inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/25"
                >
                  🎲 Manovra / Prova
                </button>
                <button
                  type="button"
                  onClick={() => {
                    scheduleBannerScroll('arena-bag-section');
                  }}
                  className="rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-surface-inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/25"
                >
                  🎒 Borsa
                </button>
              </div>
            </div>
          )}

        {/* Banner Tentennamento / Ricarica per il combattente di turno */}
        {activeTurnTracker.active &&
          activeTurnEntry &&
          activeTurnEntry.entityKind !== 'trainer' &&
          (() => {
            const activePkmn = resolveCombatantByRef(activeTurnEntry.refId);
            const isFlinched = Boolean(activePkmn?.flinched);
            const isRecharging =
              (activeTurnEntry.refId === attackerRefId &&
                Boolean(activeBattlefield.attackerMustRecharge)) ||
              (activeTurnEntry.refId === defenderRefId &&
                Boolean(activeBattlefield.defenderMustRecharge));
            if (!isFlinched && !isRecharging) return null;
            const statusText = [
              isFlinched ? 'Tentennato' : null,
              isRecharging ? 'In Ricarica' : null,
            ]
              .filter(Boolean)
              .join(' e ');
            return (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 px-3 py-2 text-xs text-[var(--pr-accent-crimson)]"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle
                    className="h-4 w-4 shrink-0 text-[var(--pr-accent-crimson)]"
                    aria-hidden="true"
                  />
                  <span>
                    <strong>{activeTurnEntry.displayName}</strong> è{' '}
                    <strong>{statusText}</strong> in questo turno.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleConsumeBlockingStatusAndAdvance}
                  disabled={!canAdvanceCurrentTurn}
                  className="inline-flex items-center gap-1 rounded-lg bg-[var(--pr-accent-crimson)] px-3 py-1 text-xs font-bold text-white hover:bg-[var(--pr-accent-crimson-hover)] disabled:opacity-45"
                >
                  <span>Consuma stato e passa turno →</span>
                </button>
              </div>
            );
          })()}

        {/* Avvisi morbidi (non bloccanti) su azioni > 5 o cambi > 2 */}
        {isTrackerAutoCounting &&
          attackerTurnEntry &&
          isOverRoundActionLimit(attackerTurnEntry) && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/10 px-3 py-1.5 text-xs text-[var(--pr-accent-gold)]"
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold)]" aria-hidden="true" />
              <span>
                <strong>{attackerTurnEntry.displayName}</strong> ha già eseguito{' '}
                {attackerTurnEntry.actionsUsed}/{SOFT_MAX_ACTIONS_PER_ROUND} azioni in
                questo Round (limite morbido Pokerole — puoi comunque proseguire).
              </span>
            </div>
          )}
        {switchLimitWarning && (
          <div
            role="status"
            className="flex items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/10 px-3 py-1.5 text-xs text-[var(--pr-accent-gold)]"
          >
            <span>{switchLimitWarning}</span>
            <button
              type="button"
              onClick={() => setSwitchLimitWarning(null)}
              aria-label="Chiudi avviso cambio"
              className="text-[var(--pr-accent-gold)] hover:text-[var(--pr-text)]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Slot ordinati dei combattenti */}
        {!activeTurnTracker.active || sortedTurnEntries.length === 0 ? null : (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {sortedTurnEntries.map((entry, idx) => {
              const isTrainerEntry = entry.entityKind === 'trainer';
              const pkmn = isTrainerEntry
                ? null
                : resolveCombatantByRef(entry.refId);
              const sp = pkmn ? data.speciesMap[pkmn.speciesId] : undefined;
              const currentHp =
                hpByRefId[entry.refId] ??
                (isTrainerEntry ? resolveTrainerEntryHp(entry) : pkmn?.currentHp ?? 0);
              const isKo = currentHp <= 0;
              const isCurrent =
                entry.refId === activeTurnTracker.activeTurnRefId && !isKo;
              const isFlinched = Boolean(pkmn?.flinched);
              const isRecharging =
                !isTrainerEntry &&
                ((entry.refId === attackerRefId &&
                  Boolean(activeBattlefield.attackerMustRecharge)) ||
                  (entry.refId === defenderRefId &&
                    Boolean(activeBattlefield.defenderMustRecharge)));
              const overLimit = isOverRoundActionLimit(entry);
              const isSelfTrainerEntry =
                isTrainerEntry &&
                (entry.refId === 'trainer:local' ||
                  (isLive && roomPlayerId && entry.ownerId === roomPlayerId));
              const normSelfTrainer = isSelfTrainerEntry
                ? normalizeTrainer(trainer)
                : null;

              return (
                <div
                  key={entry.refId}
                  className={`flex min-w-[205px] max-w-[240px] shrink-0 flex-col justify-between gap-2 rounded-xl border p-2.5 text-xs transition-colors ${
                    isCurrent
                      ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/15 shadow-sm shadow-emerald-500/10'
                      : isKo
                        ? 'border-[var(--pr-border)] bg-[var(--pr-bg)] opacity-60'
                        : entry.turnCompleted
                          ? 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] opacity-80'
                          : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleJumpToTurn(entry.refId)}
                      title={
                        isTrainerEntry
                          ? 'Porta subito il turno su questo Allenatore'
                          : 'Porta subito il turno su questo combattente (imposta come Attaccante)'
                      }
                      className="flex min-w-0 flex-1 items-center gap-2 text-left hover:opacity-90"
                    >
                      {isTrainerEntry ? (
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-accent-sky)]/20 text-base"
                          aria-label="Allenatore"
                        >
                          🧑
                        </span>
                      ) : sp ? (
                        <PokemonSprite
                          species={sp}
                          typeChart={data.typeChart}
                          size="sm"
                        />
                      ) : (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--pr-surface-alt)] text-[10px] font-bold text-[var(--pr-text-muted)]">
                          #{idx + 1}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1">
                          <span className="font-mono-num text-[10px] font-bold text-[var(--pr-accent-gold)]">
                            #{idx + 1}
                          </span>
                          <span className="truncate font-bold text-[var(--pr-text)]">
                            {entry.displayName}
                          </span>
                        </div>
                        <div className="font-mono-num text-[10px] text-[var(--pr-text-muted)]">
                          Iniz. <strong className="text-[var(--pr-accent-gold)]">{entry.initiativeTotal}</strong>{' '}
                          ({entry.baseInitiative}+{entry.initiativeDie})
                        </div>
                        {isTrainerEntry && (
                          <div className="font-mono-num text-[10px] text-[var(--pr-accent-sky)]">
                            {normSelfTrainer
                              ? (() => {
                                  const tDerived = calculateTrainerDerivedStats(
                                    normSelfTrainer,
                                    activeDefenseMode,
                                  );
                                  return `PS ${normSelfTrainer.currentHp ?? tDerived.maxHp}/${tDerived.maxHp} • PV ${normSelfTrainer.currentWill ?? tDerived.maxWill}/${tDerived.maxWill}`;
                                })()
                              : 'Allenatore'}
                          </div>
                        )}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRemoveCombatantFromTracker(entry.refId)}
                      aria-label={`Rimuovi ${entry.displayName} dalla barra turni`}
                      title="Rimuovi dalla barra turni"
                      className="rounded p-0.5 text-[var(--pr-text-subtle)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-accent-crimson)]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Badge di stato */}
                  <div className="flex flex-wrap items-center gap-1">
                    {isCurrent && (
                      <span className="rounded bg-[var(--pr-accent-emerald)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-on-accent)]">
                        DI TURNO
                      </span>
                    )}
                    {isTrainerEntry && (
                      <span className="rounded bg-[var(--pr-accent-sky)]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-sky)]">
                        Allenatore
                      </span>
                    )}
                    {isKo && (
                      <span className="rounded bg-[var(--pr-accent-crimson)]/80 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        KO
                      </span>
                    )}
                    {!isKo && entry.turnCompleted && (
                      <span className="rounded bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)]">
                        Ha agito
                      </span>
                    )}
                    {!isKo && !entry.turnCompleted && entry.delayed && (
                      <span className="rounded bg-[var(--pr-accent-gold)]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                        Ritardato
                      </span>
                    )}
                    {isFlinched && (
                      <span className="rounded bg-[var(--pr-accent-crimson)]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-crimson)]">
                        Tentennato
                      </span>
                    )}
                    {isRecharging && (
                      <span className="rounded bg-[var(--pr-accent-violet)]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-violet)]">
                        Ricarica
                      </span>
                    )}
                    {pkmn?.chargingMove && (
                      <span className="rounded bg-[var(--pr-accent-gold)]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                        ⚡ Carica: {pkmn.chargingMove.moveNameIt}
                      </span>
                    )}
                    {pkmn?.outOfRange && (
                      <span className="rounded bg-[var(--pr-accent-sky)]/25 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-sky)]">
                        🕳️ Fuori Tiro: {pkmn.outOfRange.moveNameIt}
                      </span>
                    )}
                  </div>

                  {/* Pallini Azioni usate (X/5) e pulsanti -1 / +1 */}
                  <div className="flex items-center justify-between gap-1 border-t border-[var(--pr-border)] pt-1.5">
                    <div
                      className="flex items-center gap-1"
                      title={`Azioni usate nel Round: ${entry.actionsUsed}/${SOFT_MAX_ACTIONS_PER_ROUND}`}
                    >
                      <span
                        className={`text-[11px] tracking-tight ${
                          overLimit ? 'text-[var(--pr-accent-gold)]' : 'text-[var(--pr-accent-sky)]'
                        }`}
                        aria-hidden="true"
                      >
                        {Array.from({ length: SOFT_MAX_ACTIONS_PER_ROUND })
                          .map((_, pipIdx) =>
                            pipIdx < entry.actionsUsed ? '●' : '○',
                          )
                          .join('')}
                      </span>
                      <span
                        className={`font-mono-num text-[10px] font-bold ${
                          overLimit ? 'text-[var(--pr-accent-gold)]' : 'text-[var(--pr-text-muted)]'
                        }`}
                      >
                        {entry.actionsUsed}/{SOFT_MAX_ACTIONS_PER_ROUND}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleAdjustTrackerActions(entry.refId, -1)}
                        disabled={entry.actionsUsed <= 0}
                        aria-label={`Riduci azioni di ${entry.displayName}`}
                        className="font-mono-num rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-35"
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAdjustTrackerActions(entry.refId, 1)}
                        aria-label={`Aumenta azioni di ${entry.displayName}`}
                        className="font-mono-num rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        +1
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
        </div>
      </section>

      {/* Pannello Master Reazioni Parallele (Blocco 2.4-C) */}
      {(activePendingReactions.length >= 2 ||
        (activePendingReactions.length >= 1 &&
          battleSides.format !== '1v1')) &&
        (() => {
          const resolvedCount = activePendingReactions.filter(
            (r) => r.status !== 'pending',
          ).length;
          const totalCount = activePendingReactions.length;
          const pendingCount = totalCount - resolvedCount;
          const firstPrompt = activePendingReactions[0];

          const formatReactionOutcome = (r: PendingReactionPrompt): string => {
            if (r.status === 'pending') return '⏳ In attesa';
            if (r.reactionChoice === 'clash') {
              return r.reactionNegatedHit
                ? `⚔️ ${r.reactionSummary ?? 'Contrasto riuscito'}`
                : `⚔️ ${r.reactionSummary ?? 'Contrasto fallito'}`;
            }
            if (
              r.reactionChoice === 'shield' ||
              (r.reactionDamageReduction ?? 0) > 0
            ) {
              return `🛡️ Scudo (−${r.reactionDamageReduction ?? 3})`;
            }
            if (r.reactionChoice === 'reaction_move') {
              return `⚡ ${r.reactionSummary ?? 'Mossa Reazione'}`;
            }
            if (r.reactionChoice === 'dodge' || r.reactionNegatedHit) {
              return r.reactionNegatedHit
                ? '💨 Schivato (0 danni)'
                : `💨 ${r.reactionSummary ?? 'Schivata fallita'}`;
            }
            return `💥 ${r.reactionSummary ?? 'Incassa'}`;
          };

          return (
            <section
              aria-label="Reazioni in Parallelo"
              role="status"
              className="space-y-2.5 rounded-2xl border border-[var(--pr-accent-sky)]/60 bg-[var(--pr-accent-sky)]/15 px-4 py-3 text-xs text-[var(--pr-accent-sky)] shadow-sm"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 font-bold">
                  <Shield
                    className="h-4 w-4 shrink-0 text-[var(--pr-accent-sky)]"
                    aria-hidden="true"
                  />
                  <span>
                    🛡️ Reazioni in Parallelo ({resolvedCount}/{totalCount}{' '}
                    risolte)
                  </span>
                  {firstPrompt && (
                    <span className="font-normal text-[var(--pr-accent-sky)]/85">
                      — {firstPrompt.attackerName} usa {firstPrompt.moveName} (
                      {firstPrompt.isNeverMiss
                        ? 'colpo sicuro'
                        : `${firstPrompt.accuracySuccesses} succ.`}
                      )
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {pendingCount > 0 && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-gold)]">
                      ⏳ {pendingCount} in attesa (puoi comunque risolvere)
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleClearParallelReactions}
                    className="rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-surface-inset)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/20"
                  >
                    Pulisci reazioni
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                {activePendingReactions.map((pr) => {
                  const isPending = pr.status === 'pending';
                  const perm = canUserRespondToPendingReaction({
                    prompt: pr,
                    isLive,
                    isMaster: isMasterViewAdmin,
                    localPlayerId: roomPlayerId,
                    isDefenderNpcOrWild: isMasterPromptDefenderNpcOrWild(pr),
                    defenderOwnerName: resolveMasterOwnerLabel(
                      pr.defenderOwnerId,
                      pr.defenderRefId,
                    ),
                  });

                  const actionButtons = (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={Boolean(pr.isNeverMiss)}
                        onClick={() =>
                          handleQuickResolveParallelReaction(pr, 'evasion')
                        }
                        className="rounded-lg bg-[var(--pr-accent-sky)] px-2.5 py-1 text-[11px] font-bold text-white hover:opacity-90 disabled:opacity-40"
                      >
                        Schiva
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickResolveParallelReaction(pr, 'shield')
                        }
                        className="rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/20 px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-violet)] hover:bg-[var(--pr-accent-violet)]/30"
                      >
                        Scudo
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickResolveParallelReaction(pr, 'take_hit')
                        }
                        className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        Incassa
                      </button>
                    </div>
                  );

                  return (
                    <div
                      key={pr.id}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                        isPending && perm.isPrimaryResponder
                          ? 'border-[var(--pr-accent-crimson)]/55 bg-[var(--pr-accent-crimson)]/12'
                          : 'border-[var(--pr-accent-sky)]/30 bg-[var(--pr-surface-inset)]/90'
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        {isPending && perm.isPrimaryResponder ? (
                          <span className="font-bold text-[var(--pr-accent-crimson)]">
                            🛡️ TOCCA A TE (Master)! Reagisci per{' '}
                            <span className="text-[var(--pr-text)]">
                              {pr.defenderName}
                            </span>
                          </span>
                        ) : isPending && perm.isMasterOverride ? (
                          <span className="font-medium text-[var(--pr-text)]">
                            ⏳ In attesa della reazione di{' '}
                            <strong>{perm.waitingForLabel}</strong> per{' '}
                            <strong>{pr.defenderName}</strong>...
                          </span>
                        ) : (
                          <>
                            <span className="font-bold text-[var(--pr-text)]">
                              {pr.defenderName}
                            </span>
                            <span
                              className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                isPending
                                  ? 'bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)]'
                                  : pr.reactionNegatedHit
                                    ? 'bg-[var(--pr-accent-emerald)]/20 text-[var(--pr-accent-emerald)]'
                                    : 'bg-[var(--pr-accent-sky)]/20 text-[var(--pr-accent-sky)]'
                              }`}
                            >
                              {formatReactionOutcome(pr)}
                            </span>
                          </>
                        )}
                      </div>

                      {isPending && perm.isPrimaryResponder ? (
                        actionButtons
                      ) : isPending && perm.isMasterOverride ? (
                        <details className="text-[11px]">
                          <summary className="cursor-pointer select-none rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1 font-semibold text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]">
                            ⚙️ Override Master ▾
                          </summary>
                          <div className="mt-1.5">{actionButtons}</div>
                        </details>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })()}

      {/* Finestra di Reazione Automatica (PendingReactionPrompt 1v1 singolo) */}
      {activePendingReactions.length <= 1 &&
        battleSides.format === '1v1' &&
        activeArena.pendingReaction?.status === 'pending' &&
        (() => {
          const pending = activeArena.pendingReaction;
          const perm = canUserRespondToPendingReaction({
            prompt: pending,
            isLive,
            isMaster: isMasterViewAdmin,
            localPlayerId: roomPlayerId,
            isDefenderNpcOrWild: isMasterPromptDefenderNpcOrWild(pending),
            defenderOwnerName: resolveMasterOwnerLabel(
              pending.defenderOwnerId,
              pending.defenderRefId,
            ),
          });
          const attackerEffectiveTypes: PokemonType[] =
            activeBattlefield.attackerTransform?.kind === 'terastallize' &&
            activeBattlefield.attackerTransform.teraType
              ? [activeBattlefield.attackerTransform.teraType]
              : attacker?.transformedState?.copiedTypes?.length
                ? attacker.transformedState.copiedTypes
                : (attackerSpecies?.types ?? []);
          const defenderReactionEntries = defender
            ? defender.knownMoveIds
                .map((id) => data.movesMap[id])
                .filter((m): m is MoveData => Boolean(m))
                .map((m) => {
                  const pr = canUseMoveAsPriorityReaction(
                    { ...defender, maxHp: defenderDerived?.maxHp },
                    m,
                    attackerEffectiveTypes,
                  );
                  return { move: m, pr };
                })
                .filter(
                  ({ move: m, pr }) =>
                    Boolean(
                      m.reaction ||
                        m.lateReaction ||
                        pr.canReact ||
                        pr.targetImmune,
                    ),
                )
            : [];

          const reactionActionControls = (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={
                  Boolean(effectiveReactionResult) ||
                  Boolean(pending.isNeverMiss) ||
                  Boolean(selectedMove?.neverMiss) ||
                  resolveHitBusy
                }
                onClick={() => handleReaction('evasion')}
                className="inline-flex items-center gap-1 rounded-lg bg-[var(--pr-accent-sky)] px-3 py-1.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-40"
              >
                <span>Schiva</span>
              </button>
              <button
                type="button"
                disabled={
                  Boolean(effectiveReactionResult) ||
                  selectedMove?.category === 'Support' ||
                  !defender?.knownMoveIds.some(
                    (id) => data.movesMap[id]?.category !== 'Support',
                  ) ||
                  resolveHitBusy
                }
                onClick={() => handleReaction('clash')}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-surface)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
              >
                <span>Contrasta</span>
              </button>
              {defenderReactionEntries.map(({ move: rm, pr }) => {
                const hasNativeReaction = Boolean(
                  rm.reaction || rm.lateReaction,
                );
                const priorityTag =
                  !hasNativeReaction && pr.abilityId === 'burla'
                    ? '[Burla]'
                    : !hasNativeReaction && pr.abilityId === 'aliraffica'
                      ? '[Aliraffica]'
                      : null;
                return (
                  <button
                    key={`pending-rm-${rm.id}`}
                    type="button"
                    title={pr.reasonIt}
                    onClick={() => handleUseDefenderReactionMove(rm)}
                    className={`rounded-lg border px-2.5 py-1.5 text-xs font-bold ${
                      pr.targetImmune
                        ? 'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/25'
                        : 'border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/20 text-[var(--pr-accent-violet)] hover:bg-[var(--pr-accent-violet)]/30'
                    }`}
                  >
                    {rm.nameIt}
                    {priorityTag ? ` ${priorityTag}` : ''}
                    {pr.targetImmune ? ' ⚠️ Buio immune' : ''}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() =>
                  resolveActivePendingReaction({
                    status: 'resolved',
                    choice: 'take_hit',
                    summary: perm.isMasterOverride
                      ? 'Procede senza reazione'
                      : 'Incassa il colpo',
                  })
                }
                className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
              >
                {perm.isMasterOverride
                  ? 'Procedi senza reazione (Incassa)'
                  : 'Incassa'}
              </button>
            </div>
          );

          return (
            <section
              aria-label="Finestra di Reazione Automatica"
              role="status"
              className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs shadow-sm ${
                perm.isPrimaryResponder
                  ? 'border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-accent-crimson)]/12 text-[var(--pr-text)]'
                  : 'border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/10 text-[var(--pr-text)]'
              }`}
            >
              {perm.isPrimaryResponder ? (
                <>
                  <div className="flex items-center gap-2 font-semibold">
                    <Shield
                      className="h-4 w-4 shrink-0 text-[var(--pr-accent-crimson)]"
                      aria-hidden="true"
                    />
                    <span>
                      <strong className="text-[var(--pr-accent-crimson)]">
                        🛡️ TOCCA A TE (Master)! Reagisci per{' '}
                        {pending.defenderName}
                      </strong>{' '}
                      — <strong>{pending.attackerName}</strong> usa{' '}
                      <strong>{pending.moveName}</strong> (
                      {pending.isNeverMiss
                        ? 'colpo sicuro'
                        : `${pending.accuracySuccesses} succ.`}
                      )
                    </span>
                  </div>
                  {reactionActionControls}
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2 font-semibold">
                    <Clock
                      className="h-4 w-4 shrink-0 animate-pulse text-[var(--pr-accent-sky)]"
                      aria-hidden="true"
                    />
                    <span>
                      ⏳ In attesa della reazione di{' '}
                      <strong>{perm.waitingForLabel}</strong> per{' '}
                      <strong>{pending.defenderName}</strong> su{' '}
                      <strong>{pending.moveName}</strong> (
                      {pending.isNeverMiss
                        ? 'colpo sicuro'
                        : `${pending.accuracySuccesses} succ.`}
                      )...
                    </span>
                  </div>
                  {perm.isMasterOverride && (
                    <details className="text-xs">
                      <summary className="cursor-pointer select-none rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1.5 font-semibold text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]">
                        ⚙️ Override Master ▾
                      </summary>
                      <div className="mt-2">{reactionActionControls}</div>
                    </details>
                  )}
                </>
              )}
            </section>
          );
        })()}

      {/* Banner Cambio Pivot Pendente (Retromarcia / Invertivolt / Virata / Staffetta) */}
      {pendingPivotSwitch && (
        <section
          aria-label="Cambio Pivot pendente"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/15 px-4 py-3 text-xs text-[var(--pr-accent-sky)]"
        >
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 font-bold text-[var(--pr-accent-sky)]">
              <span>
                🔄 Cambio Pivot pendente ({pendingPivotSwitch.moveNameIt}) —{' '}
                {pendingPivotSwitch.fromNickname}
              </span>
              {pendingPivotSwitch.isBatonPass && (
                <span className="inline-flex items-center rounded-md border border-[var(--pr-accent-violet)]/60 bg-[var(--pr-accent-violet)]/25 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet)]">
                  🔄 Staffetta: trasferisce modificatori / Sostituto / Parassiseme al subentrante
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--pr-accent-sky)]/85">
              Seleziona il sostituto per mantenere Iniziativa e Azione #
              {pendingPivotSwitch.savedActionNumber}
              {pendingPivotSwitch.isBatonPass &&
              pendingPivotSwitch.batonPassPayload?.summaryNotesIt.length
                ? ` — ${pendingPivotSwitch.batonPassPayload.summaryNotesIt.join('; ')}.`
                : pendingPivotSwitch.passesStatBoosts
                  ? ' e trasferire i Modificatori di Statistica!'
                  : '.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Scegli sostituto Pivot"
              value=""
              onChange={(e) => {
                const nextId = e.target.value;
                if (!nextId) return;
                handleSwitchCombatant('attacker', nextId, {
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
              className="rounded-lg border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs font-medium text-[var(--pr-text)]"
            >
              <option value="">— Scegli sostituto —</option>
              {isLive
                ? (() => {
                    const fromGroup = groupedRoomCombatants.find((g) =>
                      g.items.some(
                        (c) => c.refId === pendingPivotSwitch.fromRefId,
                      ),
                    );
                    const fromIsNpcOrWild = fromGroup
                      ? fromGroup.key === 'wild' ||
                        fromGroup.key.startsWith('npc:')
                      : pendingPivotSwitch.fromRefId.startsWith('wild:');
                    return groupedRoomCombatants
                      .filter((g) =>
                        fromIsNpcOrWild
                          ? g.key === fromGroup?.key
                          : g.key !== 'wild' && !g.key.startsWith('npc:'),
                      )
                      .map((group) => {
                        const candidates = group.items.filter(
                          (c) =>
                            c.refId !== pendingPivotSwitch.fromRefId &&
                            c.pokemon.currentHp > 0,
                        );
                        if (candidates.length === 0) return null;
                        return (
                          <optgroup key={group.key} label={group.label}>
                            {candidates.map((c) => (
                              <option key={c.refId} value={c.refId}>
                                {c.pokemon.nickname} ({c.pokemon.currentHp} PS)
                              </option>
                            ))}
                          </optgroup>
                        );
                      });
                  })()
                : (() => {
                    const fromGroup = groupedLocalCombatants.find((g) =>
                      g.items.some(
                        (p) => p.instanceId === pendingPivotSwitch.fromRefId,
                      ),
                    );
                    const fromIsNpcOrWild = fromGroup
                      ? fromGroup.key === 'wild' ||
                        fromGroup.key.startsWith('npc:')
                      : false;
                    return groupedLocalCombatants
                      .filter((g) =>
                        fromIsNpcOrWild
                          ? g.key === fromGroup?.key
                          : g.key !== 'wild' && !g.key.startsWith('npc:'),
                      )
                      .flatMap((g) => g.items)
                      .filter(
                        (p) =>
                          p.instanceId !== pendingPivotSwitch.fromRefId &&
                          p.currentHp > 0,
                      )
                      .map((p) => (
                        <option key={p.instanceId} value={p.instanceId}>
                          {p.nickname} ({p.currentHp} PS)
                        </option>
                      ));
                  })()}
            </select>
            <button
              type="button"
              onClick={() => setPendingPivotSwitch(null)}
              className="rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/20"
            >
              Salta
            </button>
          </div>
        </section>
      )}

      {/* Banner Uscita d'Emergenza (Fuggifuggi / Passoindietro) */}
      {pendingEmergencyPivot && (
        <section
          aria-label="Uscita d'Emergenza"
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)]/15 px-4 py-3 text-xs text-[var(--pr-accent-gold)]"
        >
          <div className="space-y-0.5">
            <div className="font-bold text-[var(--pr-accent-gold)]">
              🏃 Uscita d&apos;Emergenza! {pendingEmergencyPivot.fromNickname} è
              sceso ≤ 50% PS e può ritirarsi subito (Cambio Pivot gratuito)
            </div>
            {emergencyPivotCandidates.length === 0 && (
              <p className="text-[11px] text-[var(--pr-accent-gold)]/80">
                Nessun compagno vivo disponibile per il cambio.
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {emergencyPivotCandidates.map((cand) => (
              <button
                key={`emerg-pivot-${cand.refId}`}
                type="button"
                onClick={() => handleCompleteEmergencyPivot(cand.refId)}
                className="rounded-lg border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)] px-2.5 py-1.5 text-xs font-bold text-[var(--pr-on-accent)] hover:bg-[var(--pr-accent-gold)]/90"
              >
                Manda {cand.pokemon.nickname} ({cand.pokemon.currentHp} PS)
              </button>
            ))}
            <button
              type="button"
              onClick={() => setPendingEmergencyPivot(null)}
              className="rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/20"
            >
              Ignora / Resta in campo
            </button>
          </div>
        </section>
      )}

      {/* Disobbedienza non bloccante (visibile in alto quando rilevante) */}
      {combatDisobedienceInfo?.requiresCheck && (
        <section
          aria-label="Avviso Disobbedienza"
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/10 px-4 py-2.5 text-xs text-[var(--pr-accent-gold)]"
        >
          <div>
            <span className="font-bold">⚠️ Rischio Disobbedienza:</span>{' '}
            {combatDisobedienceInfo.reasonIt} (Difficoltà{' '}
            {combatDisobedienceInfo.difficulty})
          </div>
          <button
            type="button"
            onClick={handleRollCombatDisobedience}
            className="rounded-lg bg-[var(--pr-accent-gold)]/25 px-3 py-1 text-xs font-bold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/35"
          >
            🎲 Tira Obbedienza
          </button>
        </section>
      )}

      {/* IL CAMPO — Battle HUD Videogioco (1v1 / 2v2 / Orda con badge Allenatore/PNG/Selvatico e selezione 1-clic) */}
      <section
        aria-label="Il Campo di Battaglia"
        className="space-y-3 rounded-2xl border border-[var(--pr-border)] bg-gradient-to-b from-[var(--pr-surface)] to-[var(--pr-surface-inset)] p-4 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              🏟️ Il Campo
            </span>
            <span className="rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)]">
              {battleSides.format === '1v1'
                ? '1v1'
                : battleSides.format === '2v2'
                  ? '2v2'
                  : `Orda (${battleSides.allySideIds.length} vs ${battleSides.foeSideIds.length})`}
            </span>
          </div>
          <span className="text-[11px] text-[var(--pr-text-muted)]">
            Tocca una card per metterla subito{' '}
            <strong className="text-[var(--pr-accent-gold)]">🎯 In azione</strong>
          </span>
        </div>

        {battleSides.format === '1v1' &&
        battleSides.allySideIds.length <= 1 &&
        battleSides.foeSideIds.length <= 1 ? (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {(
              [
                {
                  side: 'attacker' as const,
                  pkmn: attacker,
                  refId: attackerRefId,
                  derived: attackerDerived,
                  sp: attackerSpecies,
                },
                {
                  side: 'defender' as const,
                  pkmn: defender,
                  refId: defenderRefId,
                  derived: defenderDerived,
                  sp: defenderSpecies,
                },
              ] as const
            ).map((slot) => {
              const isActing = slot.side === 'attacker';
              const ownerBadge = resolveCombatantOwnerBadge({
                pkmn: slot.pkmn,
                refId: slot.refId,
                isLive,
                roomCombatants,
                npcRoster: activeNpcRoster,
                activeNpcTrainerId: activeArena.activeNpcTrainerId,
                localTrainerName: trainer.name.trim() || 'Allenatore',
              });
              const displayName = formatCombatantDisplayName(
                slot.pkmn,
                ownerBadge.kind === 'npc',
              );
              const maxHp = Math.max(
                1,
                slot.derived?.maxHp ?? slot.pkmn?.currentHp ?? 1,
              );
              const hp = slot.pkmn?.currentHp ?? 0;
              const hpPct = Math.max(
                0,
                Math.min(100, Math.round((hp / maxHp) * 100)),
              );
              const isKo = Boolean(slot.pkmn && hp <= 0);
              const isTurnActive = Boolean(
                activeTurnTracker.active &&
                  activeTurnEntry &&
                  slot.refId &&
                  activeTurnEntry.refId === slot.refId &&
                  !isKo,
              );
              const canFocus = Boolean(!isActing && slot.refId);
              const slotTransform =
                slot.side === 'attacker'
                  ? activeBattlefield.attackerTransform
                  : activeBattlefield.defenderTransform;
              const hudTypes: PokemonType[] =
                slotTransform?.kind === 'terastallize' && slotTransform.teraType
                  ? [slotTransform.teraType]
                  : slot.pkmn?.transformedState?.copiedTypes?.length
                    ? slot.pkmn.transformedState.copiedTypes
                    : (slot.sp?.types ?? []);

              return (
                <div
                  key={`hud-1v1-${slot.side}`}
                  className={`flex flex-col justify-between gap-2.5 rounded-2xl border p-3.5 transition-all ${
                    isActing
                      ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/10 ring-2 ring-[var(--pr-accent-gold)]/40'
                      : `border-[var(--pr-border)] bg-[var(--pr-surface)] ${canFocus ? 'hover:border-[var(--pr-accent-teal)]/70 hover:bg-[var(--pr-surface-hover)]' : ''}`
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <div
                      onClick={() => {
                        if (canFocus && slot.refId) {
                          handleSelectSlotAsAttacker(slot.refId);
                        }
                      }}
                      role={canFocus ? 'button' : undefined}
                      tabIndex={canFocus ? 0 : undefined}
                      onKeyDown={(e) => {
                        if (
                          canFocus &&
                          slot.refId &&
                          (e.key === 'Enter' || e.key === ' ')
                        ) {
                          e.preventDefault();
                          handleSelectSlotAsAttacker(slot.refId);
                        }
                      }}
                      className={`flex flex-1 flex-wrap items-center justify-between gap-1.5 ${
                        canFocus ? 'cursor-pointer' : ''
                      }`}
                    >
                      <span
                        className={`rounded-md px-2 py-0.5 text-[11px] font-bold tracking-wide ${
                          ownerBadge.kind === 'npc'
                            ? 'border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/20 text-[var(--pr-accent-violet)]'
                            : ownerBadge.kind === 'wild'
                              ? 'border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)]'
                              : 'border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/20 text-[var(--pr-accent-sky)]'
                        }`}
                      >
                        {ownerBadge.kind === 'npc'
                          ? `🎭 ${ownerBadge.label}`
                          : ownerBadge.kind === 'wild'
                            ? '🌿 Selvatico'
                            : `👤 ${ownerBadge.label}`}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {isTurnActive && (
                          <span className="rounded-full border border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-accent-emerald)]/20 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald)]">
                            ▶ DI TURNO
                          </span>
                        )}
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            isActing
                              ? 'bg-[var(--pr-accent-gold)] text-[var(--pr-on-accent)]'
                              : 'border border-[var(--pr-accent-teal)]/50 bg-[var(--pr-accent-teal)]/15 text-[var(--pr-accent-teal)]'
                          }`}
                        >
                          {isActing ? '🎯 In azione' : '⊕ Bersaglio'}
                        </span>
                      </div>
                    </div>
                    {canFocus && slot.refId && (
                      <button
                        type="button"
                        onClick={() => {
                          if (slot.refId) {
                            handleSelectSlotAsAttacker(slot.refId);
                          }
                        }}
                        className="shrink-0 rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/90 hover:text-[var(--pr-on-accent)]"
                      >
                        Usa ora
                      </button>
                    )}
                  </div>

                  {slot.pkmn && slot.sp ? (
                    <>
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <PokemonSprite
                            species={
                              slot.pkmn.transformedState
                                ? (data.speciesMap[
                                    slot.pkmn.transformedState.copiedSpeciesId
                                  ] ?? slot.sp)
                                : slot.sp
                            }
                            typeChart={data.typeChart}
                            size="md"
                          />
                          <div className="min-w-0">
                            <div className="font-display truncate text-base font-bold text-[var(--pr-text)]">
                              {displayName}
                              {isKo && (
                                <span className="ml-1.5 rounded bg-[var(--pr-accent-crimson)]/25 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson)]">
                                  KO
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1">
                              {hudTypes.map((t) => (
                                <TypeBadge
                                  key={`${slot.side}-hud-t-${t}`}
                                  type={t}
                                  typeChart={data.typeChart}
                                  size="sm"
                                />
                              ))}
                              <RankBadge rank={slot.pkmn.rank} />
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <div className="font-mono-num inline-flex items-center justify-end gap-1 text-xs font-bold text-[var(--pr-text)]">
                            <HpHeartIcon size={13} className="text-[var(--pr-accent-crimson)]" />
                            <span>
                              {hp}/{maxHp} PS
                            </span>
                          </div>
                          <div className="font-mono-num flex items-center justify-end gap-1 text-[11px] font-semibold text-[var(--pr-accent-violet)]">
                            <WillShieldIcon size={12} className="text-[var(--pr-accent-violet)]" />
                            <span>
                              {slot.pkmn.currentWill}/{slot.derived?.maxWill ?? 0}{' '}
                              PV
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="pr-hp-track">
                          <div
                            className="pr-hp-fill"
                            style={{
                              width: `${hpPct}%`,
                              backgroundColor:
                                hpPct <= 25
                                  ? 'var(--pr-hp-low)'
                                  : hpPct <= 50
                                    ? 'var(--pr-hp-mid)'
                                    : 'var(--pr-hp-high)',
                            }}
                          />
                        </div>
                        {(slot.pkmn.statuses.length > 0 ||
                          slot.pkmn.flinched ||
                          (slot.pkmn.substituteHp ?? 0) > 0) && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {slot.pkmn.statuses.map((st) => (
                              <span
                                key={`${slot.side}-st-${st.id}`}
                                className="inline-flex items-center gap-1 rounded bg-[var(--pr-accent-violet)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-violet)]"
                              >
                                <StatusIcon status={st.id} size={11} />
                                <span>{STATUS_LABELS_IT[st.id]}</span>
                              </span>
                            ))}
                            {slot.pkmn.flinched && (
                              <span className="inline-flex items-center gap-1 rounded bg-[var(--pr-accent-crimson)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson)]">
                                <StatusIcon status="flinch" size={11} />
                                <span>Tentennamento</span>
                              </span>
                            )}
                            {(slot.pkmn.substituteHp ?? 0) > 0 && (
                              <span className="rounded bg-[var(--pr-accent-sky)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky)]">
                                🧸 Sostituto ({slot.pkmn.substituteHp} PS)
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <p className="py-3 text-xs text-[var(--pr-text-muted)]">
                      Nessun Pokémon schierato. Vai su{' '}
                      <strong>🔄 Cambio &amp; Schieramento</strong>.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {(
              [
                {
                  side: 'ally' as BattleSide,
                  title: 'Lato Alleati',
                  ids: battleSides.allySideIds,
                  borderClass: 'border-[var(--pr-accent-sky)]/30',
                  headerClass: 'text-[var(--pr-accent-sky)]',
                },
                {
                  side: 'foe' as BattleSide,
                  title: 'Lato Avversari / Orda',
                  ids: battleSides.foeSideIds,
                  borderClass: 'border-[var(--pr-accent-crimson)]/30',
                  headerClass: 'text-[var(--pr-accent-crimson)]',
                },
              ] as const
            ).map((column) => (
              <div
                key={`hud-multi-${column.side}`}
                className={`space-y-2 rounded-xl border ${column.borderClass} bg-[var(--pr-surface-inset)]/80 p-2.5`}
              >
                <div
                  className={`flex items-center justify-between text-[11px] font-bold uppercase tracking-wider ${column.headerClass}`}
                >
                  <span>{column.title}</span>
                  <span>{column.ids.length} in campo</span>
                </div>
                {column.ids.length === 0 ? (
                  <p className="text-[11px] text-[var(--pr-text-muted)]">
                    Nessun combattente schierato su questo lato.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {column.ids.map((slotRefId) => {
                      const mon = combatantsById[slotRefId];
                      if (!mon) return null;
                      const sp = data.speciesMap[mon.speciesId];
                      const derived = sp
                        ? calculateDerivedStats(mon, sp, activeDefenseMode)
                        : null;
                      const maxHp = Math.max(1, derived?.maxHp ?? mon.currentHp);
                      const hpPct = Math.max(
                        0,
                        Math.min(100, Math.round((mon.currentHp / maxHp) * 100)),
                      );
                      const isCurrentAttacker = slotRefId === attackerRefId;
                      const isCurrentTarget =
                        resolvedMoveTargets?.targetRefIds.includes(slotRefId) ??
                        false;
                      const slotOwnerBadge = resolveCombatantOwnerBadge({
                        pkmn: mon,
                        refId: slotRefId,
                        isLive,
                        roomCombatants,
                        npcRoster: activeNpcRoster,
                        activeNpcTrainerId: activeArena.activeNpcTrainerId,
                        localTrainerName: trainer.name.trim() || 'Allenatore',
                      });
                      const slotDisplayName = formatCombatantDisplayName(
                        mon,
                        slotOwnerBadge.kind === 'npc',
                      );
                      const slotRedirs = activeRedirections.filter(
                        (r) => r.refId === slotRefId,
                      );
                      const redirectAbility = getTypeRedirectAbility(mon);
                      const telepathy = hasTelepathyAbility(mon);
                      const isKo = mon.currentHp <= 0;
                      const isTurnActive = Boolean(
                        activeTurnTracker.active &&
                          activeTurnEntry &&
                          activeTurnEntry.refId === slotRefId &&
                          !isKo,
                      );

                      return (
                        <div
                          key={`hud-slot-${column.side}-${slotRefId}`}
                          className={`flex flex-col justify-between gap-2 rounded-xl border p-2.5 transition-all ${
                            isCurrentAttacker
                              ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/10 ring-2 ring-[var(--pr-accent-gold)]/40'
                              : isCurrentTarget
                                ? 'border-[var(--pr-accent-teal)] bg-[var(--pr-accent-teal)]/10 ring-2 ring-[var(--pr-accent-teal)]/35'
                                : 'border-[var(--pr-border)] bg-[var(--pr-surface)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex min-w-0 flex-wrap items-center gap-1">
                              <span
                                className={`truncate rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                  slotOwnerBadge.kind === 'npc'
                                    ? 'bg-[var(--pr-accent-violet)]/20 text-[var(--pr-accent-violet)]'
                                    : slotOwnerBadge.kind === 'wild'
                                      ? 'bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)]'
                                      : 'bg-[var(--pr-accent-sky)]/20 text-[var(--pr-accent-sky)]'
                                }`}
                              >
                                {slotOwnerBadge.kind === 'npc'
                                  ? `🎭 ${slotOwnerBadge.label}`
                                  : slotOwnerBadge.kind === 'wild'
                                    ? '🌿 Selvatico'
                                    : `👤 ${slotOwnerBadge.label}`}
                              </span>
                              {isTurnActive && (
                                <span className="shrink-0 rounded-full border border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-accent-emerald)]/20 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald)]">
                                  ▶ DI TURNO
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              title="Rimuovi dallo schieramento"
                              aria-label={`Rimuovi ${slotDisplayName} dallo schieramento`}
                              onClick={() =>
                                handleRemoveSlotFromSide(column.side, slotRefId)
                              }
                              className="rounded p-0.5 text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          <div className="flex items-center gap-2">
                            {sp && (
                              <PokemonSprite
                                species={
                                  mon.transformedState
                                    ? (data.speciesMap[
                                        mon.transformedState.copiedSpeciesId
                                      ] ?? sp)
                                    : sp
                                }
                                size="sm"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="font-display truncate text-xs font-bold text-[var(--pr-text)]">
                                {slotDisplayName}
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--pr-text-muted)]">
                                <span className="font-mono-num inline-flex items-center gap-0.5">
                                  <HpHeartIcon size={10} className="text-[var(--pr-accent-crimson)]" />
                                  {mon.currentHp}/{maxHp} PS
                                </span>
                                <span className="font-mono-num inline-flex items-center gap-0.5 text-[var(--pr-accent-violet)]">
                                  <WillShieldIcon size={10} className="text-[var(--pr-accent-violet)]" />
                                  {mon.currentWill} PV
                                </span>
                                {mon.statuses.slice(0, 2).map((st) => (
                                  <span
                                    key={st.id}
                                    title={STATUS_LABELS_IT[st.id]}
                                    className="inline-flex items-center gap-0.5 rounded bg-[var(--pr-accent-violet)]/20 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet)]"
                                  >
                                    <StatusIcon status={st.id} size={10} />
                                    {STATUS_LABELS_IT[st.id]}
                                  </span>
                                ))}
                                {mon.statuses.length > 2 && (
                                  <span
                                    title={mon.statuses
                                      .map((s) => STATUS_LABELS_IT[s.id])
                                      .join(', ')}
                                    className="inline-flex items-center rounded bg-[var(--pr-accent-violet)]/25 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet)]"
                                  >
                                    +{mon.statuses.length - 2}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="pr-hp-track">
                            <div
                              className="pr-hp-fill"
                              style={{
                                width: `${hpPct}%`,
                                backgroundColor:
                                  hpPct <= 25
                                    ? 'var(--pr-hp-low)'
                                    : hpPct <= 50
                                      ? 'var(--pr-hp-mid)'
                                      : 'var(--pr-hp-high)',
                              }}
                            />
                          </div>

                          {(isKo ||
                            slotRedirs.length > 0 ||
                            telepathy ||
                            redirectAbility) && (
                            <div className="flex flex-wrap gap-1">
                              {isKo && (
                                <span className="rounded bg-[var(--pr-accent-crimson)]/25 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson)]">
                                  💀 KO
                                </span>
                              )}
                              {slotRedirs.map((r) => (
                                <span
                                  key={`hud-r-${r.refId}-${r.kind}`}
                                  className="rounded bg-[var(--pr-accent-gold)]/25 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]"
                                >
                                  {r.kind === 'follow_me'
                                    ? '📣 Sonoqui'
                                    : r.kind === 'rage_powder'
                                      ? '🍄 Polverabbia'
                                      : '🛡️ Fai da Scudo'}
                                </span>
                              ))}
                              {telepathy && (
                                <span className="rounded bg-[var(--pr-accent-violet)]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-violet)]">
                                  🧠 Telepatia
                                </span>
                              )}
                              {redirectAbility === 'lightning-rod' && (
                                <span className="rounded bg-[var(--pr-accent-gold)]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                                  ⚡ Parafulmine
                                </span>
                              )}
                              {redirectAbility === 'storm-drain' && (
                                <span className="rounded bg-[var(--pr-accent-sky)]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-sky)]">
                                  💧 Acquascolo
                                </span>
                              )}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleSelectSlotAsAttacker(slotRefId)
                              }
                              className={`flex-1 rounded-md border px-2 py-1 text-[10px] font-bold transition-colors ${
                                isCurrentAttacker
                                  ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)] text-[var(--pr-on-accent)]'
                                  : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                              }`}
                            >
                              {isCurrentAttacker
                                ? '🎯 In azione'
                                : '🎯 Metti in azione'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleManualTarget(slotRefId)
                              }
                              className={`flex-1 rounded-md border px-2 py-1 text-[10px] font-bold transition-colors ${
                                isCurrentTarget
                                  ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/25 text-[var(--pr-accent-emerald)]'
                                  : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                              }`}
                            >
                              ⊕ Bersaglio
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* BOX DIALOGO / ULTIMO EVENTO + Cassetto Cronologia & Dadi */}
      <section
        aria-label="Ultimo evento e cronologia lotta"
        className="pr-card px-4 py-3 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            {activeArena.combatLog.length > 0 ? (
              <p className="truncate text-[var(--pr-text)]">
                <span className="font-mono-num mr-2 rounded bg-[var(--pr-surface-inset)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                  R{activeArena.combatLog[0].round}{' '}
                  {activeArena.combatLog[0].timestamp}
                </span>
                <span>{activeArena.combatLog[0].text}</span>
              </p>
            ) : (
              <p className="text-[var(--pr-text-muted)]">
                Pronto alla lotta: seleziona una mossa in{' '}
                <strong className="text-[var(--pr-text)]">⚔️ Lotta</strong> oppure
                tocca un Pokémon sul campo per farlo agire.
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowCombatLogDrawer((v) => !v)}
              aria-expanded={showCombatLogDrawer}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                showCombatLogDrawer
                  ? 'border-[var(--pr-accent-sky)]/60 bg-[var(--pr-accent-sky)]/20 text-[var(--pr-accent-sky)]'
                  : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
              }`}
            >
              <D6SuccessIcon size={14} />
              <span>
                Cronologia &amp; Dadi ({activeArena.combatLog.length})
              </span>
            </button>
          </div>
        </div>

        {showCombatLogDrawer && (
          <div className="mt-3 space-y-2 border-t border-[var(--pr-border)] pt-3">
            <div className="flex items-center justify-between">
              <span className="font-display text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Registro di Lotta completo
              </span>
              <button
                type="button"
                onClick={() => {
                  if (isLive) void clearRoomLog();
                  else clearCombatLog();
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-[11px] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
              >
                <Trash2 className="h-3 w-3" aria-hidden="true" />
                <span>Pulisci</span>
              </button>
            </div>
            {activeArena.combatLog.length === 0 ? (
              <p className="text-xs text-[var(--pr-text-muted)]">
                Nessuna azione registrata in questo incontro.
              </p>
            ) : (
              <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1 text-xs">
                {activeArena.combatLog.map((entry) => (
                  <li
                    key={entry.id}
                    className="pr-panel-inset flex items-start gap-2 px-3 py-1.5"
                  >
                    <span className="font-mono-num shrink-0 text-[11px] text-[var(--pr-text-muted)]">
                      [R{entry.round}] {entry.timestamp}
                    </span>
                    <span className="text-[var(--pr-text)]">{entry.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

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

      {/* TAB 2 — Cambio Rapido Squadre PNG, Giocatori & Selvatici */}
      {masterArenaTab === 'switch' && (
        <section
          aria-label="Cambio rapido squadre"
          className="pr-card space-y-4 p-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display flex items-center gap-1.5 text-sm font-bold text-[var(--pr-text)]">
                <PokeballIcon size={15} className="text-[var(--pr-accent-crimson)]" />
                <span>Cambio Rapido &amp; Squadre Schierabili</span>
              </h2>
              <p className="text-[11px] text-[var(--pr-text-muted)]">
                Seleziona con 1 clic qualsiasi Pokémon di PNG, Giocatori o
                Selvatici come Pokémon in azione o come bersaglio.
              </p>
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
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/25"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Scambia In azione ↔ Bersaglio</span>
            </button>
          </div>

          {activeNpcRoster.length > 0 && (
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-accent-violet)]">
                🎭 Squadre Allenatori PNG (Subentro 1-clic)
              </div>
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {activeNpcRoster.map((npc) => (
                  <div
                    key={`switch-npc-${npc.id}`}
                    className="space-y-2 rounded-xl border border-[var(--pr-accent-violet)]/35 bg-[var(--pr-surface-inset)] p-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-display font-bold text-[var(--pr-accent-violet)]">
                        {npc.name}
                      </span>
                      <span className="font-mono-num text-[10px] text-[var(--pr-text-muted)]">
                        {
                          npc.team.filter((p) => {
                            const npRefId = isLive
                              ? makeCombatantRef('wild', p.instanceId)
                              : p.instanceId;
                            return (combatantsById[npRefId] ?? p).currentHp > 0;
                          }).length
                        }
                        /{npc.team.length} vivi
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {npc.team.map((np) => {
                        const npRefId = isLive
                          ? makeCombatantRef('wild', np.instanceId)
                          : np.instanceId;
                        const liveMon = combatantsById[npRefId] ?? np;
                        const isKo = liveMon.currentHp <= 0;
                        const isInAction = attackerRefId === npRefId;
                        const isTarget = defenderRefId === npRefId;
                        return (
                          <div
                            key={`switch-npc-mon-${np.instanceId}`}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5"
                          >
                            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                              <span className="font-semibold text-[var(--pr-text)]">
                                {formatCombatantDisplayName(liveMon, true)}
                              </span>
                              <span className="font-mono-num inline-flex items-center gap-0.5 text-[10px] text-[var(--pr-text-muted)]">
                                <HpHeartIcon size={10} className="text-[var(--pr-accent-crimson)]" />
                                {liveMon.currentHp} PS ·{' '}
                                {RANK_CONFIGS[liveMon.rank].nameIt}
                              </span>
                              {liveMon.statuses.slice(0, 2).map((st) => (
                                <span
                                  key={st.id}
                                  title={STATUS_LABELS_IT[st.id]}
                                  className="inline-flex items-center gap-0.5 rounded bg-[var(--pr-accent-violet)]/20 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet)]"
                                >
                                  <StatusIcon status={st.id} size={10} />
                                  {STATUS_LABELS_IT[st.id]}
                                </span>
                              ))}
                              {liveMon.statuses.length > 2 && (
                                <span
                                  title={liveMon.statuses
                                    .map((s) => STATUS_LABELS_IT[s.id])
                                    .join(', ')}
                                  className="inline-flex items-center rounded bg-[var(--pr-accent-violet)]/25 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet)]"
                                >
                                  +{liveMon.statuses.length - 2}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isInAction || isTarget}
                                title={
                                  isTarget
                                    ? 'Già selezionato come Bersaglio'
                                    : undefined
                                }
                                onClick={() => {
                                  void handleDeployNpcReplacement(
                                    npc,
                                    liveMon,
                                    'attacker',
                                  );
                                }}
                                className="rounded bg-[var(--pr-accent-gold)]/20 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/90 hover:text-[var(--pr-on-accent)] disabled:opacity-45"
                              >
                                {isInAction ? 'In azione' : '🎯 In azione'}
                              </button>
                              <button
                                type="button"
                                disabled={isTarget || isInAction}
                                title={
                                  isInAction
                                    ? 'Già selezionato In azione'
                                    : undefined
                                }
                                onClick={() => {
                                  void handleDeployNpcReplacement(
                                    npc,
                                    liveMon,
                                    'defender',
                                  );
                                }}
                                className="rounded bg-[var(--pr-accent-sky)]/20 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/90 hover:text-white disabled:opacity-45"
                              >
                                {isTarget
                                  ? 'Bersaglio'
                                  : isKo
                                    ? 'Schiera (KO)'
                                    : '⊕ Bersaglio'}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {(isLive
              ? groupedRoomCombatants.filter((g) => !g.key.startsWith('npc:'))
              : groupedLocalCombatants.filter((g) => !g.key.startsWith('npc:'))
            ).map((group) => (
              <div
                key={`switch-grp-${group.key}`}
                className="pr-panel-inset space-y-1.5 p-3"
              >
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  {group.key === 'wild' ? '🌿 Selvatici' : `👤 ${group.label}`}
                </div>
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const mon = 'pokemon' in item ? item.pokemon : item;
                    const refId = 'refId' in item ? item.refId : item.instanceId;
                    const isInAction = attackerRefId === refId;
                    const isTarget = defenderRefId === refId;
                    return (
                      <div
                        key={`switch-item-${refId}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5"
                      >
                        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-[var(--pr-text)]">
                            {formatCombatantDisplayName(mon)}
                          </span>
                          <span className="font-mono-num inline-flex items-center gap-0.5 text-[10px] text-[var(--pr-text-muted)]">
                            <HpHeartIcon size={10} className="text-[var(--pr-accent-crimson)]" />
                            {mon.currentHp} PS
                          </span>
                          {mon.statuses.slice(0, 2).map((st) => (
                            <span
                              key={st.id}
                              title={STATUS_LABELS_IT[st.id]}
                              className="inline-flex items-center gap-0.5 rounded bg-[var(--pr-accent-violet)]/20 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet)]"
                            >
                              <StatusIcon status={st.id} size={10} />
                              {STATUS_LABELS_IT[st.id]}
                            </span>
                          ))}
                          {mon.statuses.length > 2 && (
                            <span
                              title={mon.statuses
                                .map((s) => STATUS_LABELS_IT[s.id])
                                .join(', ')}
                              className="inline-flex items-center rounded bg-[var(--pr-accent-violet)]/25 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet)]"
                            >
                              +{mon.statuses.length - 2}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isInAction || isTarget}
                            title={
                              isTarget
                                ? 'Già selezionato come Bersaglio'
                                : undefined
                            }
                            onClick={() =>
                              handleSwitchCombatant('attacker', refId)
                            }
                            className="rounded bg-[var(--pr-accent-gold)]/20 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/90 hover:text-[var(--pr-on-accent)] disabled:opacity-45"
                          >
                            {isInAction ? 'In azione' : '🎯 In azione'}
                          </button>
                          <button
                            type="button"
                            disabled={isTarget || isInAction}
                            title={
                              isInAction
                                ? 'Già selezionato In azione'
                                : undefined
                            }
                            onClick={() =>
                              handleSwitchCombatant('defender', refId)
                            }
                            className="rounded bg-[var(--pr-accent-sky)]/20 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/90 hover:text-white disabled:opacity-45"
                          >
                            {isTarget ? 'Bersaglio' : '⊕ Bersaglio'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 3 — Reazioni Rapide, Spesa PV, Borsa in Lotta & Fine Round */}
      {masterArenaTab === 'actions' && (
        <section
          id="arena-bag-section"
          aria-label="Azioni rapide, PV, Borsa e Fine Round"
          className="pr-card space-y-3 p-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display flex items-center gap-1.5 text-sm font-bold text-[var(--pr-text)]">
                <WillShieldIcon size={15} className="text-[var(--pr-accent-sky)]" />
                <span>Azioni, Reazioni, PV &amp; Borsa in Lotta</span>
              </h2>
              <p className="text-[11px] text-[var(--pr-text-muted)]">
                Reazioni difensive, spesa Punti Volontà, oggetti curativi dalla
                borsa e chiusura del round.
              </p>
            </div>
            <button
              type="button"
              onClick={handleEndRound}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-gold)] px-3.5 py-1.5 text-xs font-bold text-[var(--pr-on-accent)] hover:bg-[var(--pr-accent-gold)]/90"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chiudi Round / Fine Round (R{activeArena.round})</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {/* Reazioni rapide & PV */}
            <div className="pr-panel-inset space-y-2 p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Reazioni Rapide &amp; Resisti al Dolore (PV)
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={
                    !effectiveAccuracyResult?.hit ||
                    Boolean(effectiveReactionResult) ||
                    Boolean(selectedMove?.neverMiss) ||
                    resolveHitBusy
                  }
                  onClick={() => handleReaction('evasion')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-sky)] px-3 py-1.5 text-xs font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
                >
                  <D6SuccessIcon size={13} />
                  <span>Schiva</span>
                </button>
                <button
                  type="button"
                  disabled={
                    !effectiveAccuracyResult?.hit ||
                    Boolean(effectiveReactionResult) ||
                    selectedMove?.category === 'Support' ||
                    !defender?.knownMoveIds.some(
                      (id) => data.movesMap[id]?.category !== 'Support',
                    ) ||
                    resolveHitBusy
                  }
                  onClick={() => handleReaction('clash')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-sky)]/50 bg-[var(--pr-surface)] px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
                >
                  <D6SuccessIcon size={13} />
                  <span>Contrasta</span>
                </button>
                {attacker && attackerRefId && (() => {
                  const canIgnoreMorePain = Boolean(
                    attackerDerived &&
                      attackerDerived.pain.penalty > attackerIgnoredPain &&
                      attackerIgnoredPain < 3,
                  );
                  return (
                    <button
                      type="button"
                      disabled={attacker.currentWill <= 0}
                      onClick={() => {
                        mutateCombatantPokemon(attackerRefId, (p) => ({
                          ...p,
                          currentWill: Math.max(0, p.currentWill - 1),
                        }));
                        if (canIgnoreMorePain && attackerDerived) {
                          const nextIgnored = Math.min(3, attackerIgnoredPain + 1);
                          patchLiveBattle({
                            sceneIgnoredPain: {
                              ...effectiveSceneIgnoredPain,
                              [attacker.instanceId]: nextIgnored,
                            },
                          });
                          logCombatEvent(
                            'info',
                            `✨ ${formatCombatantDisplayName(attacker)} spende 1 PV per ignorare 1 Penalità da Dolore (${nextIgnored}/${attackerDerived.pain.penalty}).`,
                          );
                        } else {
                          logCombatEvent(
                            'info',
                            `✨ ${formatCombatantDisplayName(attacker)} spende 1 PV (Successo automatico / effetto mossa).`,
                          );
                        }
                      }}
                      className="rounded-lg border border-[var(--pr-accent-violet)]/50 bg-[var(--pr-accent-violet)]/15 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-violet)] hover:bg-[var(--pr-accent-violet)]/25 disabled:opacity-40"
                    >
                      {canIgnoreMorePain
                        ? `✨ Ignora Dolore −1 PV (${formatCombatantDisplayName(attacker)}: ${attacker.currentWill} PV)`
                        : `✨ Spendi 1 PV (${formatCombatantDisplayName(attacker)}: ${attacker.currentWill} PV)`}
                    </button>
                  );
                })()}
              </div>
            </div>

            {/* Borsa in lotta */}
            <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                🎒 Borsa in Lotta (su{' '}
                {attacker ? formatCombatantDisplayName(attacker) : '—'})
              </div>
              {(() => {
                const normTrainer = normalizeTrainer(trainer);
                const usable = data.items.filter(
                  (it) =>
                    it.inBattleUsable &&
                    (it.category === 'healing' ||
                      it.category === 'status' ||
                      it.category === 'berry') &&
                    getInventoryCount(normTrainer, it.id) > 0,
                );
                if (!attacker || !attackerSpecies || !attackerRefId) {
                  return (
                    <p className="text-[11px] text-[var(--pr-text-muted)]">
                      Seleziona un Pokémon in azione per usare oggetti dalla
                      borsa.
                    </p>
                  );
                }
                if (usable.length === 0) {
                  return (
                    <p className="text-[11px] text-[var(--pr-text-muted)]">
                      Nessun oggetto curativo o bacca disponibile nella borsa
                      dell&apos;Allenatore.
                    </p>
                  );
                }
                return (
                  <div className="flex flex-wrap gap-1.5">
                    {usable.map((item) => (
                      <button
                        key={`tab3-bag-${item.id}`}
                        type="button"
                        onClick={() => {
                          const res = applyItemToPokemon(
                            normTrainer,
                            attacker,
                            attackerSpecies,
                            item,
                            activeDefenseMode,
                            { inBattle: true, consumeFromBag: true },
                          );
                          if (res.ok) {
                            updateTrainer({
                              inventory: res.updatedTrainer.inventory,
                            });
                            mutateCombatantPokemon(
                              attackerRefId,
                              res.updatedPokemon,
                            );
                          }
                          logCombatEvent('info', res.messageIt);
                        }}
                        className="rounded-lg border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-accent-emerald)]/15 px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-emerald)] hover:bg-[var(--pr-accent-emerald)]/25"
                      >
                        {item.nameIt} (×{getInventoryCount(normTrainer, item.id)}
                        )
                      </button>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        </section>
      )}

      {/* TAB 4 — Override Rapidi Master & Controlli Meteo/Reset */}
      {masterArenaTab === 'controls' && (
        <section
          aria-label="Override rapidi Master e Reset"
          className="pr-card space-y-3 p-4 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-display inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              <RankIcon rank="master" size={16} className="text-[var(--pr-accent-gold)]" />
              Override Rapidi Master
            </span>
            <button
              type="button"
              onClick={handleResetEncounterUnified}
              className="rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/15 px-3 py-1 text-xs font-bold text-[var(--pr-accent-crimson)] hover:bg-[var(--pr-accent-crimson)]/25"
            >
              Reset Arena
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                {
                  key: 'allowFreeTransformations',
                  label: 'Trasformazioni libere',
                  activeClass:
                    'border-[var(--pr-accent-violet)]/60 bg-[var(--pr-accent-violet)]/20 text-[var(--pr-accent-violet)]',
                },
                {
                  key: 'dynamaxSpotActive',
                  label: 'Punto Dynamax attivo',
                  activeClass:
                    'border-[var(--pr-accent-crimson)]/60 bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson)]',
                },
                {
                  key: 'hideMoveEffectiveness',
                  label: 'Nascondi efficacia mosse',
                  activeClass:
                    'border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)]',
                },
                {
                  key: 'freePokeballs',
                  label: 'Poké Ball illimitate',
                  activeClass:
                    'border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-accent-emerald)]/20 text-[var(--pr-accent-emerald)]',
                },
              ] as Array<{
                key: keyof MasterBattleOptions;
                label: string;
                activeClass: string;
              }>
            ).map((opt) => {
              const active = Boolean(masterBattleOptions[opt.key]);
              return (
                <button
                  key={opt.key}
                  type="button"
                  role="switch"
                  aria-checked={active}
                  onClick={() =>
                    patchMasterOptionsUnified({ [opt.key]: !active })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                    active
                      ? opt.activeClass
                      : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      active ? 'bg-current' : 'bg-[var(--pr-border-strong)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Blocco 4: Campo, Barriere, Trappole, Multi-Colpo, 2 Turni, Reazioni & Fuga */}
      {(masterArenaTab === 'controls' ||
        masterArenaTab === 'actions' ||
        (masterArenaTab === 'fight' &&
          selectedMove &&
          (detectMoveMultiHit(selectedMove) > 1 ||
            Boolean(detectMoveTwoTurn(selectedMove))))) && (
      <details open className="rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] px-4 py-3 text-xs">
        <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 font-bold text-[var(--pr-text)]">
          <span>
            Combattimento Avanzato — Campo, Barriere, Trappole, Reazioni &amp; Fuga
          </span>
          <span className="text-[11px] font-normal text-[var(--pr-text-muted)]">
            {TERRAIN_LABELS_IT[activeBattlefield.terrain]}
            {activeBattlefield.terrain !== 'none' && terrainRoundsLeft > 0
              ? ` (${terrainRoundsLeft}R)`
              : ''}
            {(activeBattlefield.attackerTailwindRounds ?? 0) > 0
              ? ` • 🍃 Ventoincoda Att. (${activeBattlefield.attackerTailwindRounds} Rnd)`
              : ''}
            {(activeBattlefield.defenderTailwindRounds ?? 0) > 0
              ? ` • 🍃 Ventoincoda Dif. (${activeBattlefield.defenderTailwindRounds} Rnd)`
              : ''}
            {activeBattlefield.attackerScreens.length +
              activeBattlefield.defenderScreens.length >
            0
              ? ` • Barriere: ${
                  activeBattlefield.attackerScreens.length +
                  activeBattlefield.defenderScreens.length
                }`
              : ''}
            {activeBattlefield.defenderHazards.length > 0
              ? ` • Trappole: ${activeBattlefield.defenderHazards.length}`
              : ''}
          </span>
        </summary>

        <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[var(--pr-border)] pt-3 md:grid-cols-2">
          {masterArenaTab === 'controls' && (
          <>
          {/* Terrain & Screens */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
            <label
              htmlFor="arena-terrain"
              className="block text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]"
            >
              Campo Attivo (Terrain)
              {activeBattlefield.terrain !== 'none' && terrainRoundsLeft > 0
                ? ` • ${terrainRoundsLeft}R`
                : ''}
            </label>
            <select
              id="arena-terrain"
              value={activeBattlefield.terrain}
              onChange={(e) => {
                const t = e.target.value as TerrainId;
                setTerrainRoundsLeft(t === 'none' ? 0 : 5);
                patchBattlefield({ terrain: t });
              }}
              className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
            >
              {(['none', 'grassy', 'electric', 'psychic', 'misty'] as TerrainId[]).map(
                (t) => (
                  <option key={t} value={t}>
                    {TERRAIN_LABELS_IT[t]}
                  </option>
                ),
              )}
            </select>

            <div className="pt-1">
              <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Ventoincoda (+2 Destrezza)
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(
                  [
                    {
                      side: 'attacker' as const,
                      label: 'Att.',
                      rounds: activeBattlefield.attackerTailwindRounds ?? 0,
                      key: 'attackerTailwindRounds' as const,
                    },
                    {
                      side: 'defender' as const,
                      label: 'Dif.',
                      rounds: activeBattlefield.defenderTailwindRounds ?? 0,
                      key: 'defenderTailwindRounds' as const,
                    },
                  ]
                ).map((tw) => (
                  <div
                    key={tw.key}
                    className="flex items-center justify-between gap-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        patchBattlefield({
                          [tw.key]: tw.rounds > 0 ? 0 : 4,
                        })
                      }
                      className={`text-left text-[11px] font-semibold ${
                        tw.rounds > 0 ? 'text-[var(--pr-accent-teal)]' : 'text-[var(--pr-text-muted)]'
                      }`}
                    >
                      🍃 {tw.label} {tw.rounds > 0 ? `(${tw.rounds}R)` : 'Off'}
                    </button>
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        aria-label={`Riduci Ventoincoda ${tw.label}`}
                        onClick={() =>
                          patchBattlefield({
                            [tw.key]: Math.max(0, tw.rounds - 1),
                          })
                        }
                        className="rounded bg-[var(--pr-surface-alt)] px-1 text-[10px] font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        −
                      </button>
                      <button
                        type="button"
                        aria-label={`Aumenta Ventoincoda ${tw.label}`}
                        onClick={() =>
                          patchBattlefield({
                            [tw.key]: tw.rounds + 1,
                          })
                        }
                        className="rounded bg-[var(--pr-surface-alt)] px-1 text-[10px] font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        +
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-1">
              <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Barriere sul Difensore
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['reflect', 'light-screen', 'aurora-veil'] as ScreenId[]).map(
                  (sc) => {
                    const active = activeBattlefield.defenderScreens.includes(sc);
                    const roundsLeft = screenRoundsLeft.defender[sc];
                    return (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => {
                          const next = active
                            ? activeBattlefield.defenderScreens.filter((x) => x !== sc)
                            : [...activeBattlefield.defenderScreens, sc];
                          if (active) {
                            setScreenRoundsLeft((prev) => {
                              const nextDef = { ...prev.defender };
                              delete nextDef[sc];
                              return { ...prev, defender: nextDef };
                            });
                          }
                          patchBattlefield({ defenderScreens: next });
                        }}
                        className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                          active
                            ? 'border border-[var(--pr-accent-sky)] bg-[var(--pr-accent-sky)]/20 text-[var(--pr-accent-sky)]'
                            : 'border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                        }`}
                      >
                        {SCREEN_LABELS_IT[sc]}
                        {active && roundsLeft ? ` (${roundsLeft}R)` : ''}
                      </button>
                    );
                  },
                )}
              </div>
            </div>

            <div className="pt-1">
              <div className="mb-1 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Barriere sull&apos;Attaccante
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(['reflect', 'light-screen', 'aurora-veil'] as ScreenId[]).map(
                  (sc) => {
                    const active = activeBattlefield.attackerScreens.includes(sc);
                    const roundsLeft = screenRoundsLeft.attacker[sc];
                    return (
                      <button
                        key={sc}
                        type="button"
                        onClick={() => {
                          const next = active
                            ? activeBattlefield.attackerScreens.filter((x) => x !== sc)
                            : [...activeBattlefield.attackerScreens, sc];
                          if (active) {
                            setScreenRoundsLeft((prev) => {
                              const nextAtk = { ...prev.attacker };
                              delete nextAtk[sc];
                              return { ...prev, attacker: nextAtk };
                            });
                          }
                          patchBattlefield({ attackerScreens: next });
                        }}
                        className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                          active
                            ? 'border border-[var(--pr-accent-emerald)]/60 bg-[var(--pr-accent-emerald)]/20 text-[var(--pr-accent-emerald)]'
                            : 'border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                        }`}
                      >
                        {SCREEN_LABELS_IT[sc]}
                        {active && roundsLeft ? ` (${roundsLeft}R)` : ''}
                      </button>
                    );
                  },
                )}
              </div>
            </div>
          </div>

          {/* Entry Hazards */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              Trappole d&apos;Ingresso (Lato Difensore)
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                ['stealth-rock', 'spikes', 'toxic-spikes', 'sticky-web'] as EntryHazardId[]
              ).map((hz) => {
                const active = activeBattlefield.defenderHazards.includes(hz);
                return (
                  <button
                    key={hz}
                    type="button"
                    onClick={() => {
                      const next = active
                        ? activeBattlefield.defenderHazards.filter((x) => x !== hz)
                        : [...activeBattlefield.defenderHazards, hz];
                      patchBattlefield({ defenderHazards: next });
                    }}
                    className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                      active
                        ? 'border border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)]'
                        : 'border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]'
                    }`}
                  >
                    {HAZARD_LABELS_IT[hz]}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              disabled={
                !defender ||
                !defenderRefId ||
                !defenderSpecies ||
                activeBattlefield.defenderHazards.length === 0
              }
              onClick={() => {
                if (!defender || !defenderRefId || !defenderSpecies) return;
                const res = resolveEntryHazardsOnSwitch(
                  defender,
                  defenderSpecies,
                  activeBattlefield.defenderHazards,
                  data.typeChart,
                  activeDefenseMode,
                );
                const defBerry = applyHeldBerryCheck(
                  res.updatedPokemon,
                  defenderSpecies,
                );
                mutateCombatantPokemon(defenderRefId, defBerry.pokemon);
                if (res.dexModifierDelta < 0) {
                  if (isLive) {
                    void applyRoomMoveStatChange('defender', 'dexterity', -1);
                  } else {
                    applyArenaMoveStatChange('defender', 'dexterity', -1);
                  }
                }
                const hzEvents = [
                  ...res.events,
                  ...(defBerry.logText ? [defBerry.logText] : []),
                ];
                if (hzEvents.length > 0) {
                  logCombatEvent('status', hzEvents.join(' • '));
                }
              }}
              className="w-full rounded-lg border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-accent-gold)]/15 px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/25 disabled:opacity-40"
            >
              Applica Trappole all&apos;Ingresso del Difensore
            </button>
          </div>
          </>
          )}

          {/* Multi-Hit, 2-Turn, Reaction Moves & Flee */}
          {(masterArenaTab === 'fight' || masterArenaTab === 'actions') && (
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 md:col-span-2">
            <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              Azioni Speciali (Multi-Colpo / 2 Turni / Reazioni / Fuga)
            </div>

            {selectedMove && detectMoveMultiHit(selectedMove) > 1 && attacker && attackerSpecies && defender && defenderSpecies && defenderRefId && (
              <button
                type="button"
                disabled={resolveHitBusy}
                onClick={() => {
                  if (effectiveReactionResult?.succeeded) {
                    logCombatEvent(
                      'reaction',
                      `Multi-Colpo ${selectedMove.nameIt} annullato dalla reazione riuscita di ${defender.nickname}!`,
                    );
                    return;
                  }
                  const attackerEffectiveAbility = getEffectiveAbilityId(attacker);
                  if (defender.outOfRange) {
                    const oorCheck = checkOutOfRangeIntangibility(
                      defender,
                      selectedMove,
                      { attackerAbilityId: attackerEffectiveAbility },
                    );
                    if (!oorCheck.canHit && !overrideOutOfRange) {
                      logCombatEvent(
                        'attack',
                        `🕳️ ${defender.nickname} è Fuori Tiro (${defender.outOfRange.moveNameIt}): Multi-Colpo ${selectedMove.nameIt} manca il bersaglio!`,
                      );
                      incrementCombatantActions(attackerRefId, 'attacker', 1);
                      return;
                    }
                  }
                  const defenderShieldMove = defender.knownMoveIds
                    .map((id) => data.movesMap[id])
                    .find((m): m is MoveData => Boolean(m?.isShield));
                  const defenderShieldReduction = effectiveShieldActive
                    ? (defenderShieldMove?.shieldReduction ?? 3)
                    : 0;
                  const bypassSubstitute = doesMoveBypassSubstitute(
                    selectedMove,
                    attacker,
                    attackerEffectiveAbility,
                  );
                  const maxHits = detectMoveMultiHit(selectedMove);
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
                      shieldReduction: defenderShieldReduction,
                      weather: activeWeather,
                      terrain: activeBattlefield.terrain,
                      defenderScreens: activeBattlefield.defenderScreens,
                      attackerTransform: activeBattlefield.attackerTransform,
                      defenderTransform: activeBattlefield.defenderTransform,
                      defenderCover: activeBattlefield.defenderCover,
                      envChallenge: activeBattlefield.envChallenge,
                      itemsMap: data.itemsMap,
                    },
                    maxHits,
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
                      { itemsMap: data.itemsMap, bypassSubstitute },
                    );
                    if (applied.survivalNoteIt) {
                      extraNotes.push(applied.survivalNoteIt);
                    }
                    let nextDef = applied.updatedPokemon;
                    if (hitChecklist.applyContactAndBerries) {
                      const berry = applyHeldBerryCheck(nextDef, defenderSpecies);
                      if (berry.logText) extraNotes.push(berry.logText);
                      nextDef = berry.pokemon;
                    }
                    mutateCombatantPokemon(defenderRefId, nextDef);
                  }
                  logCombatEvent(
                    'attack',
                    `Multi-Colpo ${selectedMove.nameIt} (×${res.hitsAttempted}): ${res.hitsLanded} colpi a segno, ${res.totalDamage} danni totali. ${res.perHitLogs.join(' | ')}${
                      extraNotes.length > 0 ? ` • ${extraNotes.join(' • ')}` : ''
                    }`,
                  );
                }}
                className="w-full rounded-lg bg-[var(--pr-accent-crimson)] px-2.5 py-1.5 text-xs font-bold text-white hover:bg-[var(--pr-accent-crimson-hover)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                Risolvi Multi-Colpo ({selectedMove.nameIt} ×
                {detectMoveMultiHit(selectedMove)})
              </button>
            )}

            {/* Defender Reaction Moves & Flee (Tab 3: Azioni) */}
            {masterArenaTab === 'actions' && (
            <>
            {defender &&
              (() => {
                const attackerEffectiveTypes: PokemonType[] =
                  activeBattlefield.attackerTransform?.kind === 'terastallize' &&
                  activeBattlefield.attackerTransform.teraType
                    ? [activeBattlefield.attackerTransform.teraType]
                    : attacker?.transformedState?.copiedTypes?.length
                      ? attacker.transformedState.copiedTypes
                      : (attackerSpecies?.types ?? []);
                const reactEntries = defender.knownMoveIds
                  .map((id) => data.movesMap[id])
                  .filter((m): m is MoveData => Boolean(m))
                  .map((m) => ({
                    move: m,
                    pr: canUseMoveAsPriorityReaction(
                      { ...defender, maxHp: defenderDerived?.maxHp },
                      m,
                      attackerEffectiveTypes,
                    ),
                  }))
                  .filter(
                    ({ move: m, pr }) =>
                      Boolean(m.reaction || m.lateReaction || pr.canReact || pr.targetImmune),
                  );
                if (reactEntries.length === 0) return null;
                return (
                  <div className="flex flex-wrap gap-1">
                    {reactEntries.map(({ move: rm, pr }) => {
                      const hasNativeReaction = Boolean(rm.reaction || rm.lateReaction);
                      const priorityTag =
                        !hasNativeReaction && pr.abilityId === 'burla'
                          ? '[Burla]'
                          : !hasNativeReaction && pr.abilityId === 'aliraffica'
                            ? '[Aliraffica]'
                            : null;
                      return (
                        <button
                          key={rm.id}
                          type="button"
                          title={pr.reasonIt}
                          onClick={() => handleUseDefenderReactionMove(rm)}
                          className={`rounded border px-2 py-1 text-[11px] font-semibold ${
                            pr.targetImmune
                              ? 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/25'
                              : 'border-[var(--pr-accent-sky)]/40 bg-[var(--pr-accent-sky)]/15 text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/25'
                          }`}
                        >
                          Reaz: {rm.nameIt}
                          {priorityTag ? ` ${priorityTag}` : ''}
                          {pr.targetImmune ? ' ⚠️ Buio immune' : ''}
                        </button>
                      );
                    })}
                  </div>
                );
              })()}

            <div className="space-y-1.5">
              {attacker && (attacker.trappedRounds ?? 0) > 0 && (
                <div className="rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/15 px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-gold)]">
                  <div className="font-bold">
                    🕸️ {attacker.nickname} è Intrappolato (
                    {attacker.trappedRounds}R)
                  </div>
                  <label className="mt-1 flex items-center gap-1.5 text-[11px]">
                    <input
                      type="checkbox"
                      checked={escapeMasterOverride}
                      onChange={(e) =>
                        setEscapeMasterOverride(e.target.checked)
                      }
                      className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-gold)]"
                    />
                    <span>Override Master (consenti fuga)</span>
                  </label>
                </div>
              )}

              {attacker &&
                (hasAbility(attacker.abilityId, 'run-away', 'fugafacile') ||
                  getHeldItemBattleMetadata(attacker.heldItem)
                    .smokeBallGuaranteedEscape) && (
                  <div className="rounded-lg border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-accent-emerald)]/10 px-2.5 py-1 text-[11px] text-[var(--pr-accent-emerald)]">
                    ✨ Fuga automatica attiva (
                    {hasAbility(attacker.abilityId, 'run-away', 'fugafacile')
                      ? 'Fugafacile'
                      : 'Palla Fumo'}
                    )
                  </div>
                )}

              <button
                type="button"
                disabled={!attacker || !defender}
                onClick={() => handleAttemptWildEscape()}
                className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
              >
                🏃 Tenta Fuga (Des + Atletica/Furtività)
              </button>

              {lastWildEscapeResult && (
                <div
                  role="status"
                  className={`space-y-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] ${
                    lastWildEscapeResult.escaped
                      ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/15 text-[var(--pr-accent-emerald)]'
                      : 'border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-accent-crimson)]/10 text-[var(--pr-accent-crimson)]'
                  }`}
                >
                  <div>{lastWildEscapeResult.summaryText}</div>
                  {lastWildEscapeResult.escaped && (
                    <button
                      type="button"
                      onClick={() =>
                        void handleCompleteBattleWithRewards({
                          grantRewards: false,
                          cleanArena: true,
                          logMessage:
                            '🏃 Fuga riuscita: Arena pulita e Turn Tracker chiuso.',
                        })
                      }
                      className="w-full rounded-lg bg-[var(--pr-accent-emerald)] px-2.5 py-1 text-xs font-bold text-[var(--pr-on-accent)] hover:bg-[var(--pr-accent-emerald)]/90"
                    >
                      🧹 Pulisci Arena dopo Fuga
                    </button>
                  )}
                </div>
              )}
            </div>
            </>
            )}
          </div>
          )}
        </div>
      </details>
      )}

      {/* Blocco 1 (alpha-1.0.S): Trasformazioni in Lotta & Morfosintonia */}
      {masterArenaTab === 'fight' && attacker && attackerSpecies && attackerRefId && (
        <details className="rounded-2xl border border-[var(--pr-accent-violet)]/30 bg-[var(--pr-surface)] px-4 py-3 text-xs">
          <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 font-bold text-[var(--pr-accent-violet)]">
            <span>
              Trasformazioni &amp; Morfosintonia — Mega, Dynamax/Gigamax, Tera,
              Mossa Z
            </span>
            <span className="text-[11px] font-normal text-[var(--pr-text-muted)]">
              {TRANSFORMATION_LABELS_IT[
                activeBattlefield.attackerTransform?.kind ?? 'none'
              ]}
              {activeBattlefield.attackerTransform?.roundsRemaining
                ? ` (${activeBattlefield.attackerTransform.roundsRemaining}R)`
                : ''}
              {activeBattlefield.attackerTransform?.teraType
                ? ` [${activeBattlefield.attackerTransform.teraType}]`
                : ''}
            </span>
          </summary>

          <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[var(--pr-border)] pt-3 md:grid-cols-3">
            {/* Mega & Dynamax */}
            <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                <span>Megaevoluzione &amp; Dynamax</span>
                <span className="font-mono-num text-[var(--pr-accent-violet)]">
                  Pietrachiave: {normalizeTrainer(trainer).megaCharges ?? 10}/10
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {activeBattlefield.attackerTransform?.kind === 'mega' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const allowFree = Boolean(
                          masterBattleOptions.allowFreeTransformations,
                        );
                        if (allowFree) {
                          patchBattlefield({
                            attackerTransform: {
                              ...(activeBattlefield.attackerTransform ?? { kind: 'mega' }),
                              kind: 'mega',
                            },
                          });
                          logCombatEvent(
                            'info',
                            'Megaevoluzione mantenuta gratuitamente (Trasformazioni libere attive).',
                          );
                          return;
                        }
                        const res = maintainMegaEvolution(
                          normalizeTrainer(trainer),
                          activeBattlefield.attackerTransform,
                        );
                        updateTrainer({
                          megaCharges: res.updatedTrainer.megaCharges,
                        });
                        patchBattlefield({ attackerTransform: res.transform });
                        logCombatEvent('info', res.messageIt);
                      }}
                      className="rounded-lg bg-[var(--pr-accent-violet)]/25 px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-violet)] hover:bg-[var(--pr-accent-violet)]/35"
                    >
                      {masterBattleOptions.allowFreeTransformations
                        ? 'Mantieni Mega (Libero)'
                        : 'Mantieni Mega (−1)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const prevTr = activeBattlefield.attackerTransform;
                        if (
                          attacker &&
                          attackerRefId &&
                          attackerDerived &&
                          (prevTr?.kind === 'dynamax' || prevTr?.kind === 'gigamax')
                        ) {
                          const clamped = Math.min(attacker.currentHp, attackerDerived.maxHp);
                          if (clamped !== attacker.currentHp) {
                            mutateCombatantPokemon(attackerRefId, (p) => ({
                              ...p,
                              currentHp: clamped,
                            }));
                          }
                        }
                        patchBattlefield({
                          attackerTransform: createEmptyTransformation(),
                        });
                      }}
                      className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1 text-[11px] text-[var(--pr-text-muted)]"
                    >
                      Termina
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      const allowFree = Boolean(
                        masterBattleOptions.allowFreeTransformations,
                      );
                      const prevTr = activeBattlefield.attackerTransform;
                      const res = activateMegaEvolution(
                        normalizeTrainer(trainer),
                        prevTr,
                        { allowFree },
                      );
                      if (res.ok) {
                        if (
                          attacker &&
                          attackerRefId &&
                          attackerDerived &&
                          (prevTr?.kind === 'dynamax' || prevTr?.kind === 'gigamax')
                        ) {
                          const clamped = Math.min(attacker.currentHp, attackerDerived.maxHp);
                          if (clamped !== attacker.currentHp) {
                            mutateCombatantPokemon(attackerRefId, (p) => ({
                              ...p,
                              currentHp: clamped,
                            }));
                          }
                        }
                        if (!allowFree) {
                          updateTrainer({
                            megaCharges: res.updatedTrainer.megaCharges,
                          });
                        }
                        patchBattlefield({ attackerTransform: res.transform });
                      }
                      logCombatEvent('info', res.messageIt);
                    }}
                    className="rounded-lg border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/15 px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-violet)] hover:bg-[var(--pr-accent-violet)]/25"
                  >
                    {masterBattleOptions.allowFreeTransformations
                      ? 'Megaevolvi (Libero)'
                      : 'Megaevolvi (−1 carica)'}
                  </button>
                )}

                <button
                  type="button"
                  disabled={
                    activeBattlefield.attackerTransform?.kind === 'dynamax' ||
                    activeBattlefield.attackerTransform?.kind === 'gigamax'
                  }
                  onClick={() => {
                    const res = activateDynamax(
                      attacker,
                      attackerSpecies,
                      activeDefenseMode,
                      false,
                      activeBattlefield.attackerTransform,
                    );
                    mutateCombatantPokemon(attackerRefId, res.updatedPokemon);
                    patchBattlefield({ attackerTransform: res.transform });
                    logCombatEvent('info', res.messageIt);
                  }}
                  className="rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/15 px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-crimson)] hover:bg-[var(--pr-accent-crimson)]/25 disabled:opacity-40"
                >
                  Dynamax (3R, PS×2)
                </button>
                <button
                  type="button"
                  disabled={
                    activeBattlefield.attackerTransform?.kind === 'dynamax' ||
                    activeBattlefield.attackerTransform?.kind === 'gigamax'
                  }
                  onClick={() => {
                    const res = activateDynamax(
                      attacker,
                      attackerSpecies,
                      activeDefenseMode,
                      true,
                      activeBattlefield.attackerTransform,
                    );
                    mutateCombatantPokemon(attackerRefId, res.updatedPokemon);
                    patchBattlefield({ attackerTransform: res.transform });
                    logCombatEvent('info', res.messageIt);
                  }}
                  className="rounded-lg border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-accent-crimson)]/15 px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-crimson)] hover:bg-[var(--pr-accent-crimson)]/25 disabled:opacity-40"
                >
                  Gigamax
                </button>
              </div>
            </div>

            {/* Terastallize & Z-Move */}
            <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
              <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                Teracristallizzazione &amp; Mossa Z
              </div>
              <div className="flex gap-1.5">
                <select
                  aria-label="Tipo Tera"
                  value={teraSelect}
                  onChange={(e) => setTeraSelect(e.target.value as PokemonType)}
                  className="flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                >
                  {(Object.keys(data.typeChart) as PokemonType[]).map((t) => (
                    <option key={t} value={t}>
                      {data.typeChart[t].nameIt}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const res = activateTerastallize(
                      teraSelect,
                      activeBattlefield.attackerTransform,
                    );
                    patchBattlefield({ attackerTransform: res.transform });
                    logCombatEvent('info', res.messageIt);
                  }}
                  className="rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/15 px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/25"
                >
                  Teracristallizza
                </button>
              </div>
              <label className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-accent-gold)]/35 bg-[var(--pr-accent-gold)]/10 px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-gold)]">
                <span className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    disabled={Boolean(
                      activeBattlefield.attackerTransform?.zMoveUsed,
                    )}
                    checked={useZMoveNext}
                    onChange={(e) => setUseZMoveNext(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-gold)]"
                  />
                  <span>
                    {activeBattlefield.attackerTransform?.zMoveUsed
                      ? 'Mossa Z già usata'
                      : `Potenzia con Mossa Z (+3 dadi, max ${getZMoveMaxEffects(attacker.rank)} eff.)`}
                  </span>
                </span>
              </label>
            </div>

            {/* Morfosintonia */}
            {(() => {
              const synchro = getMorphosynchroInfo(attacker);
              return (
                <div className="space-y-1.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                  <div className="flex items-center justify-between text-[11px] font-bold text-[var(--pr-accent-emerald)]">
                    <span>Morfosintonia (Lv.{synchro.level})</span>
                    <span className="font-mono-num text-[var(--pr-text-muted)]">
                      Fel {attacker.happiness} + Lea {attacker.loyalty}
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--pr-text-muted)]">{synchro.titleIt}</p>
                  {synchro.level >= 2 && attacker.statuses.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const res = rollMorphosynchroStatusCure(attacker);
                        if (res.cured) {
                          mutateCombatantPokemon(
                            attackerRefId,
                            res.updatedPokemon,
                          );
                        }
                        logCombatEvent('status', res.summaryText);
                      }}
                      className="w-full rounded-lg border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-accent-emerald)]/15 px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-emerald)] hover:bg-[var(--pr-accent-emerald)]/25"
                    >
                      5 Dadi Opp. Cura Stato (Morfosintonia)
                    </button>
                  )}
                </div>
              );
            })()}
          </div>
        </details>
      )}

      {/* Blocco 2 (alpha-1.0.S): Lotte Multiple/Orde, Riparo, Manovre Neutrali, Ambiente & Disobbedienza */}
      {masterArenaTab !== 'fight' && attacker && attackerSpecies && attackerRefId && (
        <details
          open
          id="arena-maneuvers-section"
          className="rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3.5"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-bold text-[var(--pr-text)]">
            <span className="inline-flex items-center gap-2">
              <Users className="h-4 w-4 text-[var(--pr-accent-sky)]" aria-hidden="true" />
              {masterArenaTab === 'switch'
                ? 'Bersagli Extra (2v2 / Orda)'
                : masterArenaTab === 'controls'
                  ? 'Riparo (Cover) & Sfide Ambientali'
                  : 'Manovre Neutrali (Pokémon / Allenatore)'}
            </span>
            <span className="text-[11px] font-normal text-[var(--pr-text-muted)]">
              {(activeBattlefield.extraDefenderIds?.length ?? 0) > 0
                ? `+${activeBattlefield.extraDefenderIds?.length} bersagli · `
                : ''}
              {activeBattlefield.defenderCover && activeBattlefield.defenderCover !== 'none'
                ? `${COVER_CONFIGS[activeBattlefield.defenderCover].labelIt} · `
                : ''}
              {activeBattlefield.envChallenge && activeBattlefield.envChallenge !== 'none'
                ? ENV_CHALLENGE_CONFIGS[activeBattlefield.envChallenge].labelIt
                : 'Standard'}
            </span>
          </summary>

          <div className="mt-3 space-y-3 border-t border-[var(--pr-border)] pt-3">
            <div className="grid grid-cols-1 gap-3">
              {/* Schieramenti Multipli / Orda */}
              {masterArenaTab === 'switch' && (
              <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  <span>Schieramento 2v2 / Orda</span>
                  <span className="font-mono-num text-[var(--pr-accent-sky)]">
                    Max {RANK_CONFIGS[attacker.rank].maxTargets} bersagli
                  </span>
                </div>
                <p className="text-[11px] text-[var(--pr-text-muted)]">
                  Seleziona bersagli extra sul campo per mosse ad area / Orda:
                </p>
                <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                  {(isLive
                    ? roomCombatants.map((c) => ({
                        refId: c.refId,
                        pokemon: c.pokemon,
                      }))
                    : allLocalCombatants.map((p) => ({
                        refId: p.instanceId,
                        pokemon: p,
                      }))
                  )
                    .filter(
                      (c) =>
                        c.refId !== attackerRefId && c.refId !== defenderRefId,
                    )
                    .map((c) => {
                      const extras = activeBattlefield.extraDefenderIds ?? [];
                      const active = extras.includes(c.refId);
                      return (
                        <button
                          key={c.refId}
                          type="button"
                          onClick={() => {
                            const next = active
                              ? extras.filter((id) => id !== c.refId)
                              : [...extras, c.refId].slice(
                                  0,
                                  Math.max(1, RANK_CONFIGS[attacker.rank].maxTargets - 1),
                                );
                            patchBattlefield({ extraDefenderIds: next });
                          }}
                          className={`rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${
                            active
                              ? 'border-[var(--pr-accent-sky)]/60 bg-[var(--pr-accent-sky)]/20 text-[var(--pr-accent-sky)]'
                              : 'border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                          }`}
                        >
                          {active ? '✓ ' : '+ '}
                          {c.pokemon.nickname} ({c.pokemon.currentHp} PS)
                        </button>
                      );
                    })}
                </div>
                {(activeBattlefield.extraDefenderIds?.length ?? 0) > 0 &&
                  selectedMove &&
                  selectedMove.category !== 'Support' && (
                    <button
                      type="button"
                      disabled={!effectiveAccuracyResult?.hit || resolveHitBusy}
                      title={
                        effectiveAccuracyResult?.hit
                          ? 'Usa la pipeline unificata (precisione, reazioni, Telepatia, Fuori Tiro, Sostituto) su tutti i bersagli attivi.'
                          : 'Tira prima Precisione (o Precisione + Danno) per risolvere il colpo multi-bersaglio.'
                      }
                      onClick={() => {
                        void handleResolveHitOneTap();
                      }}
                      className="w-full rounded-lg bg-[var(--pr-accent-crimson)] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[var(--pr-accent-crimson-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      Applica {selectedMove.nameIt} a Tutti i Bersagli (
                      {Math.min(
                        RANK_CONFIGS[attacker.rank]?.maxTargets ?? 1,
                        (defenderRefId ? 1 : 0) +
                          (activeBattlefield.extraDefenderIds?.length ?? 0),
                      )}
                      )
                    </button>
                  )}
              </div>
              )}

              {/* Riparo & Sfide Ambientali */}
              {masterArenaTab === 'controls' && (
              <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  Riparo (Cover) &amp; Sfida Ambientale
                </div>
                <div className="space-y-1.5">
                  <label className="block text-[11px] text-[var(--pr-text-muted)]">
                    Riparo Difensore
                    <select
                      value={activeBattlefield.defenderCover ?? 'none'}
                      onChange={(e) =>
                        patchBattlefield({
                          defenderCover: e.target.value as CoverLevel,
                        })
                      }
                      className="mt-0.5 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                    >
                      {(Object.keys(COVER_CONFIGS) as CoverLevel[]).map((cid) => (
                        <option key={cid} value={cid}>
                          {COVER_CONFIGS[cid].labelIt}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-[11px] text-[var(--pr-text-muted)]">
                    Sfida Ambientale (p. 95)
                    <select
                      value={activeBattlefield.envChallenge ?? 'none'}
                      onChange={(e) =>
                        patchBattlefield({
                          envChallenge: e.target.value as EnvChallengeId,
                        })
                      }
                      className="mt-0.5 w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                    >
                      {(Object.keys(ENV_CHALLENGE_CONFIGS) as EnvChallengeId[]).map(
                        (eid) => (
                          <option key={eid} value={eid}>
                            {ENV_CHALLENGE_CONFIGS[eid].labelIt}
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                  {activeBattlefield.envChallenge &&
                    activeBattlefield.envChallenge !== 'none' && (
                      <p className="text-[10px] text-[var(--pr-accent-emerald)]">
                        {ENV_CHALLENGE_CONFIGS[activeBattlefield.envChallenge].effectIt}
                      </p>
                    )}
                </div>
              </div>
              )}

              {/* Manovre Neutrali */}
              {masterArenaTab === 'actions' && (
              <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  Manovre Neutrali (Pokémon / Allenatore)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(NEUTRAL_MANEUVERS) as NeutralManeuverId[]).map(
                    (mid) => (
                      <button
                        key={mid}
                        type="button"
                        onClick={() => {
                          const res = rollPokemonManeuver(
                            attacker,
                            attackerSpecies,
                            mid,
                            activeDefenseMode,
                          );
                          logCombatEvent('info', res.summaryText);
                          incrementCombatantActions(attackerRefId, 'attacker', 1);
                        }}
                        title={NEUTRAL_MANEUVERS[mid].effectIt}
                        className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2 py-1 text-left text-[11px] font-semibold text-[var(--pr-text)] hover:border-[var(--pr-accent-sky)]/45 hover:text-[var(--pr-accent-sky)]"
                      >
                        {NEUTRAL_MANEUVERS[mid].nameIt.split(' (')[0]}
                      </button>
                    ),
                  )}
                </div>
                <div className="flex flex-wrap gap-1 border-t border-[var(--pr-border)] pt-1.5">
                  <span className="text-[10px] text-[var(--pr-text-subtle)]">Allenatore:</span>
                  {(['body-shield', 'stabilize', 'help'] as NeutralManeuverId[]).map(
                    (mid) => (
                      <button
                        key={`tr-${mid}`}
                        type="button"
                        onClick={() => {
                          const res = rollTrainerManeuver(trainer, mid);
                          logCombatEvent('info', res.summaryText);
                        }}
                        className="rounded bg-[var(--pr-accent-violet)]/20 px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-violet)] hover:bg-[var(--pr-accent-violet)]/30"
                      >
                        {NEUTRAL_MANEUVERS[mid].nameIt.split(' (')[0]}
                      </button>
                    ),
                  )}
                </div>
              </div>
              )}
            </div>
          </div>
        </details>
      )}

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

      {/* Barra Schieramenti 1v1 / 2v2 / Orda & Campo Multi-Slot (Blocco 2.4-C) */}
      {masterArenaTab === 'switch' && (
      <section
        aria-label="Schieramento Lotta"
        className="space-y-3 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] px-4 py-3 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
              <Users className="h-3.5 w-3.5 text-[var(--pr-accent-sky)]" aria-hidden="true" />
              Formato
            </span>
            <div className="inline-flex rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] p-0.5">
              {(
                [
                  { id: '1v1', label: '1v1' },
                  { id: '2v2', label: '2v2' },
                  { id: 'horde', label: 'Orda (2–5)' },
                ] as Array<{ id: BattleFormat; label: string }>
              ).map((fmt) => {
                const active = battleSides.format === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    onClick={() => handleChangeBattleFormat(fmt.id)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-bold transition-colors ${
                      active
                        ? 'bg-[var(--pr-accent-sky)] text-[var(--pr-on-accent)]'
                        : 'text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {fmt.label}
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] text-[var(--pr-text-muted)]">
              {battleSides.allySideIds.length} Alleati vs{' '}
              {battleSides.foeSideIds.length} Avversari
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {battleSides.allySideIds.length < 4 && (
              <div className="inline-flex items-center gap-1">
                <select
                  aria-label="Aggiungi Alleato allo schieramento"
                  value={addAllyRefId}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val) handleAddSlotToSide('ally', val);
                    else setAddAllyRefId('');
                  }}
                  disabled={allyBenchCandidates.length === 0}
                  className="rounded-lg border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-surface-inset)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-sky)] disabled:opacity-45"
                >
                  <option value="">
                    + Alleato ({battleSides.allySideIds.length}/4)
                  </option>
                  {allyBenchCandidates.map((cand) => (
                    <option key={cand.refId} value={cand.refId}>
                      {cand.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {battleSides.foeSideIds.length < 5 && (
              <div className="inline-flex items-center gap-1">
                <select
                  aria-label="Aggiungi Avversario o Orda allo schieramento"
                  value={addFoeRefId}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val) handleAddSlotToSide('foe', val);
                    else setAddFoeRefId('');
                  }}
                  disabled={foeBenchCandidates.length === 0}
                  className="rounded-lg border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-surface-inset)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-crimson)] disabled:opacity-45"
                >
                  <option value="">
                    + Avversario / Orda ({battleSides.foeSideIds.length}/5)
                  </option>
                  {foeBenchCandidates.map((cand) => (
                    <option key={cand.refId} value={cand.refId}>
                      {cand.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {(battleSides.format !== '1v1' ||
          battleSides.allySideIds.length > 1 ||
          battleSides.foeSideIds.length > 1) && (
          <div className="grid grid-cols-1 gap-3 border-t border-[var(--pr-border)] pt-3 md:grid-cols-2">
            {(
              [
                {
                  side: 'ally' as BattleSide,
                  title: 'Lato Alleati',
                  ids: battleSides.allySideIds,
                  borderClass: 'border-[var(--pr-accent-sky)]/30',
                  headerClass: 'text-[var(--pr-accent-sky)]',
                },
                {
                  side: 'foe' as BattleSide,
                  title: 'Lato Avversari / Orda',
                  ids: battleSides.foeSideIds,
                  borderClass: 'border-[var(--pr-accent-crimson)]/30',
                  headerClass: 'text-[var(--pr-accent-crimson)]',
                },
              ] as const
            ).map((column) => (
              <div
                key={column.side}
                className={`space-y-2 rounded-xl border ${column.borderClass} bg-[var(--pr-surface-inset)]/80 p-2.5`}
              >
                <div
                  className={`flex items-center justify-between text-[11px] font-bold uppercase tracking-wider ${column.headerClass}`}
                >
                  <span>{column.title}</span>
                  <span>{column.ids.length} in campo</span>
                </div>
                {column.ids.length === 0 ? (
                  <p className="text-[11px] text-[var(--pr-text-muted)]">
                    Nessun combattente schierato su questo lato.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {column.ids.map((slotRefId) => {
                      const mon = combatantsById[slotRefId];
                      if (!mon) return null;
                      const sp = data.speciesMap[mon.speciesId];
                      const derived = sp
                        ? calculateDerivedStats(mon, sp, activeDefenseMode)
                        : null;
                      const maxHp = Math.max(1, derived?.maxHp ?? mon.currentHp);
                      const hpPct = Math.max(
                        0,
                        Math.min(100, Math.round((mon.currentHp / maxHp) * 100)),
                      );
                      const isCurrentAttacker = slotRefId === attackerRefId;
                      const isCurrentTarget =
                        resolvedMoveTargets?.targetRefIds.includes(slotRefId) ??
                        false;
                      const slotRedirs = activeRedirections.filter(
                        (r) => r.refId === slotRefId,
                      );
                      const redirectAbility = getTypeRedirectAbility(mon);
                      const telepathy = hasTelepathyAbility(mon);
                      const isKo = mon.currentHp <= 0;

                      return (
                        <div
                          key={`slot-${column.side}-${slotRefId}`}
                          className={`flex flex-col justify-between gap-2 rounded-xl border p-2.5 transition-all ${
                            isCurrentAttacker
                              ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/10 ring-2 ring-[var(--pr-accent-gold)]/40'
                              : isCurrentTarget
                                ? 'border-[var(--pr-accent-teal)] bg-[var(--pr-accent-teal)]/10 ring-2 ring-[var(--pr-accent-teal)]/35'
                                : 'border-[var(--pr-border)] bg-[var(--pr-surface)]'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-1.5">
                            <div className="flex min-w-0 items-center gap-2">
                              {sp && (
                                <PokemonSprite
                                  species={
                                    mon.transformedState
                                      ? (data.speciesMap[
                                          mon.transformedState.copiedSpeciesId
                                        ] ?? sp)
                                      : sp
                                  }
                                  size="sm"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="font-display truncate font-bold text-[var(--pr-text)]">
                                  {mon.nickname}
                                </div>
                                <div className="flex flex-wrap items-center gap-1 text-[10px] text-[var(--pr-text-muted)]">
                                  <span className="font-mono-num inline-flex items-center gap-0.5">
                                    <HpHeartIcon size={10} className="text-[var(--pr-accent-crimson)]" />
                                    {mon.currentHp}/{maxHp} PS
                                  </span>
                                  {mon.statuses.slice(0, 2).map((st) => (
                                    <span
                                      key={st.id}
                                      title={STATUS_LABELS_IT[st.id]}
                                      className="inline-flex items-center gap-0.5 rounded bg-[var(--pr-accent-violet)]/20 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet)]"
                                    >
                                      <StatusIcon status={st.id} size={10} />
                                      {STATUS_LABELS_IT[st.id]}
                                    </span>
                                  ))}
                                  {mon.statuses.length > 2 && (
                                    <span
                                      title={mon.statuses
                                        .map((s) => STATUS_LABELS_IT[s.id])
                                        .join(', ')}
                                      className="inline-flex items-center rounded bg-[var(--pr-accent-violet)]/25 px-1 py-0.5 text-[9px] font-bold text-[var(--pr-accent-violet)]"
                                    >
                                      +{mon.statuses.length - 2}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              title="Rimuovi dallo schieramento"
                              aria-label={`Rimuovi ${mon.nickname} dallo schieramento`}
                              onClick={() =>
                                handleRemoveSlotFromSide(column.side, slotRefId)
                              }
                              className="rounded p-0.5 text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                            >
                              <X className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>

                          {/* Barra PS */}
                          <div className="pr-hp-track">
                            <div
                              className="pr-hp-fill"
                              style={{
                                width: `${hpPct}%`,
                                backgroundColor:
                                  hpPct <= 25
                                    ? 'var(--pr-hp-low)'
                                    : hpPct <= 50
                                      ? 'var(--pr-hp-mid)'
                                      : 'var(--pr-hp-high)',
                              }}
                            />
                          </div>

                          {/* Badge stati/abilità 2v2 */}
                          <div className="flex flex-wrap gap-1">
                            {isKo && (
                              <span className="rounded bg-[var(--pr-accent-crimson)]/25 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-crimson)]">
                                💀 KO
                              </span>
                            )}
                            {slotRedirs.map((r) => (
                              <span
                                key={`${r.refId}-${r.kind}`}
                                className="rounded bg-[var(--pr-accent-gold)]/25 px-1.5 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]"
                              >
                                {r.kind === 'follow_me'
                                  ? '📣 Sonoqui'
                                  : r.kind === 'rage_powder'
                                    ? '🍄 Polverabbia'
                                    : '🛡️ Fai da Scudo'}
                              </span>
                            ))}
                            {telepathy && (
                              <span className="rounded bg-[var(--pr-accent-violet)]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-violet)]">
                                🧠 Telepatia
                              </span>
                            )}
                            {redirectAbility === 'lightning-rod' && (
                              <span className="rounded bg-[var(--pr-accent-gold)]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                                ⚡ Parafulmine
                              </span>
                            )}
                            {redirectAbility === 'storm-drain' && (
                              <span className="rounded bg-[var(--pr-accent-sky)]/20 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-sky)]">
                                💧 Acquascolo
                              </span>
                            )}
                          </div>

                          {/* Azioni 1-tocco */}
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleSelectSlotAsAttacker(slotRefId)
                              }
                              className={`flex-1 rounded-md border px-2 py-1 text-[10px] font-bold transition-colors ${
                                isCurrentAttacker
                                  ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)] text-[var(--pr-on-accent)]'
                                  : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                              }`}
                            >
                              ⚔️ Attaccante
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleManualTarget(slotRefId)
                              }
                              className={`flex-1 rounded-md border px-2 py-1 text-[10px] font-bold transition-colors ${
                                isCurrentTarget
                                  ? 'border-[var(--pr-accent-emerald)] bg-[var(--pr-accent-emerald)]/25 text-[var(--pr-accent-emerald)]'
                                  : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                              }`}
                            >
                              🎯 Bersaglio
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
      )}

      {/* Combatant Cards (Controlli Manuali PS/PV/Stati/Modificatori — Tab 4: Controlli Master & Campo) */}
      {masterArenaTab === 'controls' && (
      <div
        id="arena-combatants-section"
        className="grid grid-cols-1 gap-4 lg:grid-cols-2"
      >
        {renderCombatantCard(
          'attacker',
          attacker,
          attackerRefId,
          attackerCombatant
            ? attackerCombatant.ownerId === 'wild'
              ? 'Selvatico'
              : attackerCombatant.isLocalOwner
                ? 'Tua Squadra'
                : `di ${attackerCombatant.ownerName}`
            : null,
          attackerDerived,
          effectiveAttackerInit,
          effectiveAttackerActionNumber,
          activeArena.attackerModifiers,
          activeArena.attackerModifierChannels,
        )}
        {renderCombatantCard(
          'defender',
          defender,
          defenderRefId,
          defenderCombatant
            ? defenderCombatant.ownerId === 'wild'
              ? 'Selvatico'
              : defenderCombatant.isLocalOwner
                ? 'Tua Squadra'
                : `di ${defenderCombatant.ownerName}`
            : null,
          defenderDerived,
          effectiveDefenderInit,
          effectiveDefenderActionNumber,
          activeArena.defenderModifiers,
          activeArena.defenderModifierChannels,
        )}
      </div>
      )}

      {/* Combat Action Engine (Tab 1: Lotta) & Capture Calculator (Tab 3: Azioni) */}
      {(masterArenaTab === 'fight' || masterArenaTab === 'actions') &&
        attacker &&
        defender &&
        attackerSpecies &&
        defenderSpecies && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {masterArenaTab === 'fight' && (
          <section
            aria-label="Motore di Attacco"
            className="pr-card space-y-4 p-5 xl:col-span-12"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[var(--pr-text)]">
                <Swords className="h-5 w-5 text-[var(--pr-accent-crimson)]" aria-hidden="true" />
                <span>Pannello Attacco</span>
              </h2>
              {moveEffectivenessPreview && !masterBattleOptions.hideMoveEffectiveness && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {selectedMove &&
                    (() => {
                      const effType = getEffectiveMoveType(
                        selectedMove,
                        activeWeather,
                      );
                      return (
                        <span className="rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-1 text-[11px] text-[var(--pr-text-muted)]">
                          Tipo: {data.typeChart[effType]?.nameIt ?? effType}
                        </span>
                      );
                    })()}
                  <span
                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold ${
                      moveEffectivenessPreview.immune
                        ? 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
                        : moveEffectivenessPreview.modifier > 0
                          ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/15 text-[var(--pr-accent-emerald)]'
                          : moveEffectivenessPreview.modifier < 0
                            ? 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)]'
                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
                    }`}
                  >
                    {moveEffectivenessPreview.labelIt}
                  </span>
                  {moveEffectivenessPreview.bulletproofReduced && (
                    <span className="rounded-md border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-accent-sky)]/10 px-2 py-1 text-[11px] text-[var(--pr-accent-sky)]">
                      🛡️ Antiproiettile (−1d)
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Two-Turn Move Ready Banner (Turn 2 Release) */}
            {(attacker.chargingMove || attacker.outOfRange) && (() => {
              const pendingTwoTurn = attacker.chargingMove ?? attacker.outOfRange!;
              const isOor = Boolean(attacker.outOfRange);
              return (
                <div
                  role="status"
                  className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                    isOor
                      ? 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/15 text-[var(--pr-accent-sky)]'
                      : 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/15 text-[var(--pr-accent-gold)]'
                  }`}
                >
                  <div className="font-semibold">
                    {isOor ? '🕳️' : '⚡'} {attacker.nickname} è pronto:{' '}
                    <span className="underline">{pendingTwoTurn.moveNameIt}</span>{' '}
                    (Turno 2/2)
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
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
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-accent)] hover:bg-[var(--pr-accent-gold)]/90"
                    >
                      <span>
                        ⚡ {attacker.nickname} è pronto: Rilascia{' '}
                        {pendingTwoTurn.moveNameIt}!
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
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
                      className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)]/80 px-2.5 py-1.5 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                    >
                      Annulla carica
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Move Selector — Griglia Visuale Mosse a 2 Colonne (stile Videogioco) */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display text-xs font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  Mosse di {formatCombatantDisplayName(attacker)}
                </span>
                <span className="font-mono-num text-[11px] text-[var(--pr-text-muted)]">
                  {attacker.knownMoveIds.length} mosse conosciute
                </span>
              </div>
              <div
                id="arena-move-select"
                role="radiogroup"
                aria-label={`Mosse di ${formatCombatantDisplayName(attacker)}`}
                className="grid grid-cols-1 gap-2 sm:grid-cols-2"
              >
                {attacker.knownMoveIds.map((mId) => {
                  const m = data.movesMap[mId];
                  if (!m) return null;
                  const isSelected = activeMoveId === m.id;
                  const cat =
                    m.category === 'Physical'
                      ? 'Fisico'
                      : m.category === 'Special'
                        ? 'Speciale'
                        : 'Supporto';
                  const effType = getEffectiveMoveType(m, activeWeather);
                  const typeColor =
                    data.typeChart[effType]?.color ?? '#64748b';
                  const eff =
                    !masterBattleOptions.hideMoveEffectiveness &&
                    m.category !== 'Support'
                      ? getMoveEffectivenessPreview(
                          m,
                          defender,
                          defenderSpecies,
                          data.typeChart,
                          {
                            defenderTransform:
                              activeBattlefield.defenderTransform,
                            attackerAbilityId: getEffectiveAbilityId(attacker),
                            weather: activeWeather,
                          },
                        )
                      : null;
                  const isMultiHit = detectMoveMultiHit(m) > 1;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => {
                        clearActivePendingReaction();
                        setHitResolved(false);
                        setWillSpentForRoll(false);
                        setOverrideOutOfRange(false);
                        setManualTargetIds(undefined);
                        setLastMultiHitSummary(null);
                        patchLiveBattle({
                          selectedMoveId: m.id,
                          accuracyResult: null,
                          reactionResult: null,
                          damageResult: null,
                          damageApplied: false,
                          effectsApplied: false,
                        });
                      }}
                      style={{
                        borderLeftColor: typeColor,
                        borderLeftWidth: '4px',
                      }}
                      className={`flex flex-col gap-1.5 rounded-xl border px-3 py-2.5 text-left transition-all ${
                        isSelected
                          ? 'border-[var(--pr-accent-gold)] bg-[var(--pr-accent-gold)]/12 ring-2 ring-[var(--pr-accent-gold)]/35'
                          : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] hover:border-[var(--pr-border-strong)] hover:bg-[var(--pr-surface-hover)]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                          {m.nameIt}
                        </span>
                        <TypeBadge
                          type={effType}
                          typeChart={data.typeChart}
                          size="sm"
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                        <span className="inline-flex items-center gap-1 text-[var(--pr-text-muted)]">
                          <MoveCategoryIcon
                            category={m.category}
                            size={13}
                            className="shrink-0 text-[var(--pr-text-muted)]"
                          />
                          <span>{cat}</span>
                          {m.power > 0 ? (
                            <span className="font-mono-num"> • Pot {m.power}</span>
                          ) : null}
                          {isMultiHit ? (
                            <span className="font-mono-num">
                              {' '}
                              • ×{detectMoveMultiHit(m)}
                            </span>
                          ) : null}
                        </span>
                        {eff && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              eff.immune
                                ? 'bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
                                : eff.modifier > 0
                                  ? 'bg-[var(--pr-accent-emerald)]/20 text-[var(--pr-accent-emerald)]'
                                  : eff.modifier < 0
                                    ? 'bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson)]'
                                    : 'bg-[var(--pr-surface-alt)]/80 text-[var(--pr-text-muted)]'
                            }`}
                          >
                            {eff.labelIt}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedMove && (
                <div className="pr-panel-inset p-3 text-xs text-[var(--pr-text-muted)]">
                  <div className="flex flex-wrap items-center gap-2">
                    <TypeBadge
                      type={getEffectiveMoveType(selectedMove, activeWeather)}
                      typeChart={data.typeChart}
                      size="sm"
                    />
                    <span className="inline-flex items-center gap-1 rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text)]">
                      <MoveCategoryIcon category={selectedMove.category} size={12} />
                      <span>
                        {selectedMove.category === 'Physical'
                          ? 'Fisico'
                          : selectedMove.category === 'Special'
                            ? 'Speciale'
                            : 'Supporto'}
                      </span>
                    </span>
                    <span>{selectedMove.effectIt}</span>
                  </div>
                </div>
              )}
            </div>

            {selectedMoveFormulaPills.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {selectedMoveFormulaPills.map((pill) => (
                  <span
                    key={`${pill.kind}-${pill.text}`}
                    className="rounded-md border border-[var(--pr-accent-violet)]/40 bg-[var(--pr-accent-violet)]/10 px-2.5 py-1 text-[11px] font-medium text-[var(--pr-accent-violet)]"
                  >
                    {pill.kind === 'formula' ? '📐 Formula Speciale: ' : '⚡ Bonus Dinamico: '}
                    {pill.text}
                  </span>
                ))}
              </div>
            )}

            {/* Live Previews */}
            {accuracyPreview && damagePreview && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2">
                  <div className="text-[11px] font-medium text-[var(--pr-text-muted)]">
                    Formula Precisione
                  </div>
                  <div className="font-mono-num mt-0.5 text-xs text-[var(--pr-text)]">
                    {accuracyPreview.formulaText}
                  </div>
                </div>
                <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2">
                  <div className="text-[11px] font-medium text-[var(--pr-text-muted)]">
                    Formula Danno Stimata
                  </div>
                  <div className="font-mono-num mt-0.5 text-xs text-[var(--pr-text)]">
                    {damagePreview.formulaText}
                  </div>
                </div>
              </div>
            )}

            {/* Micro-etichetta Sostituto nell'anteprima mossa */}
            {selectedMove &&
              attacker &&
              defender &&
              (defender.substituteHp ?? 0) > 0 && (() => {
                const bypassesSub = doesMoveBypassSubstitute(
                  selectedMove,
                  attacker,
                  getEffectiveAbilityId(attacker),
                );
                return (
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[11px] font-semibold ${
                        bypassesSub
                          ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/15 text-[var(--pr-accent-emerald)]'
                          : 'border-[var(--pr-accent-violet)]/55 bg-[var(--pr-accent-violet)]/15 text-[var(--pr-accent-violet)]'
                      }`}
                    >
                      {bypassesSub
                        ? '🔊 Bypassa Sostituto'
                        : `🪆 Colpisce Sostituto (${defender.substituteHp} PS)`}
                    </span>
                  </div>
                );
              })()}

            {/* Tactical Options */}
            <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--pr-text-muted)]">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={effectiveHoldBackHalf}
                  onChange={(e) =>
                    patchLiveBattle({ holdBackHalf: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
                />
                <span>Trattieni (½ Danni)</span>
              </label>

              {selectedMove && detectTwoTurnMove(selectedMove) && (
                <label className="inline-flex items-center gap-1.5 text-[var(--pr-accent-gold)]">
                  <input
                    type="checkbox"
                    checked={skipTwoTurnCharge}
                    onChange={(e) => setSkipTwoTurnCharge(e.target.checked)}
                    className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
                  />
                  <span>Salta carica (1 turno)</span>
                </label>
              )}

              {attackerDerived && attackerDerived.pain.penalty > attackerIgnoredPain && (
                <button
                  type="button"
                  disabled={attacker.currentWill <= 0}
                  onClick={handleSpendWillForPain}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--pr-accent-sky)]/40 bg-[var(--pr-accent-sky)]/15 px-2.5 py-1 text-xs font-semibold text-[var(--pr-accent-sky)] hover:bg-[var(--pr-accent-sky)]/25 disabled:cursor-not-allowed disabled:opacity-45"
                  title="Spendi 1 PV per ignorare 1 Penalità da Dolore per il resto della Scena (pag. 28 e 66)"
                >
                  <span>Resisti al Dolore (−1 PV)</span>
                </button>
              )}

              {attackerDerived &&
                attackerDerived.pain.penalty > 0 &&
                attackerIgnoredPain > 0 && (
                  <span className="rounded-md border border-[var(--pr-accent-emerald)]/40 bg-[var(--pr-accent-emerald)]/15 px-2 py-0.5 text-[11px] font-medium text-[var(--pr-accent-emerald)]">
                    Dolore ignorato: {attackerIgnoredPain}/
                    {attackerDerived.pain.penalty}
                  </span>
                )}

              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={effectiveShieldActive}
                  onChange={(e) =>
                    patchLiveBattle({ shieldActive: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
                />
                <span>Scudo su Difensore (−3)</span>
              </label>

              <div className="flex items-center gap-1.5">
                <label htmlFor="arena-extra-dice" className="text-[var(--pr-text-muted)]">
                  Mod d6:
                </label>
                <input
                  id="arena-extra-dice"
                  type="number"
                  min={-4}
                  max={6}
                  value={effectiveExtraDice}
                  onChange={(e) =>
                    patchLiveBattle({ extraDice: Number(e.target.value) || 0 })
                  }
                  className="font-mono-num w-14 rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-1 text-xs text-[var(--pr-text)]"
                />
              </div>
            </div>

            {/* Non-blocking Held Item Warnings (Strumenti Scelta / Corpetto Assalto) */}
            {attackerHeldWarnings.length > 0 && (
              <div
                role="status"
                className="flex items-start gap-2 rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-accent-gold)]/10 px-3 py-2 text-xs text-[var(--pr-accent-gold)]"
              >
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
                  aria-hidden="true"
                />
                <div className="space-y-0.5">
                  {attackerHeldWarnings.map((w, idx) => {
                    const dupCount = attackerHeldWarnings
                      .slice(0, idx)
                      .filter((prev) => prev === w).length;
                    return <p key={`held-warn-${w}-${dupCount}`}>{w}</p>;
                  })}
                </div>
              </div>
            )}

            {/* Out-of-Range Intangibility Banner on Defender */}
            {defender.outOfRange && selectedMove && (() => {
              const oorCheck = checkOutOfRangeIntangibility(
                defender,
                selectedMove,
                { attackerAbilityId: getEffectiveAbilityId(attacker) },
              );
              if (!oorCheck.canHit) {
                return (
                  <div
                    role="alert"
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-crimson)]/15 px-3 py-2 text-xs text-[var(--pr-accent-gold)]"
                  >
                    <span>
                      🕳️ {defender.nickname} è Fuori Tiro (
                      {defender.outOfRange.moveNameIt}): questa mossa mancherà il
                      bersaglio
                    </span>
                    <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--pr-accent-gold)]">
                      <input
                        type="checkbox"
                        checked={overrideOutOfRange}
                        onChange={(e) => setOverrideOutOfRange(e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-gold)]"
                      />
                      <span>Override Master: colpisci comunque</span>
                    </label>
                  </div>
                );
              }
              return (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-xl border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/15 px-3 py-2 text-xs font-medium text-[var(--pr-accent-emerald)]"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Eccezione valida: {selectedMove.nameIt} può colpire{' '}
                    {defender.nickname} anche Fuori Tiro (
                    {defender.outOfRange.moveNameIt})
                  </span>
                </div>
              );
            })()}

            {/* Check Disobbedienza pre-attacco (Blocco 2.2-D) */}
            {combatDisobedienceInfo?.requiresCheck && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/15 px-3 py-2 text-xs text-[var(--pr-accent-gold)]"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle
                    className="h-4 w-4 shrink-0 text-[var(--pr-accent-gold)]"
                    aria-hidden="true"
                  />
                  <span>
                    <strong>
                      ⚠️ Rischio Disobbedienza ({combatDisobedienceInfo.reasonIt})
                    </strong>{' '}
                    — Pool {combatDisobedienceInfo.dicePool}d6, Diff.{' '}
                    {combatDisobedienceInfo.difficulty}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleRollCombatDisobedience}
                  className="rounded-lg bg-[var(--pr-accent-gold)] px-3 py-1 text-xs font-bold text-[var(--pr-on-accent)] transition-colors hover:bg-[var(--pr-accent-gold)]/90"
                >
                  🎲 Tira Obbedienza
                </button>
              </div>
            )}

            {/* Fascia Bersagli Attivi (Blocco 2.4-C) */}
            {selectedMove &&
              resolvedMoveTargets &&
              (battleSides.format !== '1v1' ||
                resolvedMoveTargets.targetRefIds.length >= 2 ||
                Boolean(resolvedMoveTargets.redirection?.redirected) ||
                resolvedMoveTargets.immuneAllyIds.length > 0 ||
                resolvedMoveTargets.exceedsRankLimit) && (
                <div
                  aria-label="Bersagli attivi della mossa"
                  className="space-y-2 rounded-xl border border-[var(--pr-accent-sky)]/35 bg-[var(--pr-surface-inset)] p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pr-accent-sky)]">
                      <Target className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        Bersagli Attivi ({resolvedMoveTargets.targetRefIds.length}
                        /{resolvedMoveTargets.maxTargetsForRank} Rango{' '}
                        {RANK_CONFIGS[attacker.rank]?.nameIt ?? attacker.rank})
                      </span>
                    </span>
                    {manualTargetIds !== undefined && (
                      <button
                        type="button"
                        onClick={() => setManualTargetIds(undefined)}
                        className="text-[11px] font-semibold text-[var(--pr-accent-sky)] underline hover:text-[var(--pr-accent-sky)]"
                      >
                        Ripristina auto
                      </button>
                    )}
                  </div>

                  {/* Chip bersagli selezionati con efficacia tipo + rimozione rapida */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {resolvedMoveTargets.targetRefIds.length === 0 ? (
                      <span className="text-[11px] text-[var(--pr-text-muted)]">
                        Nessun bersaglio selezionato (mossa su di sé / campo o seleziona sotto).
                      </span>
                    ) : (
                      resolvedMoveTargets.targetRefIds.map((tId) => {
                        const tMon = combatantsById[tId];
                        if (!tMon) return null;
                        const tSp = data.speciesMap[tMon.speciesId];
                        const eff =
                          tSp &&
                          selectedMove.category !== 'Support' &&
                          !masterBattleOptions.hideMoveEffectiveness
                            ? getMoveEffectivenessPreview(
                                selectedMove,
                                tMon,
                                tSp,
                                data.typeChart,
                                {
                                  weather: activeWeather,
                                  attackerAbilityId:
                                    getEffectiveAbilityId(attacker),
                                  defenderTransform:
                                    tId === defenderRefId
                                      ? activeBattlefield.defenderTransform
                                      : undefined,
                                },
                              )
                            : null;
                        const isAlly =
                          getCombatantSide(tId, battleSides) ===
                          getCombatantSide(attackerRefId ?? '', battleSides);

                        return (
                          <span
                            key={`active-target-${tId}`}
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold ${
                              isAlly
                                ? 'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-accent-sky)]/15 text-[var(--pr-accent-sky)]'
                                : 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/15 text-[var(--pr-accent-emerald)]'
                            }`}
                          >
                            <span>{tMon.nickname}</span>
                            {eff && eff.tag !== 'neutral' && eff.tag !== 'none' && (
                              <span
                                className={`rounded px-1 py-0.5 text-[10px] font-bold ${
                                  eff.immune
                                    ? 'bg-[var(--pr-border-strong)]/60 text-[var(--pr-text)]'
                                    : eff.modifier > 0
                                      ? 'bg-[var(--pr-accent-emerald)]/30 text-[var(--pr-accent-emerald)]'
                                      : 'bg-[var(--pr-accent-gold)]/30 text-[var(--pr-accent-gold)]'
                                }`}
                              >
                                {eff.labelIt}
                              </span>
                            )}
                            <button
                              type="button"
                              aria-label={`Rimuovi ${tMon.nickname} dai bersagli`}
                              onClick={() => handleToggleManualTarget(tId)}
                              className="rounded p-0.5 hover:bg-black/30"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </span>
                        );
                      })
                    )}

                    {/* Pulsanti + rapidi per altri combattenti schierati */}
                    {battleSides.allActiveIds
                      .filter(
                        (id) =>
                          id !== attackerRefId &&
                          !resolvedMoveTargets.targetRefIds.includes(id) &&
                          Boolean(combatantsById[id]),
                      )
                      .map((id) => {
                        const m = combatantsById[id]!;
                        return (
                          <button
                            key={`add-target-${id}`}
                            type="button"
                            onClick={() => handleToggleManualTarget(id)}
                            className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-[11px] font-medium text-[var(--pr-text-muted)] hover:border-[var(--pr-accent-sky)]/60 hover:text-[var(--pr-text)]"
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                            <span>{m.nickname}</span>
                          </button>
                        );
                      })}
                  </div>

                  {/* Banner Redirezione attiva */}
                  {resolvedMoveTargets.redirection?.redirected && (
                    <div
                      role="status"
                      className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-accent-gold)]/15 px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-gold)]"
                    >
                      <span className="font-bold">
                        🔀 Bersaglio rediretto su{' '}
                        {combatantsById[
                          resolvedMoveTargets.redirection.effectiveTargetId
                        ]?.nickname ??
                          resolvedMoveTargets.redirection.effectiveTargetId}
                        :{' '}
                        {resolvedMoveTargets.redirection.noteIt ??
                          resolvedMoveTargets.redirection.sourceLabel ??
                          resolvedMoveTargets.redirection.reason}
                      </span>
                      {resolvedMoveTargets.redirection
                        .absorbsMoveForSpecialBoost && (
                        <span className="rounded-md border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/20 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald)]">
                          ✨ Assorbe la mossa: 0 danni e +1 Speciale
                        </span>
                      )}
                    </div>
                  )}

                  {/* Chip Telepatia */}
                  {resolvedMoveTargets.immuneAllyIds.length > 0 && (
                    <div className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-accent-violet)]/15 px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-violet)]">
                      <span>
                        🧠 Telepatia:{' '}
                        {resolvedMoveTargets.immuneAllyIds
                          .map((id) => combatantsById[id]?.nickname ?? id)
                          .join(', ')}{' '}
                        protetti dai danni ad area
                      </span>
                    </div>
                  )}

                  {/* Avviso morbido non bloccante maxTargets per Rango */}
                  {resolvedMoveTargets.exceedsRankLimit && (
                    <div
                      role="status"
                      className="flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/10 px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-gold)]"
                    >
                      <AlertTriangle
                        className="h-3.5 w-3.5 shrink-0 text-[var(--pr-accent-gold)]"
                        aria-hidden="true"
                      />
                      <span>
                        ⚠️ Rango{' '}
                        {RANK_CONFIGS[attacker.rank]?.nameIt ?? attacker.rank}:
                        limite consigliato{' '}
                        {resolvedMoveTargets.maxTargetsForRank} bersagli — puoi
                        comunque procedere
                      </span>
                    </div>
                  )}
                </div>
              )}

            {/* Roll Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!selectedMove}
                onClick={() => handleRollAccuracy(true)}
                className="pr-btn-primary text-sm"
              >
                <D6SuccessIcon size={16} />
                <span>Attacco Rapido (Prec. + Danni)</span>
              </button>

              <button
                type="button"
                disabled={!selectedMove}
                onClick={() => handleRollAccuracy(false)}
                className="pr-btn-secondary px-3.5 py-2 text-xs"
              >
                <D6SuccessIcon size={14} />
                <span>1. Tira Precisione</span>
              </button>

              {effectiveAccuracyResult?.hit &&
                selectedMove?.category !== 'Support' && (
                  <button
                    type="button"
                    onClick={handleRollDamageOnly}
                    className="inline-flex items-center gap-2 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/20 px-3.5 py-2 text-xs font-semibold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/30"
                  >
                    <D6SuccessIcon size={14} />
                    <span>2. Tira Danni</span>
                  </button>
                )}
            </div>

            {/* Live Results Area */}
            <div aria-live="polite" className="space-y-3">
              {effectiveAccuracyResult && (
                <div className="pr-panel-inset space-y-3 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-display text-xs font-semibold text-[var(--pr-text)]">
                      Esito Precisione
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-bold ${
                        effectiveAccuracyResult.isCriticalHit
                          ? 'bg-[var(--pr-accent-gold)]/20 text-[var(--pr-accent-gold)]'
                          : effectiveAccuracyResult.hit
                            ? 'bg-[var(--pr-accent-emerald)]/20 text-[var(--pr-accent-emerald)]'
                            : 'bg-[var(--pr-accent-crimson)]/20 text-[var(--pr-accent-crimson)]'
                      }`}
                    >
                      {effectiveAccuracyResult.isCriticalHit ? (
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : effectiveAccuracyResult.hit ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>
                        {effectiveAccuracyResult.isCriticalHit
                          ? 'COLPO CRITICO! (+2 dadi Danno)'
                          : effectiveAccuracyResult.hit
                            ? `Colpisce! (${effectiveAccuracyResult.netSuccesses} vs ${effectiveAccuracyResult.breakdown.requiredSuccesses})`
                            : effectiveAccuracyResult.isCriticalFailure
                              ? 'Fallimento Critico!'
                              : `Mancato (${effectiveAccuracyResult.netSuccesses} vs ${effectiveAccuracyResult.breakdown.requiredSuccesses})`}
                      </span>
                    </span>
                  </div>

                  <p className="font-mono-num text-xs text-[var(--pr-text-muted)]">
                    {effectiveAccuracyResult.summaryText}
                  </p>

                  <DiceTray
                    dice={effectiveAccuracyResult.diceRoll.dice}
                    label="Dadi Precisione"
                  />

                  {/* Defender Reaction Controls */}
                  {effectiveAccuracyResult.hit && (
                    <div className="space-y-2 border-t border-[var(--pr-border)] pt-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-[var(--pr-text-muted)]">
                          Reazione {defender.nickname}:
                        </span>
                        <button
                          type="button"
                          disabled={
                            Boolean(effectiveReactionResult) ||
                            Boolean(selectedMove?.neverMiss) ||
                            resolveHitBusy
                          }
                          onClick={() => handleReaction('evasion')}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-xs font-medium text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                        >
                          <D6SuccessIcon size={13} className="text-[var(--pr-accent-sky)]" />
                          <span>Tira Schivata</span>
                        </button>

                        {defender.knownMoveIds.some(
                          (id) => data.movesMap[id]?.category !== 'Support',
                        ) && (
                          <div className="flex items-center gap-1.5">
                            <select
                              aria-label="Mossa per Contrasto"
                              value={activeClashMoveId}
                              onChange={(e) => setClashMoveId(e.target.value)}
                              className="rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                            >
                              {defender.knownMoveIds
                                .filter(
                                  (id) =>
                                    data.movesMap[id]?.category !== 'Support',
                                )
                                .map((id) => (
                                  <option key={id} value={id}>
                                    {data.movesMap[id]?.nameIt ?? id}
                                  </option>
                                ))}
                            </select>
                            <button
                              type="button"
                              disabled={
                                Boolean(effectiveReactionResult) ||
                                selectedMove?.category === 'Support' ||
                                resolveHitBusy
                              }
                              onClick={() => handleReaction('clash')}
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2.5 py-1 text-xs font-medium text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              <D6SuccessIcon size={13} className="text-[var(--pr-accent-gold)]" />
                              <span>Tira Contrasto</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {effectiveReactionResult && (
                        <div className="space-y-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3">
                          <p className="font-mono-num text-xs text-[var(--pr-text)]">
                            {effectiveReactionResult.summaryText}
                          </p>
                          {effectiveReactionResult.allowed && (
                            <DiceTray
                              dice={effectiveReactionResult.diceRoll.dice}
                              label="Dadi Reazione"
                            />
                          )}
                          {effectiveReactionResult.succeeded &&
                            effectiveReactionResult.reactionType === 'clash' && (
                              <button
                                type="button"
                                disabled={clashDamageApplied}
                                onClick={handleApplyClashDamage}
                                className="rounded-md bg-[var(--pr-accent-gold)] px-3 py-1.5 text-xs font-bold text-[var(--pr-on-accent)] hover:bg-[var(--pr-accent-gold)]/90 disabled:cursor-not-allowed disabled:opacity-45"
                              >
                                {clashDamageApplied
                                  ? 'Danni Contrasto Applicati'
                                  : `Applica Danni Contrasto (Dif −${effectiveReactionResult.clashDamageToDefender} / Att −${effectiveReactionResult.clashDamageToAttacker})`}
                              </button>
                            )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* One-Tap Hit Resolution CTA (Master View) */}
                  {effectiveAccuracyResult.hit && selectedMove && (() => {
                    const isSupportOrStatus = selectedMove.category === 'Support';
                    const targetsOpponent =
                      selectedMove.target !== 'self' &&
                      selectedMove.target !== 'ally' &&
                      selectedMove.target !== 'allies' &&
                      selectedMove.target !== 'battlefield';
                    const pendingParallelCount = activePendingReactions.filter(
                      (r) => r.status === 'pending',
                    ).length;
                    const isWaitingLiveReaction =
                      targetsOpponent &&
                      (pendingParallelCount > 0 ||
                        (activeArena.pendingReaction?.status === 'pending' &&
                          (!isLive ||
                            (Boolean(activeArena.pendingReaction.defenderOwnerId) &&
                              activeArena.pendingReaction.defenderOwnerId !== 'wild'))));
                    const activeTargetCount =
                      resolvedMoveTargets?.targetRefIds.length ?? 1;
                    const isMultiBatchCta =
                      activeTargetCount >= 2 ||
                      Boolean(
                        resolvedMoveTargets?.redirection
                          ?.absorbsMoveForSpecialBoost,
                      );

                    return (
                      <div className="space-y-2.5 border-t border-[var(--pr-border)] pt-3">
                        {isWaitingLiveReaction && (
                          <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-accent-gold)]/15 px-2.5 py-1 text-[11px] font-medium text-[var(--pr-accent-gold)]">
                            <span>
                              ⏳{' '}
                              {pendingParallelCount >= 2
                                ? `In attesa di ${pendingParallelCount} reazioni in parallelo (puoi comunque procedere)...`
                                : 'In attesa della reazione del difensore...'}
                            </span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          {hitResolved ? (
                            <div className="inline-flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/20 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-emerald)]">
                                <span>✅ Colpo risolto</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => setHitResolved(false)}
                                className="text-xs font-medium text-[var(--pr-text-muted)] underline hover:text-[var(--pr-text)]"
                              >
                                Riapplica / Sblocca
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={
                                resolveHitBusy ||
                                (!isMultiBatchCta &&
                                  (effectiveReactionResult?.succeeded ?? false))
                              }
                              onClick={() => {
                                void handleResolveHitOneTap();
                              }}
                              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold text-white transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                                isSupportOrStatus
                                  ? 'bg-[var(--pr-accent-emerald)] hover:bg-[var(--pr-accent-emerald)]/90'
                                  : 'bg-[var(--pr-accent-crimson)] hover:bg-[var(--pr-accent-crimson-hover)]'
                              }`}
                            >
                              <span>
                                {!isMultiBatchCta &&
                                effectiveReactionResult?.succeeded
                                  ? 'Attacco evitato dalla Reazione'
                                  : isMultiBatchCta
                                    ? `⚡ Risolvi su ${activeTargetCount} ${
                                        activeTargetCount === 1
                                          ? 'Bersaglio'
                                          : 'Bersagli'
                                      }`
                                    : isSupportOrStatus
                                      ? '✨ Risolvi Mossa (Effetti & Campo)'
                                      : '⚡ Risolvi Colpo (Danni + Effetti)'}
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setShowHitExceptions((prev) => !prev)}
                            aria-expanded={showHitExceptions}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-2 text-xs font-medium text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
                          >
                            <span>
                              ⚙️ Eccezioni narrative {showHitExceptions ? '▴' : '▾'}
                            </span>
                          </button>
                        </div>

                        {/* Riepilogo Visivo Post-Colpo Multi-Bersaglio (Blocco 2.4-C) */}
                        {lastMultiHitSummary &&
                          (lastMultiHitSummary.rows.length > 0 ||
                            lastMultiHitSummary.redirectionNote) && (
                            <div
                              aria-label="Riepilogo esito multi-bersaglio"
                              className="space-y-2 rounded-xl border border-[var(--pr-accent-emerald)]/35 bg-[var(--pr-surface)] p-3 text-xs"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-bold text-[var(--pr-accent-emerald)]">
                                  📊 Esito {lastMultiHitSummary.moveName}
                                </span>
                                {lastMultiHitSummary.moxieGain > 0 && (
                                  <span className="rounded-md border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/20 px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold)]">
                                    🔥 Arroganza +{lastMultiHitSummary.moxieGain}{' '}
                                    Forza!
                                  </span>
                                )}
                              </div>
                              {lastMultiHitSummary.redirectionNote && (
                                <p className="text-[11px] text-[var(--pr-accent-gold)]">
                                  {lastMultiHitSummary.redirectionNote}
                                </p>
                              )}
                              {lastMultiHitSummary.rows.length > 0 && (
                                <div className="divide-y divide-[var(--pr-border)] rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)]">
                                  {lastMultiHitSummary.rows.map((row) => (
                                    <div
                                      key={`mhit-row-${row.targetRefId}`}
                                      className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5"
                                    >
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-bold text-[var(--pr-text)]">
                                          {row.targetName}
                                        </span>
                                        {row.effectivenessLabel && (
                                          <span
                                            className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${
                                              row.effectivenessClass ??
                                              'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)]'
                                            }`}
                                          >
                                            {row.effectivenessLabel}
                                          </span>
                                        )}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <span className="font-mono-num font-semibold text-[var(--pr-text)]">
                                          {row.outcomeText}
                                        </span>
                                        {row.badgeText && (
                                          <span
                                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                              row.isKo
                                                ? 'bg-[var(--pr-accent-crimson)]/25 text-[var(--pr-accent-crimson)]'
                                                : 'bg-[var(--pr-accent-sky)]/20 text-[var(--pr-accent-sky)]'
                                            }`}
                                          >
                                            {row.badgeText}
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                        {showHitExceptions && (
                          <div className="space-y-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-3 text-xs text-[var(--pr-text)]">
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={hitChecklist.applyDamageAndRecoil}
                                onChange={(e) =>
                                  setHitChecklist((prev) => ({
                                    ...prev,
                                    applyDamageAndRecoil: e.target.checked,
                                  }))
                                }
                                className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-gold)]"
                              />
                              <span>
                                Danno netto (Vigore/Focalnastro), contraccolpo &amp;
                                Assorbisfera
                              </span>
                            </label>
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={hitChecklist.applyMoveEffectsAndChance}
                                onChange={(e) =>
                                  setHitChecklist((prev) => ({
                                    ...prev,
                                    applyMoveEffectsAndChance: e.target.checked,
                                  }))
                                }
                                className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-gold)]"
                              />
                              <span>
                                Stato garantito, Dadi Opp., Tentennamento/Intrappolato/Ricarica,
                                cure &amp; stat
                              </span>
                            </label>
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={hitChecklist.applyFieldDrainAndPivot}
                                onChange={(e) =>
                                  setHitChecklist((prev) => ({
                                    ...prev,
                                    applyFieldDrainAndPivot: e.target.checked,
                                  }))
                                }
                                className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-gold)]"
                              />
                              <span>
                                Meteo, Campo, Schermi, Trappole, Drain/Conchinella &amp;
                                cambio Pivot
                              </span>
                            </label>
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={hitChecklist.spendWillPoint}
                                onChange={(e) =>
                                  setHitChecklist((prev) => ({
                                    ...prev,
                                    spendWillPoint: e.target.checked,
                                  }))
                                }
                                className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-gold)]"
                              />
                              <span>Spesa −1 PV per mosse con costo PV</span>
                            </label>
                            <label className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={hitChecklist.applyContactAndBerries}
                                onChange={(e) =>
                                  setHitChecklist((prev) => ({
                                    ...prev,
                                    applyContactAndBerries: e.target.checked,
                                  }))
                                }
                                className="h-3.5 w-3.5 rounded accent-[var(--pr-accent-gold)]"
                              />
                              <span>
                                Contatto reale (Bitorzolelmo, Cartavetro, Corpodifuoco,
                                Statico…), Arroganza &amp; Bacche
                              </span>
                            </label>
                          </div>
                        )}

                        {isSupportOrStatus && (
                          <details className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)]/70 px-3 py-2 text-xs text-[var(--pr-text-muted)]">
                            <summary className="cursor-pointer font-medium text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]">
                              Controlli singoli avanzati
                            </summary>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={effectiveEffectsApplied}
                                onClick={() => {
                                  void handleApplyMoveEffects();
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-emerald)] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[var(--pr-accent-emerald)]/90 disabled:opacity-50"
                              >
                                <CheckCircle2
                                  className="h-4 w-4"
                                  aria-hidden="true"
                                />
                                <span>
                                  {effectiveEffectsApplied
                                    ? 'Effetti Supporto Applicati'
                                    : 'Applica Effetti Mossa di Supporto'}
                                </span>
                              </button>
                            </div>
                          </details>
                        )}
                      </div>
                    );
                  })()}
                </div>
              )}

              {effectiveDamageResult && (
                <div className="space-y-3 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--pr-text)]">
                      Calcolo Danni
                    </span>
                    <span className="font-mono-num rounded-md bg-[var(--pr-accent-crimson)]/20 px-2.5 py-1 text-sm font-bold text-[var(--pr-accent-crimson)]">
                      {effectiveDamageResult.finalDamage}{' '}
                      {effectiveDamageResult.finalDamage === 1 ? 'Danno' : 'Danni'}
                    </span>
                  </div>

                  <p className="font-mono-num text-xs text-[var(--pr-text)]">
                    {effectiveDamageResult.formulaSummaryText}
                  </p>

                  {!effectiveDamageResult.breakdown.immune && (
                    <DiceTray
                      dice={effectiveDamageResult.diceRoll.dice}
                      label="Dadi Danno"
                    />
                  )}

                  {effectiveDamageResult.chanceResults.map((ch, idx) => {
                    const dupCount = effectiveDamageResult.chanceResults
                      .slice(0, idx)
                      .filter(
                        (prev) => prev.descriptionIt === ch.descriptionIt,
                      ).length;
                    return (
                      <div
                        key={`chance-${ch.descriptionIt}-${dupCount}`}
                        className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5"
                      >
                        <DiceTray
                          dice={ch.roll.dice}
                          mode="chance"
                          label={ch.descriptionIt}
                        />
                      </div>
                    );
                  })}

                  {effectiveDamageResult.staticAbilityRoll && (
                    <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                      <DiceTray
                        dice={effectiveDamageResult.staticAbilityRoll.dice}
                        mode="chance"
                        label={`Abilità Statico (${defender.nickname}): 3 Dadi Opp. per Paralisi`}
                      />
                    </div>
                  )}

                  <details className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)]/70 px-3 py-2 text-xs text-[var(--pr-text-muted)]">
                    <summary className="cursor-pointer font-medium text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]">
                      Controlli singoli avanzati
                    </summary>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={
                          effectiveDamageApplied ||
                          (effectiveReactionResult?.succeeded ?? false)
                        }
                        onClick={handleApplyDamage}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--pr-accent-crimson)] px-4 py-2 text-xs font-bold text-white hover:bg-[var(--pr-accent-crimson-hover)] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <Heart className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {effectiveReactionResult?.succeeded
                            ? 'Attacco evitato dalla Reazione'
                            : effectiveDamageApplied
                              ? 'Danno Applicato'
                              : `Applica Danno (−${effectiveDamageResult.finalDamage} PS a ${defender.nickname})`}
                        </span>
                      </button>

                      {(effectiveDamageResult.chanceResults.some(
                        (c) => c.roll.triggered,
                      ) ||
                        effectiveDamageResult.staticAbilityRoll?.triggered) && (
                        <button
                          type="button"
                          disabled={effectiveEffectsApplied}
                          onClick={() => {
                            void handleApplyMoveEffects();
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/20 px-3 py-2 text-xs font-semibold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/30 disabled:opacity-50"
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            {effectiveEffectsApplied
                              ? 'Effetti Applicati'
                              : 'Applica Stati / Effetti'}
                          </span>
                        </button>
                      )}
                    </div>
                  </details>
                </div>
              )}
            </div>
          </section>
          )}

          {/* Capture Calculator (Tab 3: Azioni, Reazioni & Cattura) */}
          {masterArenaTab === 'actions' && (
          <section
            id="arena-capture-section"
            aria-label="Sezione Tenta Cattura"
            className="pr-card space-y-4 p-5 xl:col-span-12"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display flex items-center gap-2 text-lg font-bold text-[var(--pr-text)]">
                <PokeballIcon size={20} className="text-[var(--pr-accent-crimson)]" />
                <span>Tenta Cattura</span>
              </h2>
              <RankBadge rank={defender.rank} />
            </div>

            {captureParams && (
              <div className="space-y-3">
                <div className="pr-panel-inset space-y-2 p-3.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--pr-text-muted)]">Bersaglio:</span>
                    <span className="font-semibold text-[var(--pr-text)]">
                      {defender.nickname} (
                      <span className="font-mono-num">
                        {defender.currentHp}/{defenderDerived?.maxHp} PS
                      </span>
                      )
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--pr-text-muted)]">Successi Richiesti:</span>
                    <span className="font-mono-num font-bold text-[var(--pr-accent-gold)]">
                      {captureParams.requiredSuccesses}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-[var(--pr-text-muted)]">Bonus Indebolimento:</span>
                    <span className="font-mono-num font-semibold text-[var(--pr-accent-emerald)]">
                      +{captureParams.bonusSuccesses} (PS +{captureParams.hpBonus}
                      , Stati +{captureParams.statusBonus})
                    </span>
                  </div>
                  {captureParams.faintedPenalty && (
                    <div className="flex items-center gap-1.5 rounded bg-[var(--pr-accent-crimson)]/15 px-2 py-1 text-[var(--pr-accent-crimson)]">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Bersaglio KO: tutti i bonus persi e Felicità/Lealtà 0 alla
                        cattura!
                      </span>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="capture-ball-select"
                    className="block text-xs font-medium text-[var(--pr-text-muted)]"
                  >
                    Tipo di Poké Ball
                  </label>
                  <select
                    id="capture-ball-select"
                    value={effectiveBallId}
                    onChange={(e) => {
                      setAddedCaughtMsg(null);
                      patchLiveBattle({
                        ballId: e.target.value as PokeBallId,
                        captureResult: null,
                      });
                    }}
                    className="pr-input py-2 text-sm"
                  >
                    {BALL_IDS.map((id) => {
                      const owned = getInventoryCount(
                        normalizeTrainer(trainer),
                        id,
                      );
                      return (
                        <option key={id} value={id}>
                          {POKEBALL_CONFIGS[id].nameIt} (×{owned}) —{' '}
                          {POKEBALL_CONFIGS[id].descriptionIt}
                        </option>
                      );
                    })}
                  </select>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-1.5 text-xs text-[var(--pr-text-muted)]">
                  <span>
                    Scena attiva:{' '}
                    <strong className="text-[var(--pr-text)]">
                      G{activeSceneClock.day} •{' '}
                      {TIME_OF_DAY_LABELS_IT[activeSceneClock.timeOfDay]} •{' '}
                      {SCENE_ENVIRONMENT_LABELS_IT[activeSceneClock.environment]}
                    </strong>
                  </span>
                  {hasCaptureEnvOverride && (
                    <button
                      type="button"
                      onClick={() => {
                        setInCaveOverride(null);
                        setIsNightOverride(null);
                        setInWaterOverride(null);
                      }}
                      className="rounded border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-accent-gold)]/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-gold)] hover:bg-[var(--pr-accent-gold)]/25"
                    >
                      Ripristina da Scena
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--pr-text-muted)]">
                  {masterBattleOptions.freePokeballs ? (
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-emerald)]">
                      <PokeballIcon size={12} />
                      <span>Poké Ball illimitate (Override Master)</span>
                    </span>
                  ) : (
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={consumeBallFromBag}
                        onChange={(e) => setConsumeBallFromBag(e.target.checked)}
                        className="h-4 w-4 rounded accent-[var(--pr-accent-emerald)]"
                      />
                      <span>Consuma Ball dallo Zaino</span>
                    </label>
                  )}
                  {effectiveBallId === 'dusk-ball' && (
                    <>
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={inCave}
                          onChange={(e) => setInCaveOverride(e.target.checked)}
                          className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
                        />
                        <span>Caverna (+4)</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={isNight}
                          onChange={(e) => setIsNightOverride(e.target.checked)}
                          className="h-4 w-4 rounded accent-[var(--pr-accent-gold)]"
                        />
                        <span>Notte (+5)</span>
                      </label>
                    </>
                  )}
                  {effectiveBallId === 'dive-ball' && (
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={inWater}
                        onChange={(e) => setInWaterOverride(e.target.checked)}
                        className="h-4 w-4 rounded accent-[var(--pr-accent-sky)]"
                      />
                      <span>In Acqua (+4 dadi)</span>
                    </label>
                  )}
                </div>

                <div className="flex items-center justify-between rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-2 text-xs">
                  <span className="font-mono-num text-[var(--pr-text)]">
                    {captureParams.formulaText}
                  </span>
                  <span className="font-mono-num font-bold text-[var(--pr-accent-gold)]">
                    {Math.round(captureParams.probability * 100)}%
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleRollTrainerThrow}
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3 py-2 text-xs font-medium text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    Tira Lancio ({Math.max(trainer.dexterity, trainer.strength)}
                    +{trainer.throwSkill} d6)
                  </button>

                  <button
                    type="button"
                    onClick={handleAttemptCapture}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[var(--pr-accent-gold)] px-4 py-2 text-sm font-bold text-[var(--pr-on-accent)] hover:bg-[var(--pr-accent-gold)]/90"
                  >
                    <Target className="h-4 w-4" aria-hidden="true" />
                    <span>Lancia Poké Ball</span>
                  </button>

                  {defender.isWild && (
                    <button
                      type="button"
                      disabled={recruitBusy}
                      onClick={async () => {
                        if (recruitInFlightRef.current) return;
                        recruitInFlightRef.current = true;
                        setRecruitBusy(true);
                        try {
                          const res = recruitWildByFriendship(defender);
                          if (!res.ok || !res.recruited) {
                            setAddedCaughtMsg(
                              res.errorIt ?? 'Reclutamento bloccato.',
                            );
                            return;
                          }
                          let destination: 'added_to_team' | 'sent_to_pc' =
                            'added_to_team';
                          if (isLive) {
                            const added = await addRoomCaughtPokemon(res.recruited);
                            if (!added.ok) {
                              setAddedCaughtMsg(
                                added.reason ?? 'Impossibile salvare il Pokémon reclutato.',
                              );
                              return;
                            }
                            destination = added.destination ?? 'added_to_team';
                            void removeRoomWild(defender.instanceId);
                          } else {
                            const added = addCaughtOrObtainedPokemon(res.recruited);
                            destination = added.destination;
                            removeWildPokemon(defender.instanceId);
                          }
                          setLastCapturedWildInfo({
                            pokemonId: defender.instanceId,
                            name: defender.nickname,
                            isBossOrAlpha: Boolean(
                              defender.isAlpha ||
                                defender.specialWildTag === 'boss',
                            ),
                            round: activeArena.round,
                          });
                          const msg =
                            destination === 'sent_to_pc'
                              ? `💚 Squadra piena (6/6): ${res.recruited.nickname} (Amicizia) è stato inviato al Box PC!`
                              : `💚 ${res.recruited.nickname} si unisce per Amicizia alla Squadra!`;
                          setAddedCaughtMsg(msg);
                          logCombatEvent('capture', msg);
                        } finally {
                          recruitInFlightRef.current = false;
                          setRecruitBusy(false);
                        }
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-accent-emerald)]/15 px-3 py-2 text-xs font-bold text-[var(--pr-accent-emerald)] hover:bg-[var(--pr-accent-emerald)]/25 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Heart className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Recluta per Amicizia</span>
                    </button>
                  )}
                </div>

                {addedCaughtMsg && (
                  <p className="rounded-lg border border-[var(--pr-accent-gold)]/40 bg-[var(--pr-accent-gold)]/10 px-3 py-2 text-xs font-medium text-[var(--pr-accent-gold)]">
                    {addedCaughtMsg}
                  </p>
                )}

                <div aria-live="polite" className="space-y-2">
                  {effectiveThrowRollResult && (
                    <div className="rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                      <DiceTray
                        dice={effectiveThrowRollResult.dice}
                        label={`Lancio di ${effectiveThrowRollResult.throwerName || trainer.name}`}
                      />
                    </div>
                  )}

                  {effectiveCaptureResult && (
                    <div
                      className={`space-y-3 rounded-xl border p-4 ${
                        effectiveCaptureResult.outcome === 'caught'
                          ? 'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-accent-emerald)]/10'
                          : effectiveCaptureResult.outcome === 'critical_failure'
                            ? 'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/10'
                            : 'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-accent-gold)]/10'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[var(--pr-text)]">
                          {effectiveCaptureResult.outcome === 'caught'
                            ? 'CATTURATO!'
                            : effectiveCaptureResult.outcome === 'critical_failure'
                              ? 'FALLIMENTO CRITICO!'
                              : 'QUASI CATTURATO!'}
                        </span>
                        <span className="font-mono-num text-xs font-bold text-[var(--pr-text)]">
                          {effectiveCaptureResult.totalSuccesses} /{' '}
                          {effectiveCaptureResult.parameters.requiredSuccesses}
                        </span>
                      </div>
                      <p className="text-xs text-[var(--pr-text)]">
                        {effectiveCaptureResult.summaryText}
                      </p>

                      {effectiveCaptureResult.roll.dice.length > 0 && (
                        <DiceTray
                          dice={effectiveCaptureResult.roll.dice}
                          label="Sigillo Poké Ball"
                        />
                      )}

                      {ballFetchMsg && (
                        <p className="rounded-lg border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-accent-sky)]/15 px-3 py-2 text-xs font-semibold text-[var(--pr-accent-sky)]">
                          {ballFetchMsg}
                        </p>
                      )}

                      {effectiveCaptureResult.outcome === 'caught' && (
                        <div className="space-y-2 pt-1">
                          <button
                            type="button"
                            onClick={() => void handleAddCaughtToTeam()}
                            disabled={addCaughtBusy || Boolean(addedCaughtMsg)}
                            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--pr-accent-emerald)] px-3 py-2 text-xs font-bold text-white hover:bg-[var(--pr-accent-emerald)]/90 disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <UserPlus className="h-4 w-4" aria-hidden="true" />
                            <span>Aggiungi alla Squadra</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
          )}
        </div>
      )}
    </div>
  );
}
