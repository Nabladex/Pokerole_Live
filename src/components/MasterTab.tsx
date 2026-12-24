import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  AlertCircle,
  BellRing,
  BookmarkPlus,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Coins,
  Compass,
  Crown,
  Dices,
  Download,
  Egg,
  Eye,
  EyeOff,
  Gift,
  HardDrive,
  Lock,
  Moon,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Save,
  Sparkles,
  Sun,
  Swords,
  Trash2,
  Unlock,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  HABITAT_CONFIGS,
  RANK_CONFIGS,
  RANK_ORDER,
  SCENE_ENVIRONMENT_LABELS_IT,
  STATUS_LABELS_IT,
  TIME_OF_DAY_LABELS_IT,
  advanceSceneClock,
  calculateDerivedStats,
  createPokemonFromSpecies,
  createSecretMasterRoll,
  evaluateTrainerRankPromotion,
  generateHabitatEncounter,
  generateHordeEncounter,
  generateQuickLootForRank,
  generateQuickNpcProfile,
  generateTravelComplication,
  SOFT_MAX_ACTIONS_PER_ROUND,
  createDefaultTurnTracker,
  detectMultiEntryAbilities,
  findNpcTrainerForPokemon,
  generateWildPokemon,
  getEffectiveAttributeMax,
  getNarrativeAbilityReminders,
  normalizeSceneClock,
  normalizeTrainer,
  resolveBattleSides,
  rollTurnTrackerInitiatives,
  sortTurnEntries,
  syncBattlefieldSides,
  upsertCombatantInTracker,
  type GroupRewardPayload,
  type HabitatId,
  type MultiEntryCombatantInput,
  type NarrativeAbilityReminder,
  type QuickLootResult,
  type QuickNpcCategory,
  type QuickNpcProfile,
  type SecretRollEntry,
  type TravelComplication,
  type TurnTrackerCombatantInput,
} from '../engine';
import type { GameData } from '../hooks/useGameData';
import {
  DEFAULT_ROOM_PLAYER_MONEY,
  makeCombatantRef,
  normalizeCampaignJournalState,
  normalizeMasterBattleOptions,
  parseLiveRoomSnapshotJson,
  type BattleFormationPayload,
  type LiveRoomCampaignSnapshot,
} from '../services/roomHelpers';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import {
  DEFAULT_MANUAL_NEW_DAY_OPTIONS,
  type ArenaReactionKind,
  type AttributeOrTraitKey,
  type BattleFormat,
  type BattlefieldState,
  type CampaignJournalEntry,
  type CampaignJournalState,
  type CampaignObjective,
  type ExtendedCheckState,
  type GroupRestMode,
  type ManualNewDayOptions,
  type ManualNewDayReport,
  type MasterActionRequest,
  type MasterActionRequestInput,
  type MasterItemOrRestKind,
  type MasterRequestSubject,
  type MasterRequestTargets,
  type MasterSwitchKind,
  type NpcTrainer,
  type PhysicalAttributeKey,
  type PokemonInstance,
  type PokemonSkillKey,
  type RankId,
  type SceneClock,
  type SceneEnvironmentId,
  type SkillKey,
  type TimeOfDayId,
  type TurnTrackerState,
  type WildArchetype,
} from '../types';
import { DotTrack } from './DotTrack';
import {
  HELP_OPEN_EVENT,
  MASTER_SECTION_EVENT,
  type HelpOpenEventDetail,
  type MasterSectionEventDetail,
} from './HelpReferenceDialog';
import {
  MasterPlayerInspectorDialog,
  type MasterInspectorTab,
} from './MasterPlayerInspectorDialog';
import {
  ContestRibbonIcon,
  D6SuccessIcon,
  GymBadgeIcon,
  HpHeartIcon,
  PokeballIcon,
  RankIcon,
  StatusIcon,
  WillShieldIcon,
} from './icons';
import { PokemonSprite } from './PokemonSprite';
import { RankBadge } from './RankBadge';
import { SpeciesPicker } from './SpeciesPicker';
import { TypeBadge } from './TypeBadge';

function hpFillColor(pct: number): string {
  if (pct > 50) return 'var(--pr-hp-high)';
  if (pct > 20) return 'var(--pr-hp-mid)';
  return 'var(--pr-hp-low)';
}

type MasterAccordionId = 'scene' | 'wild' | 'npc' | 'toolkit' | 'players';
type SceneSubTab = 'clock' | 'extended' | 'journal';
type WildSubTab = 'manual' | 'habitat' | 'saved';
type NpcSubTab = 'roster' | 'editor';
type ToolkitSubTab = 'requests' | 'generators' | 'backup';
type PlayersSubTab = 'roster' | 'gift' | 'rewards';

interface MasterTabProps {
  data: GameData;
}

const ARCHETYPE_OPTIONS: Array<{ id: WildArchetype; label: string }> = [
  { id: 'balanced', label: 'Bilanciato (Equilibrato)' },
  { id: 'physical', label: 'Fisico (Forza + Destrezza)' },
  { id: 'special', label: 'Speciale (Speciale + Destrezza)' },
  { id: 'fast', label: 'Veloce (Destrezza prioritaria)' },
  { id: 'tank', label: 'Difensivo (Vitalità + Percezione)' },
];

const PHYSICAL_ATTRS: Array<{ key: PhysicalAttributeKey; label: string }> = [
  { key: 'strength', label: 'Forza' },
  { key: 'dexterity', label: 'Destrezza' },
  { key: 'vitality', label: 'Vitalità' },
  { key: 'special', label: 'Speciale' },
  { key: 'insight', label: 'Percezione' },
];

const SKILL_LABELS: Record<PokemonSkillKey, string> = {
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

const ALL_SKILL_LABELS: Record<SkillKey, string> = {
  ...SKILL_LABELS,
  throw: 'Lancio',
  weapons: 'Armi',
  empathy: 'Empatia',
  crafts: 'Artigianato',
  lore: 'Sapienza',
  medicine: 'Medicina',
  science: 'Scienza',
};

const ATTRIBUTE_OR_TRAIT_OPTIONS: Array<{
  key: AttributeOrTraitKey;
  label: string;
}> = [
  { key: 'strength', label: 'Forza' },
  { key: 'dexterity', label: 'Destrezza' },
  { key: 'vitality', label: 'Vitalità' },
  { key: 'special', label: 'Speciale' },
  { key: 'insight', label: 'Percezione' },
  { key: 'tough', label: 'Grinta' },
  { key: 'cool', label: 'Classe' },
  { key: 'beauty', label: 'Bellezza' },
  { key: 'cute', label: 'Grazia' },
  { key: 'clever', label: 'Acume' },
  { key: 'will', label: 'Volontà' },
];

const POKEMON_SKILL_OPTIONS: SkillKey[] = [
  'alert',
  'athletic',
  'brawl',
  'channel',
  'clash',
  'evasion',
  'nature',
  'stealth',
  'charm',
  'etiquette',
  'intimidate',
  'perform',
];

const TRAINER_SKILL_OPTIONS: SkillKey[] = [
  'alert',
  'athletic',
  'brawl',
  'throw',
  'weapons',
  'evasion',
  'nature',
  'stealth',
  'empathy',
  'etiquette',
  'intimidate',
  'perform',
  'crafts',
  'lore',
  'medicine',
  'science',
];

const SKILL_CHECK_PRESETS: Array<{
  id: string;
  label: string;
  subject: MasterRequestSubject;
  attribute: AttributeOrTraitKey;
  skill?: SkillKey;
  defaultReason: string;
}> = [
  {
    id: 'alert',
    label: 'Allerta (Perc. + Allerta)',
    subject: 'pokemon',
    attribute: 'insight',
    skill: 'alert',
    defaultReason: 'Prova di Allerta',
  },
  {
    id: 'athletic',
    label: 'Atletica (Forza + Atletica)',
    subject: 'pokemon',
    attribute: 'strength',
    skill: 'athletic',
    defaultReason: 'Prova di Atletica',
  },
  {
    id: 'stealth',
    label: 'Furtività (Destr. + Furtività)',
    subject: 'pokemon',
    attribute: 'dexterity',
    skill: 'stealth',
    defaultReason: 'Prova di Furtività',
  },
  {
    id: 'nature',
    label: 'Natura (Perc. + Natura)',
    subject: 'pokemon',
    attribute: 'insight',
    skill: 'nature',
    defaultReason: 'Prova di Natura',
  },
  {
    id: 'will',
    label: 'Volontà',
    subject: 'pokemon',
    attribute: 'will',
    defaultReason: 'Tiro di Volontà',
  },
  {
    id: 'throw',
    label: 'Lancio (All.: Destr. + Lancio)',
    subject: 'trainer',
    attribute: 'dexterity',
    skill: 'throw',
    defaultReason: 'Prova di Lancio',
  },
  {
    id: 'medicine',
    label: 'Medicina (All.: Perc. + Medicina)',
    subject: 'trainer',
    attribute: 'insight',
    skill: 'medicine',
    defaultReason: 'Prova di Medicina',
  },
  {
    id: 'empathy',
    label: 'Empatia (All.: Perc. + Empatia)',
    subject: 'trainer',
    attribute: 'insight',
    skill: 'empathy',
    defaultReason: 'Prova di Empatia',
  },
];

const ARENA_REACTION_LABELS: Record<ArenaReactionKind, string> = {
  dodge: 'Schivata',
  clash: 'Contrasto',
  reaction: 'Reazione',
  arena_action: 'Azione in Arena',
};

const ITEM_OR_REST_LABELS: Record<MasterItemOrRestKind, string> = {
  item: 'Usa Oggetto',
  heal: 'Cura',
  rest: 'Riposo',
};

const SWITCH_POKEMON_LABELS: Record<MasterSwitchKind, string> = {
  switch: 'Cambia Pokémon',
  deploy: 'Schiera Pokémon',
};

function formatMasterRequestSummary(req: MasterActionRequest): string {
  const subj = req.subject === 'trainer' ? 'Allenatore' : 'Pokémon';
  if (req.kind === 'skill_check') {
    const attrLabel = req.attribute
      ? (ATTRIBUTE_OR_TRAIT_OPTIONS.find((a) => a.key === req.attribute)?.label ??
        req.attribute)
      : '';
    const skillLabel = req.skill ? ALL_SKILL_LABELS[req.skill] ?? req.skill : '';
    const combo = [attrLabel, skillLabel].filter(Boolean).join(' + ') || 'Prova';
    const mod =
      req.modifier && req.modifier !== 0
        ? ` (${req.modifier > 0 ? `+${req.modifier}` : req.modifier})`
        : '';
    const opp = req.opposed
      ? ` • Contrapposta${req.opposedLabel ? `: ${req.opposedLabel}` : ''}`
      : '';
    return `Tiro ${subj}: ${combo}${mod}${opp}`;
  }
  if (req.kind === 'arena_reaction') {
    return `Arena (${subj}): ${ARENA_REACTION_LABELS[req.reaction]}`;
  }
  if (req.kind === 'item_or_rest') {
    return `Oggetto/Cura (${subj}): ${ITEM_OR_REST_LABELS[req.action]}`;
  }
  return `Squadra (${subj}): ${SWITCH_POKEMON_LABELS[req.action]}`;
}

export function MasterTab({ data }: MasterTabProps) {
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
  const setArenaBattleFormation = useGameStore(
    (s) => s.setArenaBattleFormation,
  );
  const deployNpcReplacement = useGameStore((s) => s.deployNpcReplacement);
  const saveNpcTrainer = useGameStore((s) => s.saveNpcTrainer);
  const removeNpcTrainer = useGameStore((s) => s.removeNpcTrainer);
  const updateSceneClock = useGameStore((s) => s.updateSceneClock);
  const applyLocalGroupReward = useGameStore((s) => s.applyLocalGroupReward);
  const applyLocalPartyRest = useGameStore((s) => s.applyLocalPartyRest);
  const appendCombatLog = useGameStore((s) => s.appendCombatLog);
  const localBox = useGameStore((s) => s.box);
  const localActiveMasterRequest = useGameStore((s) => s.activeMasterRequest);
  const sendMasterRequest = useGameStore((s) => s.sendMasterRequest);
  const clearMasterRequest = useGameStore((s) => s.clearMasterRequest);
  const localExtendedCheck = useGameStore((s) => s.extendedCheck);
  const localCampaignJournal = useGameStore((s) => s.campaignJournal);
  const localLastNewDayReport = useGameStore((s) => s.lastNewDayReport);
  const runLocalManualNewDayTick = useGameStore(
    (s) => s.runLocalManualNewDayTick,
  );
  const applyLocalPokemonCenterHeal = useGameStore(
    (s) => s.applyLocalPokemonCenterHeal,
  );
  const startLocalExtendedCheck = useGameStore(
    (s) => s.startLocalExtendedCheck,
  );
  const advanceLocalExtendedCheckRound = useGameStore(
    (s) => s.advanceLocalExtendedCheckRound,
  );
  const closeLocalExtendedCheck = useGameStore(
    (s) => s.closeLocalExtendedCheck,
  );
  const clearLocalExtendedCheck = useGameStore(
    (s) => s.clearLocalExtendedCheck,
  );
  const awardLocalBadge = useGameStore((s) => s.awardLocalBadge);
  const awardLocalRibbon = useGameStore((s) => s.awardLocalRibbon);
  const addLocalEgg = useGameStore((s) => s.addLocalEgg);
  const saveLocalCampaignJournal = useGameStore(
    (s) => s.saveLocalCampaignJournal,
  );
  const giftLocalPokemon = useGameStore((s) => s.giftLocalPokemon);
  const patchMasterBattleOptions = useGameStore(
    (s) => s.patchMasterBattleOptions,
  );

  const roomStatus = useRoomStore((s) => s.status);
  const roomCode = useRoomStore((s) => s.roomCode);
  const roomRole = useRoomStore((s) => s.role);
  const roomDoc = useRoomStore((s) => s.roomDoc);
  const addRoomWild = useRoomStore((s) => s.addRoomWild);
  const saveRoomWildBatch = useRoomStore((s) => s.saveRoomWildBatch);
  const removeRoomWild = useRoomStore((s) => s.removeRoomWild);
  const sendRoomWildToArena = useRoomStore((s) => s.sendRoomWildToArena);
  const setRoomBattleFormation = useRoomStore((s) => s.setRoomBattleFormation);
  const deployRoomNpcReplacement = useRoomStore(
    (s) => s.deployRoomNpcReplacement,
  );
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
  const advanceRoomExtendedCheckRound = useRoomStore(
    (s) => s.advanceRoomExtendedCheckRound,
  );
  const closeRoomExtendedCheck = useRoomStore((s) => s.closeRoomExtendedCheck);
  const clearRoomExtendedCheck = useRoomStore((s) => s.clearRoomExtendedCheck);
  const awardRoomPlayerBadge = useRoomStore((s) => s.awardRoomPlayerBadge);
  const awardRoomPlayerRibbon = useRoomStore((s) => s.awardRoomPlayerRibbon);
  const addRoomEgg = useRoomStore((s) => s.addRoomEgg);
  const saveRoomCampaignJournal = useRoomStore(
    (s) => s.saveRoomCampaignJournal,
  );
  const exportCurrentRoomSnapshotJson = useRoomStore(
    (s) => s.exportCurrentRoomSnapshotJson,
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

  const isLive = Boolean(
    roomCode &&
      roomDoc &&
      roomRole === 'master' &&
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
  const liveScopeKey = isLive && roomCode ? roomCode : null;
  const roomScopeKey = liveScopeKey ?? '__local__';
  const activeDefenseMode =
    isLive && roomDoc ? roomDoc.defenseMode : defenseMode;
  const activeWeather = isLive && roomDoc ? roomDoc.weather : localWeather;
  const activeSceneClock =
    isLive && roomDoc
      ? normalizeSceneClock(roomDoc.sceneClock)
      : normalizeSceneClock(localSceneClock);
  const activeArena = isLive && roomDoc ? roomDoc.arena : localArena;
  const lockManualPokedexAdd =
    normalizeMasterBattleOptions(activeArena).lockManualPokedexAdd;
  const activeTurnTracker =
    activeArena.turnTracker ?? createDefaultTurnTracker(activeArena.round);
  const sortedTurnEntries = sortTurnEntries(activeTurnTracker.entries);
  const activeWildRoster =
    isLive && roomDoc ? (roomDoc.wildRoster ?? []) : wildRoster;
  const activeNpcRoster =
    isLive && roomDoc ? (roomDoc.npcRoster ?? []) : npcRoster;
  const activeMasterRequest: MasterActionRequest | null =
    isLive && roomDoc
      ? (roomDoc.masterRequest ?? null)
      : localActiveMasterRequest;
  const activeExtendedCheck: ExtendedCheckState | null =
    isLive && roomDoc ? (roomDoc.extendedCheck ?? null) : localExtendedCheck;
  const activeCampaignJournal: CampaignJournalState =
    isLive && roomDoc
      ? normalizeCampaignJournalState(roomDoc.campaignJournal)
      : normalizeCampaignJournalState(localCampaignJournal);
  const activeLastNewDayReport: ManualNewDayReport | null =
    isLive && roomDoc
      ? (roomDoc.lastNewDayReport ?? null)
      : localLastNewDayReport;
  const localTrainer = normalizeTrainer(rawTrainer);

  // Blocco 3.0-J: Tick Manuale Nuovo Giorno & Centro Pokémon di Gruppo
  const [newDayPanelOpen, setNewDayPanelOpen] = useState<boolean>(true);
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
      : {};
  const [pokeCenterIncludePcBox, setPokeCenterIncludePcBox] =
    useState<boolean>(true);
  const [pokeCenterRechargeKeyStone, setPokeCenterRechargeKeyStone] =
    useState<boolean>(true);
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
    msg: { kind: 'ok' | 'error'; text: string } | null;
  }>({ scopeKey: null, msg: null });
  const snapshotStatusMsg =
    liveScopeKey !== null && snapshotStatusState.scopeKey === liveScopeKey
      ? snapshotStatusState.msg
      : null;
  const setSnapshotStatusMsg = useCallback(
    (
      msg: { kind: 'ok' | 'error'; text: string } | null,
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
  const [snapshotRestoring, setSnapshotRestoring] = useState<boolean>(false);

  const [rewardItemId, setRewardItemId] = useState<string>(
    data.items[0]?.id ?? 'poke-ball',
  );
  const tabIdPrefix = useId();
  const handleTabListKeyDown = <T extends string>(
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
    onSelect(nextTab);
    const nextEl = document.getElementById(
      `${tabIdPrefix}-${group}-tab-${nextTab}`,
    );
    nextEl?.focus();
  };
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
    [],
  );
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
  const [npcTitle, setNpcTitle] = useState('Capopalestra');
  const [npcRank, setNpcRank] = useState<RankId>('standard');
  const [editingNpcId, setEditingNpcId] = useState<string | null>(null);
  const [npcDraftTeam, setNpcDraftTeam] = useState<PokemonInstance[]>([]);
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

  // Blocco 3.1-D: 5 Tendine tematiche (tutte chiuse di default) & Sotto-tab
  const [openAccordions, setOpenAccordions] = useState<
    Record<MasterAccordionId, boolean>
  >({
    scene: false,
    wild: false,
    npc: false,
    toolkit: false,
    players: false,
  });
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

  // Blocco 3.1-D: Modale Ispezione/Modifica Giocatori Master (scope-keyed — P7-M05)
  const [inspectorTargetState, setInspectorTargetState] = useState<{
    scopeKey: string | null;
    target: {
      playerId: string;
      initialTab: MasterInspectorTab;
    } | null;
  }>({ scopeKey: null, target: null });
  const inspectorTarget =
    liveScopeKey !== null &&
    inspectorTargetState.scopeKey === liveScopeKey &&
    inspectorTargetState.target &&
    Boolean(roomDoc?.players?.[inspectorTargetState.target.playerId])
      ? inspectorTargetState.target
      : null;
  const setInspectorTarget = useCallback(
    (
      target: {
        playerId: string;
        initialTab: MasterInspectorTab;
      } | null,
    ) => {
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

  const toggleAccordion = (id: MasterAccordionId) => {
    setOpenAccordions((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const expandAllAccordions = () => {
    setOpenAccordions({
      scene: true,
      wild: true,
      npc: true,
      toolkit: true,
      players: true,
    });
  };

  const collapseAllAccordions = () => {
    setOpenAccordions({
      scene: false,
      wild: false,
      npc: false,
      toolkit: false,
      players: false,
    });
  };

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
    } else if (section === 'encounters') {
      targetAccordion = 'wild';
      setWildSubTab('manual');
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
  }, []);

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

  const handleGenerate = (e?: React.FormEvent) => {
    e?.preventDefault();
    const sp = data.speciesMap[speciesId];
    if (!sp) {
      showMasterToast('Nessuna specie disponibile nel Pokédex.', 'error');
      return;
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
  };

  const handleSaveWild = async (pokemon: PokemonInstance): Promise<boolean> => {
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
  };

  const sendWildToArenaCore = async (
    pokemon: PokemonInstance,
    explicitNpcTrainerId?: string | null,
  ): Promise<boolean> => {
    const resolvedNpc =
      (explicitNpcTrainerId
        ? activeNpcRoster.find((n) => n.id === explicitNpcTrainerId)
        : undefined) ??
      findNpcTrainerForPokemon(
        activeNpcRoster,
        pokemon.instanceId,
        activeArena.activeNpcTrainerId,
      );

    if (isLive) {
      const sent = await sendRoomWildToArena(pokemon);
      if (!sent) {
        showMasterToast(
          getLiveError(`Impossibile inviare ${pokemon.nickname} in Arena.`),
          'error',
        );
        return false;
      }
      if (resolvedNpc) {
        const dep = await deployRoomNpcReplacement({
          npcTrainerId: resolvedNpc.id,
          nextPokemonId: pokemon.instanceId,
          slot: 'defender',
          updatedNextPokemon: pokemon,
        });
        if (!dep.ok) {
          showMasterToast(
            dep.reason ??
              `Impossibile associare il PNG ${resolvedNpc.name} in Arena.`,
            'error',
          );
          return false;
        }
      }
      setActiveTab('arena');
      return true;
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
  };

  const handleSendWildToArena = async (
    pokemon: PokemonInstance,
    explicitNpcTrainerId?: string | null,
  ): Promise<boolean> => {
    const res = await runBusyAction(
      `wild-arena:${pokemon.instanceId}`,
      async () => sendWildToArenaCore(pokemon, explicitNpcTrainerId),
    );
    return res ?? false;
  };

  const handleDeleteWild = async (instanceId: string) => {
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
  };

  const previewSpecies = preview
    ? data.speciesMap[preview.speciesId]
    : undefined;
  const previewDerived =
    preview && previewSpecies
      ? calculateDerivedStats(preview, previewSpecies, activeDefenseMode)
      : null;

  const roomParticipants = roomDoc
    ? Object.values(roomDoc.players ?? {}).sort((a, b) => {
        if (a.role === 'master' && b.role !== 'master') return -1;
        if (b.role === 'master' && a.role !== 'master') return 1;
        return a.trainerName.localeCompare(b.trainerName, 'it');
      })
    : [];

  const toMasterCombatantRef = (ownerId: string, instanceId: string): string =>
    isLive ? makeCombatantRef(ownerId, instanceId) : instanceId;

  const livingWildRoster = activeWildRoster.filter((w) => w.currentHp > 0);
  const livingParticipantPokemonCount = isLive
    ? roomParticipants.reduce(
        (sum, p) => sum + (p.team ?? []).filter((pkmn) => pkmn.currentHp > 0).length,
        0,
      )
    : team.filter((pkmn) => pkmn.currentHp > 0).length;

  const saveWildBatch = async (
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
  };

  const buildMasterCombatantsMap = (
    extraById?: Record<string, PokemonInstance>,
  ): Record<string, PokemonInstance> => {
    const map: Record<string, PokemonInstance> = {};
    if (isLive) {
      for (const p of roomParticipants) {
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
    const currentSides = resolveBattleSides(activeArena);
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
        const prioritizedPlayers = [...roomParticipants].sort((a, b) => {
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
    const sp = data.speciesMap[pkmn.speciesId];
    const tailwindActive =
      side === 'players'
        ? (activeArena.battlefield?.attackerTailwindRounds ?? 0) > 0
        : (activeArena.battlefield?.defenderTailwindRounds ?? 0) > 0;
    const baseInitiative = sp
      ? calculateDerivedStats(pkmn, sp, activeDefenseMode, undefined, {
          tailwindActive,
          weather: activeWeather,
          terrain: activeArena.battlefield?.terrain,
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

  const deployMultiFormationToArena = async (params: {
    foePokemons: PokemonInstance[];
    battleFormat: BattleFormat;
    npcTrainerId?: string | null;
    npcTrainerName?: string;
    logText?: string;
    toastText?: string;
  }): Promise<boolean> => {
    const {
      foePokemons,
      battleFormat,
      npcTrainerId,
      npcTrainerName,
      logText,
      toastText,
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
    const combatantsById = buildMasterCombatantsMap(extraById);
    const currentSides = resolveBattleSides(activeArena);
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
    if (activeTurnTracker.active) {
      nextTracker = activeTurnTracker;
      for (const input of allTurnInputs) {
        nextTracker = upsertCombatantInTracker(nextTracker, input);
      }
    } else {
      nextTracker = rollTurnTrackerInitiatives(allTurnInputs, {
        round: activeArena.round || 1,
      });
    }

    const baseBattlefield: BattlefieldState = activeArena.battlefield ?? {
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

    const existingPrompts = activeArena.pendingEntryAbilities ?? [];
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
      setArenaBattleFormation(payload);
    }

    showMasterToast(toastText ?? logText ?? defaultLog);
    setActiveTab('arena');
    return true;
  };

  const deployTwoAlliesToArena = async (): Promise<void> => {
    await runBusyAction('deploy-two-allies', async () => {
      const combatantsById = buildMasterCombatantsMap();
      const allyEntries = resolveAutoAllyEntries(combatantsById, 2);
      if (allyEntries.length < 2) return;

      const currentSides = resolveBattleSides(activeArena);
      const allySideIds = allyEntries.map((e) => e.refId);
      const foeSideIds = currentSides.foeSideIds;
      const nextFormat: BattleFormat = foeSideIds.length >= 3 ? 'horde' : '2v2';
      const names = allyEntries.map((e) => e.pokemon.nickname).join(' & ');

      const payload: BattleFormationPayload = {
        allySideIds,
        foeSideIds,
        battleFormat: nextFormat,
        attackerId: allySideIds[0] ?? null,
        defenderId: foeSideIds[0] ?? activeArena.defenderId ?? null,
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
  };

  const defaultRewardTargets = roomParticipants.some((p) => p.role === 'player')
    ? roomParticipants
        .filter((p) => p.role === 'player')
        .map((p) => p.playerId)
    : roomParticipants.map((p) => p.playerId);

  const effectiveRewardTargetIds = (
    selectedRewardPlayerIds ?? defaultRewardTargets
  ).filter((id) => roomParticipants.some((p) => p.playerId === id));

  const toggleRewardTarget = (playerId: string) => {
    const cur = effectiveRewardTargetIds;
    const next = cur.includes(playerId)
      ? cur.filter((id) => id !== playerId)
      : [...cur, playerId];
    setSelectedRewardPlayerIds(next);
  };

  const validReqTargetIds = reqTargetIds.filter((id) =>
    roomParticipants.some((p) => p.playerId === id),
  );

  const toggleReqTarget = (playerId: string) => {
    setReqTargetMode('custom');
    setReqTargetIds((prev) =>
      prev.includes(playerId)
        ? prev.filter((id) => id !== playerId)
        : [...prev, playerId],
    );
  };

  const resolveReqTargets = (): MasterRequestTargets | null => {
    if (!isLive || reqTargetMode === 'all') return 'all';
    if (validReqTargetIds.length === 0) {
      showMasterToast(
        'Seleziona almeno un giocatore destinatario oppure imposta "Tutti".',
        'error',
      );
      return null;
    }
    return validReqTargetIds;
  };

  const handleSendMasterRequest = async (input: MasterActionRequestInput) => {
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
  };

  const handleClearMasterRequest = async () => {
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
  };

  const activeRequestTargetCount = activeMasterRequest
    ? activeMasterRequest.targetPlayerIds === 'all'
      ? isLive
        ? defaultRewardTargets.length
        : 1
      : activeMasterRequest.targetPlayerIds.length
    : 0;

  const handleExecuteGroupReward = async (reward: GroupRewardPayload) => {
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
        if (effectiveRewardTargetIds.length === 0) {
          showMasterToast(
            'Seleziona almeno un partecipante destinatario.',
            'error',
          );
          return;
        }
        const res = await grantRoomGroupReward(effectiveRewardTargetIds, reward);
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
  };

  const collectNarrativeRoster = () => {
    if (isLive && roomParticipants.length > 0) {
      return roomParticipants.flatMap((p) =>
        (p.team ?? []).map((pokemon) => ({
          ownerName: p.trainerName,
          pokemon,
        })),
      );
    }
    return team.map((pokemon) => ({
      ownerName: localTrainer.name,
      pokemon,
    }));
  };

  const handleUpdateSceneClock = async (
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
        const reminders = getNarrativeAbilityReminders(
          collectNarrativeRoster(),
          reminderEvent,
        );
        setSceneReminders(reminders);
        const clockLabel = `Giorno ${nextClock.day} • ${TIME_OF_DAY_LABELS_IT[nextClock.timeOfDay]} • ${SCENE_ENVIRONMENT_LABELS_IT[nextClock.environment]} (Scena #${nextClock.sceneCount})`;
        const remNote =
          reminders.length > 0
            ? ` — Promemoria abilità: ${reminders.map((r) => `${r.pokemonNickname} (${r.abilityNameIt})`).join(', ')}`
            : '';
        const msg = `🕒 [Master] ${logPrefix ?? 'Scena aggiornata'}: ${clockLabel}${remNote}.`;
        showMasterToast(msg);
        if (isLive) void appendRoomLog('info', msg);
        else appendCombatLog('info', msg);
      }
    });
  };

  const handleAdvanceSceneAction = (
    action: 'next-scene' | 'toggle-time' | 'next-day',
  ) => {
    const { nextClock, dayChanged } = advanceSceneClock(
      activeSceneClock,
      action,
    );
    const label =
      action === 'next-day'
        ? 'Nuovo Giorno'
        : action === 'toggle-time'
          ? dayChanged
            ? 'Alba / Nuovo Giorno'
            : 'Cambio Fascia Oraria'
          : 'Nuova Scena';
    void handleUpdateSceneClock(nextClock, dayChanged ? 'day' : 'scene', label);
  };

  // --- Blocco 3.0-J: Handlers Campagna Master ---
  const allRoomPlayerIds = roomParticipants.map((p) => p.playerId);
  const effectiveTickTargetIds = (
    tickSelectedPlayerIds ?? defaultRewardTargets
  ).filter((id) => roomParticipants.some((p) => p.playerId === id));

  const toggleTickTarget = (playerId: string) => {
    const cur = effectiveTickTargetIds;
    const next = cur.includes(playerId)
      ? cur.filter((id) => id !== playerId)
      : [...cur, playerId];
    setTickSelectedPlayerIds(next);
  };

  const toggleLiveDaycarePokemon = (playerId: string, instanceId: string) => {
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
  };

  const toggleLocalDaycarePokemon = (instanceId: string) => {
    setLocalDaycareIds((prev) =>
      prev.includes(instanceId)
        ? prev.filter((id) => id !== instanceId)
        : [...prev, instanceId],
    );
  };

  const selectAllBoxForDaycare = () => {
    if (isLive) {
      const byPlayer: Record<string, string[]> = {};
      for (const p of roomParticipants) {
        if (!effectiveTickTargetIds.includes(p.playerId)) continue;
        const boxIds = (p.pcBox ?? []).map((pkmn) => pkmn.instanceId);
        if (boxIds.length > 0) {
          byPlayer[p.playerId] = boxIds;
        }
      }
      setDaycareSelectionState({ scopeKey: roomScopeKey, byPlayer });
    } else {
      setLocalDaycareIds(localBox.map((pkmn) => pkmn.instanceId));
    }
  };

  const clearDaycareSelection = () => {
    if (isLive) {
      setDaycareSelectionState({ scopeKey: roomScopeKey, byPlayer: {} });
    } else {
      setLocalDaycareIds([]);
    }
  };

  const handleRunPokemonCenterGroupHeal = async (
    overrideTargetIds?: string[],
  ) => {
    if (tickBusy) return;
    await runBusyAction('pokecenter-heal', async () => {
      setTickBusy(true);
      try {
        if (isLive) {
          const targets = overrideTargetIds ?? effectiveTickTargetIds;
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
          });
          if (res) {
            const msg = `🏥 [Master] Centro Pokémon (Gruppo): curati ${res.totalHealedCount} Pokémon su ${res.healedPlayerIds.length} giocator${res.healedPlayerIds.length === 1 ? 'e' : 'i'}${pokeCenterIncludePcBox ? ' (Box PC incluso)' : ''}${pokeCenterRechargeKeyStone ? ' + Pietrachiave 10/10' : ''}.`;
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
          });
          const msg = `🏥 [Master Locale] ${res.summaryIt}`;
          showMasterToast(msg);
          appendCombatLog('info', msg);
        }
      } finally {
        setTickBusy(false);
      }
    });
  };

  const handleExecuteGroupRest = async (mode: GroupRestMode) => {
    if (mode === 'pokecenter') {
      await handleRunPokemonCenterGroupHeal(effectiveRewardTargetIds);
      return;
    }
    const consumeFood = consumeRestFood;
    await runBusyAction('group-rest', async () => {
      if (isLive) {
        if (effectiveRewardTargetIds.length === 0) {
          showMasterToast(
            'Seleziona almeno un partecipante destinatario.',
            'error',
          );
          return;
        }
        const res = await runRoomGroupRest(
          effectiveRewardTargetIds,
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
  };

  const handleRunManualNewDayTick = async () => {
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
          if (effectiveTickTargetIds.length === 0) {
            showMasterToast(
              'Seleziona almeno un giocatore bersaglio per il Tick Nuovo Giorno.',
              'error',
            );
            return;
          }
          const daycareIdsByPlayer: Record<string, string[]> = {};
          if (opts.advanceDaycare) {
            for (const pid of effectiveTickTargetIds) {
              const p = roomParticipants.find((x) => x.playerId === pid);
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
            targetPlayerIds: effectiveTickTargetIds,
            options: opts,
            speciesMap: data.speciesMap,
            itemsMap: data.itemsMap,
            ...(opts.advanceDaycare && Object.keys(daycareIdsByPlayer).length > 0
              ? { daycareIdsByPlayer }
              : {}),
          });
          if (report) {
            const msg = `☀️ [Master] Tick Nuovo Giorno (+${report.daysAdvanced}g) completato per ${effectiveTickTargetIds.length} giocator${effectiveTickTargetIds.length === 1 ? 'e' : 'i'}.`;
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
  };

  const effectiveAwardTargetId =
    awardTargetId === 'all' ||
    roomParticipants.some((p) => p.playerId === awardTargetId)
      ? awardTargetId
      : 'all';

  const resolveAwardTargetIds = (): string[] => {
    if (!isLive) return [];
    if (effectiveAwardTargetId === 'all') {
      return defaultRewardTargets.length > 0
        ? defaultRewardTargets
        : allRoomPlayerIds;
    }
    return [effectiveAwardTargetId];
  };

  const handleAwardBadge = async () => {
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
        let okCount = 0;
        let failCount = 0;
        let addedCount = 0;
        for (const pid of targets) {
          const res = await awardRoomPlayerBadge(pid, trimmed);
          if (res.ok) {
            okCount += 1;
            if (res.added) addedCount += 1;
          } else {
            failCount += 1;
          }
        }
        if (okCount === 0) {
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
  };

  const handleAwardRibbon = async () => {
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
        let okCount = 0;
        let failCount = 0;
        let addedCount = 0;
        for (const pid of targets) {
          const res = await awardRoomPlayerRibbon(pid, trimmed);
          if (res.ok) {
            okCount += 1;
            if (res.added) addedCount += 1;
          } else {
            failCount += 1;
          }
        }
        if (okCount === 0) {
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
  };

  const handleAwardEgg = async () => {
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
        let addedCount = 0;
        let failCount = 0;
        for (const pid of targets) {
          const res = await addRoomEgg(pid, eggInput);
          if (res) addedCount += 1;
          else failCount += 1;
        }
        if (addedCount === 0) {
          showMasterToast(
            getLiveError(`Impossibile consegnare "${label}".`),
            'error',
          );
          return;
        }
        const msg = `🥚 [Master] "${label}" (${totalDays}g alla schiusa) consegnato a ${addedCount} giocator${addedCount === 1 ? 'e' : 'i'}${failCount > 0 ? ` (${failCount} non riusciti)` : ''}.`;
        showMasterToast(msg);
        void appendRoomLog('info', msg);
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
  };

  const handleStartExtendedCheck = async () => {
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
  };

  const handleAdvanceExtendedCheckRound = async () => {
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
  };

  const handleCloseExtendedCheck = async (status: 'succeeded' | 'failed') => {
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
  };

  const handleClearExtendedCheck = async () => {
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
  };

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

  const handleSavePinnedSummary = async () => {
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
  };

  const handleAddObjective = async () => {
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
  };

  const handleToggleObjective = async (objectiveId: string) => {
    await runBusyAction(`journal-obj-toggle:${objectiveId}`, async () => {
      const nextObjectives = activeCampaignJournal.objectives.map((o) =>
        o.id === objectiveId ? { ...o, completed: !o.completed } : o,
      );
      await persistCampaignJournal({
        ...activeCampaignJournal,
        objectives: nextObjectives,
      });
    });
  };

  const handleRemoveObjective = async (objectiveId: string) => {
    await runBusyAction(`journal-obj-del:${objectiveId}`, async () => {
      const nextObjectives = activeCampaignJournal.objectives.filter(
        (o) => o.id !== objectiveId,
      );
      await persistCampaignJournal({
        ...activeCampaignJournal,
        objectives: nextObjectives,
      });
    });
  };

  const handleAddJournalEntry = async () => {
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
  };

  const handleRemoveJournalEntry = async (entryId: string) => {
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
  };

  const handleExportRoomSnapshot = () => {
    if (!isLive || !roomCode || !roomDoc) return;
    const json = exportCurrentRoomSnapshotJson();
    if (!json) {
      setSnapshotStatusMsg({
        kind: 'error',
        text: 'Impossibile generare lo snapshot della stanza corrente.',
      });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const filename = `pokerole-stanza-${roomCode}-${today}.json`;
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    const playersCount = Object.keys(roomDoc.players ?? {}).length;
    const wildCount = (roomDoc.wildRoster ?? []).length;
    const npcCount = (roomDoc.npcRoster ?? []).length;
    const msg = `💾 Snapshot scaricato (${filename}): ${playersCount} giocator${playersCount === 1 ? 'e' : 'i'}, ${wildCount} selvatici, ${npcCount} PNG.`;
    setSnapshotStatusMsg({ kind: 'ok', text: msg });
    showMasterToast(msg);
  };

  const handleSelectSnapshotFile = (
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
  };

  const handleConfirmRestoreSnapshot = async () => {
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
  };

  const localRankEval = evaluateTrainerRankPromotion(
    localTrainer,
    team,
    localBox,
  );

  const openHelpDialog = (tab: 'cheatsheet' | 'guide') => {
    window.dispatchEvent(
      new CustomEvent<HelpOpenEventDetail>(HELP_OPEN_EVENT, {
        detail: { tab, guideRole: 'master' },
      }),
    );
  };

  const handleToggleLockPokedex = async () => {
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
  };

  const liveGiftCandidates = isLive ? roomParticipants : [];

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

  const handleGiftPokemon = async () => {
    const sp = data.speciesMap[giftSpeciesId];
    if (!sp || giftBusy) return;
    setGiftBusy(true);
    try {
      const cleanName = giftNickname.trim() || sp.name;
      const pkmn = createPokemonFromSpecies(sp, giftRank, data.movesMap, {
        nickname: cleanName,
        defenseMode: activeDefenseMode,
        isWild: false,
      });
      const source = giftSourceLabel.trim() || undefined;
      const giftRankName = (RANK_CONFIGS[giftRank] ?? RANK_CONFIGS.starter).nameIt;

      if (isLive) {
        if (!resolvedGiftTargetPlayer) {
          showMasterToast(
            'Nessun giocatore disponibile nella Stanza Live.',
            'error',
          );
          return;
        }
        const res = await giftRoomPokemonToPlayer(
          resolvedGiftTargetPlayer.playerId,
          pkmn,
          source,
        );
        if (res.ok) {
          const destText =
            res.destination === 'sent_to_pc' ? 'nel Box PC' : 'in Squadra';
          showMasterToast(
            `🎁 ${pkmn.nickname} (${giftRankName}) consegnato a ${resolvedGiftTargetPlayer.trainerName} (${destText})!`,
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
  };

  const handleStartEditNpc = (npc: NpcTrainer) => {
    setEditingNpcId(npc.id);
    setNpcName(npc.name);
    setNpcTitle(npc.title);
    setNpcRank(npc.rank);
    setNpcDraftTeam(npc.team ?? []);
    setNpcSubTab('editor');
  };

  const handleResetNpcEditor = () => {
    setEditingNpcId(null);
    setNpcName('');
    setNpcTitle('Capopalestra');
    setNpcRank('standard');
    setNpcDraftTeam([]);
  };

  const handleSaveNpcEditor = async () => {
    const name = npcName.trim() || 'Allenatore PNG';
    const title = npcTitle.trim() || 'PNG';
    let teamToSave: PokemonInstance[];
    if (npcDraftTeam.length > 0) {
      teamToSave = npcDraftTeam;
    } else if (preview) {
      teamToSave = [
        {
          ...preview,
          instanceId: `npc-pkmn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          nickname: `${preview.nickname} (${name})`,
          specialWildTag: 'uncatchable',
        },
      ];
    } else {
      showMasterToast(
        'Aggiungi almeno un Pokémon alla squadra PNG prima di salvare.',
        'error',
      );
      return;
    }
    const npcPayload: NpcTrainer = {
      id:
        editingNpcId ??
        `npc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      title,
      rank: npcRank,
      team: teamToSave,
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
      showMasterToast(
        editingNpcId
          ? `👑 PNG ${title} ${name} aggiornato (${teamToSave.length} Pokémon)!`
          : `👑 PNG ${title} ${name} creato con ${teamToSave.length} Pokémon!`,
      );
      handleResetNpcEditor();
      setNpcSubTab('roster');
    });
  };

  const inspectedPlayer =
    inspectorTarget && isLive && roomDoc
      ? (roomDoc.players?.[inspectorTarget.playerId] ?? null)
      : null;

  return (
    <div className="space-y-4">
      {/* A. Barra Fissa in Cima al Pannello Master */}
      <div className="pr-card-editorial sticky top-0 z-20 backdrop-blur-md">
        <div className="space-y-2.5 p-3.5 sm:p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-surface-alt)] text-[var(--pr-accent-gold)] shadow-sm"
                aria-hidden="true"
              >
                <RankIcon rank="champion" size={24} />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-display truncate text-xl font-bold tracking-tight text-[var(--pr-text)] sm:text-2xl">
                    Pannello Master
                  </h1>
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--pr-accent-crimson)]/40 bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--pr-accent-crimson)]">
                    Corebook 3.0
                  </span>
                </div>
                <p className="text-xs text-[var(--pr-text-muted)]">
                  5 tendine tematiche ordinate per dirigere campagna, incontri, PNG,
                  toolkit e giocatori.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openHelpDialog('cheatsheet')}
                className="pr-btn-secondary min-h-9 px-3 py-1.5 text-xs"
              >
                <BookOpen
                  className="h-3.5 w-3.5 text-[var(--pr-accent-sky)]"
                  aria-hidden="true"
                />
                <span>Cheat-Sheet Corebook</span>
              </button>
              <button
                type="button"
                onClick={() => openHelpDialog('guide')}
                className="pr-btn-secondary min-h-9 px-3 py-1.5 text-xs"
              >
                <Compass
                  className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]"
                  aria-hidden="true"
                />
                <span>Guida Master</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--pr-border)] pt-2.5">
            <div className="flex flex-wrap items-center gap-2">
              {isLive && roomCode ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-surface-alt)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-text)]">
                  <Radio
                    className="h-3.5 w-3.5 animate-pulse text-[var(--pr-accent-emerald)]"
                    aria-hidden="true"
                  />
                  <span>Live:</span>
                  <span className="font-mono-num font-bold text-[var(--pr-accent-gold)]">
                    {roomCode}
                  </span>
                  <span className="text-[var(--pr-text-subtle)]">•</span>
                  <Users
                    className="h-3 w-3 text-[var(--pr-text-muted)]"
                    aria-hidden="true"
                  />
                  <span className="font-mono-num font-bold text-[var(--pr-text)]">
                    {roomParticipants.length}
                  </span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setRoomDialogOpen(true)}
                  className="pr-btn-primary min-h-8 px-3 py-1 text-xs"
                >
                  <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Crea Stanza Live</span>
                </button>
              )}

              {isLive && roomDoc && (
                <button
                  type="button"
                  disabled={isActionBusy('toggle-hide-enemy')}
                  aria-pressed={roomDoc.hideEnemyDetails}
                  onClick={() => {
                    void runBusyAction('toggle-hide-enemy', async () => {
                      const ok = await setRoomHideEnemyDetails(
                        !roomDoc.hideEnemyDetails,
                      );
                      if (!ok) {
                        showMasterToast(
                          getLiveError(
                            'Impossibile aggiornare la visibilità dei nemici.',
                          ),
                          'error',
                        );
                      }
                    });
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                    roomDoc.hideEnemyDetails
                      ? 'border-[var(--pr-accent-violet)]/60 bg-purple-500/15 text-[var(--pr-accent-violet)]'
                      : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                  }`}
                >
                  {roomDoc.hideEnemyDetails ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {roomDoc.hideEnemyDetails
                      ? 'PS/PV Nemici Nascosti'
                      : 'Nascondi PS/PV Nemici'}
                  </span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={expandAllAccordions}
                className="pr-btn-secondary px-2.5 py-1 text-xs"
              >
                Espandi tutto
              </button>
              <button
                type="button"
                onClick={collapseAllAccordions}
                className="pr-btn-ghost px-2.5 py-1 text-xs"
              >
                Comprimi tutto
              </button>
            </div>
          </div>
        </div>
      </div>

      {masterToast && (
        <div
          role={masterToast.kind === 'error' ? 'alert' : 'status'}
          className={`flex items-center justify-between gap-2 rounded-xl border bg-[var(--pr-surface)] px-3.5 py-2.5 text-xs font-semibold text-[var(--pr-text)] shadow-sm ${
            masterToast.kind === 'error'
              ? 'border-[var(--pr-accent-crimson)]/60'
              : 'border-[var(--pr-accent-emerald)]/50'
          }`}
          style={{
            backgroundColor:
              masterToast.kind === 'error'
                ? 'color-mix(in oklab, var(--pr-accent-crimson) 14%, var(--pr-surface))'
                : 'color-mix(in oklab, var(--pr-accent-emerald) 14%, var(--pr-surface))',
          }}
        >
          <span className="flex items-center gap-2">
            {masterToast.kind === 'error' ? (
              <AlertCircle
                className="h-4 w-4 shrink-0 text-[var(--pr-accent-crimson)]"
                aria-hidden="true"
              />
            ) : (
              <CheckCircle2
                className="h-4 w-4 shrink-0 text-[var(--pr-accent-emerald)]"
                aria-hidden="true"
              />
            )}
            <span>{masterToast.text}</span>
          </span>
          <button
            type="button"
            aria-label="Chiudi notifica Master"
            onClick={() => setMasterToast(null)}
            className="rounded p-1 text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TENDINA 1: Campagna, Scena & Diario                                   */}
      {/* ===================================================================== */}
      <div
        ref={(el) => {
          accordionRefs.current.scene = el;
        }}
        className={`pr-card-editorial transition-all ${
          highlightedAccordion === 'scene'
            ? 'ring-2 ring-[var(--pr-accent-gold)] ring-offset-2 ring-offset-[var(--pr-bg)]'
            : ''
        }`}
      >
        <button
          type="button"
          aria-expanded={openAccordions.scene}
          onClick={() => toggleAccordion('scene')}
          className="pr-sheet-header w-full flex-wrap px-4 py-3.5 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--pr-accent-gold)]/45 bg-[var(--pr-surface)] text-[var(--pr-accent-gold)]"
              aria-hidden="true"
            >
              <D6SuccessIcon size={18} />
            </span>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[var(--pr-text)] sm:text-base">
                Campagna, Scena &amp; Diario
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px] font-normal text-[var(--pr-text-muted)]">
                <span className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-medium text-[var(--pr-text)]">
                  Giorno{' '}
                  <span className="font-mono-num font-bold">
                    {activeSceneClock.day}
                  </span>{' '}
                  • {TIME_OF_DAY_LABELS_IT[activeSceneClock.timeOfDay]} •{' '}
                  {SCENE_ENVIRONMENT_LABELS_IT[activeSceneClock.environment]}
                </span>
                {activeExtendedCheck && activeExtendedCheck.status === 'active' && (
                  <span className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-accent-gold)]/50 bg-amber-500/15 px-2 py-0.5 font-bold text-[var(--pr-accent-gold)]">
                    <D6SuccessIcon size={12} />
                    <span>
                      Prova Estesa:{' '}
                      <span className="font-mono-num">
                        {activeExtendedCheck.currentSuccesses}/
                        {activeExtendedCheck.targetSuccesses}
                      </span>
                    </span>
                  </span>
                )}
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1 font-sans text-xs font-semibold text-[var(--pr-text)]">
            <span>{openAccordions.scene ? 'Chiudi' : 'Apri'}</span>
            <ChevronDown
              className={`h-4 w-4 text-[var(--pr-accent-gold)] transition-transform duration-200 ${
                openAccordions.scene ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {openAccordions.scene && (
          <div className="space-y-4 bg-[var(--pr-surface-inset)]/45 p-3.5 sm:p-4">
            <div
              role="tablist"
              aria-label="Sotto-sezioni Campagna, Scena e Diario"
              className="flex flex-wrap gap-2"
            >
              {(
                [
                  ['clock', 'Orologio & Nuovo Giorno'],
                  ['extended', 'Prove Estese'],
                  ['journal', 'Diario Condiviso'],
                ] as const
              ).map(([tabId, label]) => {
                const selected = sceneSubTab === tabId;
                return (
                  <button
                    key={tabId}
                    id={`${tabIdPrefix}-scene-tab-${tabId}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`${tabIdPrefix}-scene-panel-${tabId}`}
                    tabIndex={selected ? 0 : -1}
                    onKeyDown={(e) =>
                      handleTabListKeyDown(
                        e,
                        'scene',
                        ['clock', 'extended', 'journal'] as const,
                        tabId,
                        setSceneSubTab,
                      )
                    }
                    onClick={() => setSceneSubTab(tabId)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                      selected
                        ? 'border-[var(--pr-accent-gold)] bg-amber-500/15 text-[var(--pr-accent-gold)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {sceneSubTab === 'clock' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-scene-panel-clock`}
                aria-labelledby={`${tabIdPrefix}-scene-tab-clock`}
                className="space-y-4"
              >
      {/* Blocco 3 (alpha-1.1.S): Stato Scena, Ambiente Condiviso & Riposo di Gruppo */}
      <section
        aria-label="Stato Scena, Ambiente Condiviso e Riposo di Gruppo"
        className="space-y-3 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              {activeSceneClock.timeOfDay === 'night' ? (
                <Moon className="h-4 w-4 text-[var(--pr-accent-violet)]" aria-hidden="true" />
              ) : (
                <Sun className="h-4 w-4 text-[var(--pr-accent-gold)]" aria-hidden="true" />
              )}
              <span>Stato Scena, Ambiente &amp; Riposo di Gruppo</span>
            </h2>
            <p className="text-xs text-[var(--pr-text-muted)]">
              Sincronizza Giorno/Notte e Ambiente (alimenta in automatico{' '}
              <strong>Scuro Ball</strong> e <strong>Sub Ball</strong>) e applica
              Accampamento o Centro Pokémon in 1 clic.
            </p>
          </div>
          <span className="font-mono-num inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-text)]">
            <span>
              Giorno {activeSceneClock.day} •{' '}
              {TIME_OF_DAY_LABELS_IT[activeSceneClock.timeOfDay]} •{' '}
              {SCENE_ENVIRONMENT_LABELS_IT[activeSceneClock.environment]} •
              Scena #{activeSceneClock.sceneCount}
            </span>
          </span>
        </div>

        {sceneReminders.length > 0 && (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-[var(--pr-accent-gold)]"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-[var(--pr-accent-gold)]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Promemoria Abilità di Scena / Giornaliere</span>
              </div>
              <ul className="space-y-0.5 text-[11px] text-[var(--pr-accent-gold)]/95">
                {sceneReminders.map((rem) => (
                  <li key={`${rem.pokemonId}-${rem.abilityId}`}>
                    <strong>{rem.pokemonNickname}</strong>
                    {rem.ownerName ? ` (${rem.ownerName})` : ''} —{' '}
                    <span className="font-semibold text-[var(--pr-accent-gold)]">
                      {rem.abilityNameIt}
                    </span>
                    : {rem.noteIt}
                  </li>
                ))}
              </ul>
            </div>
            <button
              type="button"
              onClick={() => setSceneReminders([])}
              className="rounded border border-amber-400/35 px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-gold)] hover:bg-amber-500/20"
            >
              Chiudi
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* Orologio di Scena & Ambiente Condiviso */}
          <div className="space-y-3 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[var(--pr-text)]">
                Tempo &amp; Avanzamento Scena
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={activeSceneClock.day <= 1 || isActionBusy('scene-clock')}
                  onClick={() =>
                    void handleUpdateSceneClock({
                      ...activeSceneClock,
                      day: Math.max(1, activeSceneClock.day - 1),
                    })
                  }
                  className="font-mono-num rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
                >
                  −1g
                </button>
                <span className="font-mono-num px-1.5 font-bold text-[var(--pr-accent-gold)]">
                  G{activeSceneClock.day}
                </span>
                <button
                  type="button"
                  disabled={isActionBusy('scene-clock')}
                  onClick={() => handleAdvanceSceneAction('next-day')}
                  className="font-mono-num rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
                >
                  +1g
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                disabled={isActionBusy('scene-clock')}
                onClick={() => handleAdvanceSceneAction('next-scene')}
                className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-sky-500/25 disabled:opacity-40"
              >
                Avanza Scena (+1)
              </button>
              <button
                type="button"
                disabled={isActionBusy('scene-clock')}
                onClick={() => handleAdvanceSceneAction('toggle-time')}
                className="rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-violet)] hover:bg-indigo-500/25 disabled:opacity-40"
              >
                {activeSceneClock.timeOfDay === 'day'
                  ? 'Passa a Notte'
                  : 'Alba (Nuovo Giorno)'}
              </button>
              <button
                type="button"
                disabled={isActionBusy('scene-clock')}
                onClick={() => handleAdvanceSceneAction('next-day')}
                className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-gold)] hover:bg-amber-500/25 disabled:opacity-40"
              >
                Nuovo Giorno
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <span className="block text-[11px] font-semibold text-[var(--pr-text-muted)]">
                  Fascia Oraria (Scuro Ball)
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {(['day', 'night'] as TimeOfDayId[]).map((tod) => {
                    const active = activeSceneClock.timeOfDay === tod;
                    return (
                      <button
                        key={tod}
                        type="button"
                        disabled={isActionBusy('scene-clock')}
                        aria-pressed={active}
                        onClick={() =>
                          void handleUpdateSceneClock(
                            { ...activeSceneClock, timeOfDay: tod },
                            'scene',
                            `Fascia oraria → ${TIME_OF_DAY_LABELS_IT[tod]}`,
                          )
                        }
                        className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40 ${
                          active
                            ? 'border-amber-400/60 bg-amber-500/20 text-[var(--pr-accent-gold)]'
                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                        }`}
                      >
                        {tod === 'night' ? (
                          <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                        <span>{TIME_OF_DAY_LABELS_IT[tod]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1">
                <span className="block text-[11px] font-semibold text-[var(--pr-text-muted)]">
                  Ambiente (Scuro / Sub Ball)
                </span>
                <div className="grid grid-cols-3 gap-1">
                  {(['open', 'cave', 'water'] as SceneEnvironmentId[]).map(
                    (env) => {
                      const active = activeSceneClock.environment === env;
                      return (
                        <button
                          key={env}
                          type="button"
                          disabled={isActionBusy('scene-clock')}
                          aria-pressed={active}
                          onClick={() =>
                            void handleUpdateSceneClock({
                              ...activeSceneClock,
                              environment: env,
                            })
                          }
                          className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors disabled:opacity-40 ${
                            active
                              ? 'border-emerald-400/60 bg-emerald-500/20 text-[var(--pr-accent-emerald)]'
                              : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                          }`}
                        >
                          {SCENE_ENVIRONMENT_LABELS_IT[env]}
                        </button>
                      );
                    },
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Riposo / Centro Pokémon di Gruppo */}
          <div className="pr-panel-inset space-y-3 p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-display inline-flex items-center gap-1.5 font-bold text-[var(--pr-text)]">
                <HpHeartIcon
                  size={15}
                  className="text-[var(--pr-accent-emerald)]"
                />
                <span>Riposo / Centro Pokémon di Gruppo</span>
              </span>
              <span className="font-mono-num text-[11px] text-[var(--pr-text-muted)]">
                {isLive
                  ? `Destinatari selezionati: ${effectiveRewardTargetIds.length}/${roomParticipants.length}`
                  : `Squadra locale (${team.length} Pokémon)`}
              </span>
            </div>

            {isLive && roomParticipants.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {roomParticipants.map((p) => {
                  const checked = effectiveRewardTargetIds.includes(p.playerId);
                  return (
                    <button
                      key={`rest-target-${p.playerId}`}
                      type="button"
                      aria-pressed={checked}
                      onClick={() => toggleRewardTarget(p.playerId)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                        checked
                          ? 'border-[var(--pr-accent-emerald)]/60 bg-emerald-500/15 text-[var(--pr-accent-emerald)]'
                          : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                      }`}
                    >
                      <span>{checked ? '✓' : '○'}</span>
                      <span>{p.trainerName}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <label className="inline-flex items-center gap-2 text-xs text-[var(--pr-text-muted)]">
              <input
                type="checkbox"
                checked={consumeRestFood}
                onChange={(e) => setConsumeRestFood(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--pr-accent-emerald)]"
              />
              <span>
                Consuma razioni <strong className="text-[var(--pr-text)]">Cibo Pokémon</strong> in Accampamento
                (+1 Felicità, −2 Danni Letali)
              </span>
            </label>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={tickBusy || isActionBusy('group-rest')}
                onClick={() => void handleExecuteGroupRest('camp')}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-gold)]/50 bg-amber-500/15 px-3 py-2 text-xs font-bold text-[var(--pr-accent-gold)] transition-colors hover:bg-amber-500/25 disabled:opacity-50"
              >
                <span>⛺ Accampamento di Gruppo</span>
              </button>
              <button
                type="button"
                disabled={tickBusy || isActionBusy('pokecenter-heal')}
                onClick={() => void handleExecuteGroupRest('pokecenter')}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-[var(--pr-radius-btn)] bg-[var(--pr-accent-emerald)] px-3 py-2 text-xs font-extrabold text-[var(--pr-on-emerald)] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                <HpHeartIcon size={14} />
                <span>Centro Pokémon (Cura Totale)</span>
              </button>
            </div>
          </div>
        </div>

        {/* Blocco 3.0-J (A): Checklist Manuale Tick Nuovo Giorno + Centro Pokémon di Gruppo */}
        <div className="space-y-3 rounded-xl border border-amber-500/35 bg-[var(--pr-surface-inset)] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Sun className="h-4 w-4 text-[var(--pr-accent-gold)]" aria-hidden="true" />
              <span className="font-bold text-[var(--pr-accent-gold)]">
                Tick Manuale Nuovo Giorno (+1 / +N giorni) &amp; Centro Pokémon
              </span>
              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                100% manuale — nessuno scatto automatico dall&apos;Orologio
              </span>
            </div>
            <button
              type="button"
              aria-expanded={newDayPanelOpen}
              onClick={() => setNewDayPanelOpen((v) => !v)}
              className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
            >
              {newDayPanelOpen ? 'Nascondi' : 'Espandi'}
            </button>
          </div>

          {newDayPanelOpen && (
            <div className="space-y-3">
              {/* Giorni + Giocatori bersaglio */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-[var(--pr-text-muted)]">
                    Numero giorni:
                  </span>
                  {[1, 2, 3, 7].map((d) => {
                    const active = tickOptions.days === d;
                    return (
                      <button
                        key={`tick-days-${d}`}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setTickOptions((prev) => ({ ...prev, days: d }))
                        }
                        className={`font-mono-num rounded border px-2 py-0.5 text-[11px] font-bold transition-colors ${
                          active
                            ? 'border-amber-400/70 bg-amber-500/25 text-[var(--pr-accent-gold)]'
                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                        }`}
                      >
                        +{d}
                      </button>
                    );
                  })}
                  <input
                    type="number"
                    min={1}
                    max={365}
                    aria-label="Numero giorni tick manuale"
                    value={tickOptions.days}
                    onChange={(e) =>
                      setTickOptions((prev) => ({
                        ...prev,
                        days: Math.max(
                          1,
                          Math.min(365, Math.trunc(Number(e.target.value) || 1)),
                        ),
                      }))
                    }
                    className="font-mono-num w-16 rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-xs text-[var(--pr-text)]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setTickOptions((prev) => ({
                        ...DEFAULT_MANUAL_NEW_DAY_OPTIONS,
                        days: prev.days,
                      }))
                    }
                    className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-accent-emerald)] hover:bg-emerald-500/25"
                  >
                    Seleziona tutto
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setTickOptions((prev) => ({
                        days: prev.days,
                        applyLongRest: true,
                        rechargeKeyStone: false,
                        advanceDaycare: false,
                        healLethalDamage: false,
                        consumeRations: false,
                        advanceEggs: false,
                        triggerHoneyGather: false,
                        triggerRegenerator: false,
                        triggerPickup: false,
                      }))
                    }
                    className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    Solo riposo
                  </button>
                </div>
              </div>

              {isLive && roomParticipants.length > 0 && (
                <div className="space-y-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                      Giocatori bersaglio ({effectiveTickTargetIds.length}/
                      {roomParticipants.length}):
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          setTickSelectedPlayerIds(defaultRewardTargets)
                        }
                        className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        Solo Giocatori
                      </button>
                      <button
                        type="button"
                        onClick={() => setTickSelectedPlayerIds(allRoomPlayerIds)}
                        className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        Tutti
                      </button>
                      <button
                        type="button"
                        onClick={() => setTickSelectedPlayerIds([])}
                        className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        Nessuno
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {roomParticipants.map((p) => {
                      const checked = effectiveTickTargetIds.includes(p.playerId);
                      return (
                        <button
                          key={`tick-target-${p.playerId}`}
                          type="button"
                          aria-pressed={checked}
                          onClick={() => toggleTickTarget(p.playerId)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                            checked
                              ? 'border-amber-400/60 bg-amber-500/20 text-[var(--pr-accent-gold)]'
                              : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                          }`}
                        >
                          <span>{checked ? '✓' : '○'}</span>
                          <span>{p.trainerName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Checklist spunte ManualNewDayOptions */}
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {(
                  [
                    ['applyLongRest', 'Riposo lungo di gruppo (PS/PV al massimo)'],
                    ['rechargeKeyStone', 'Ricarica Pietrachiave 10/10'],
                    ['advanceDaycare', 'Avanzamento Pensione Pokémon (+1d6 PA/g)'],
                    ['healLethalDamage', 'Guarigione Danni Letali (−1/giorno)'],
                    [
                      'consumeRations',
                      'Consumo razioni/cibo dallo Zaino (avviso se mancano)',
                    ],
                    ['advanceEggs', 'Avanzamento Uova Pokémon (−N giorni)'],
                    ['triggerHoneyGather', 'Abilità Mielincetta (+₽200/giorno)'],
                    ['triggerRegenerator', 'Abilità Rigenergia (cura giornaliera)'],
                    ['triggerPickup', 'Abilità Raccolta (tiro opzionale oggetti)'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-[11px] text-[var(--pr-text)] hover:border-[var(--pr-border-strong)]"
                  >
                    <input
                      type="checkbox"
                      checked={tickOptions[key]}
                      onChange={(e) =>
                        setTickOptions((prev) => ({
                          ...prev,
                          [key]: e.target.checked,
                        }))
                      }
                      className="mt-0.5 h-3.5 w-3.5 rounded accent-amber-400"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>

              {/* P7-C03: Selettore esplicito Pokémon in Pensione */}
              {tickOptions.advanceDaycare && (
                <div className="space-y-2 rounded-lg border border-sky-500/35 bg-[var(--pr-surface)] p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-[var(--pr-accent-sky)]">
                      🏫 Pokémon in Pensione (+1d6 PA/giorno)
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={selectAllBoxForDaycare}
                        className="rounded border border-sky-500/40 bg-sky-500/15 px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-sky)] hover:bg-sky-500/25"
                      >
                        Seleziona Box PC
                      </button>
                      <button
                        type="button"
                        onClick={clearDaycareSelection}
                        className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                      >
                        Azzera
                      </button>
                    </div>
                  </div>
                  {isLive ? (
                    effectiveTickTargetIds.length === 0 ? (
                      <p className="text-[11px] text-[var(--pr-text-muted)]">
                        Seleziona almeno un giocatore bersaglio per scegliere i Pokémon in Pensione.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {effectiveTickTargetIds.map((pid) => {
                          const p = roomParticipants.find(
                            (x) => x.playerId === pid,
                          );
                          if (!p) return null;
                          const candidates = [
                            ...(p.team ?? []).map((pkmn) => ({
                              pkmn,
                              location: 'Squadra' as const,
                            })),
                            ...(p.pcBox ?? []).map((pkmn) => ({
                              pkmn,
                              location: 'Box' as const,
                            })),
                          ];
                          const selectedIds = liveDaycareByPlayer[pid] ?? [];
                          return (
                            <div key={`daycare-p-${pid}`} className="space-y-1">
                              <div className="text-[10px] font-semibold text-[var(--pr-text-muted)]">
                                {p.trainerName} ({selectedIds.length} selezionati)
                              </div>
                              {candidates.length === 0 ? (
                                <p className="text-[10px] text-[var(--pr-text-subtle)]">
                                  Nessun Pokémon in squadra o nel Box PC.
                                </p>
                              ) : (
                                <div className="flex flex-wrap gap-1.5">
                                  {candidates.map(({ pkmn, location }) => {
                                    const checked = selectedIds.includes(
                                      pkmn.instanceId,
                                    );
                                    return (
                                      <button
                                        key={`dc-${pid}-${pkmn.instanceId}`}
                                        type="button"
                                        aria-pressed={checked}
                                        onClick={() =>
                                          toggleLiveDaycarePokemon(
                                            pid,
                                            pkmn.instanceId,
                                          )
                                        }
                                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                          checked
                                            ? 'border-sky-400/70 bg-sky-500/20 text-[var(--pr-accent-sky)]'
                                            : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                                        }`}
                                      >
                                        <span>{checked ? '✓' : '○'}</span>
                                        <span>
                                          {pkmn.nickname} ({location})
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )
                  ) : (() => {
                    const localCandidates = [
                      ...team.map((pkmn) => ({
                        pkmn,
                        location: 'Squadra' as const,
                      })),
                      ...localBox.map((pkmn) => ({
                        pkmn,
                        location: 'Box' as const,
                      })),
                    ];
                    if (localCandidates.length === 0) {
                      return (
                        <p className="text-[11px] text-[var(--pr-text-muted)]">
                          Nessun Pokémon in squadra o nel Box PC.
                        </p>
                      );
                    }
                    return (
                      <div className="flex flex-wrap gap-1.5">
                        {localCandidates.map(({ pkmn, location }) => {
                          const checked = localDaycareIds.includes(
                            pkmn.instanceId,
                          );
                          return (
                            <button
                              key={`dc-local-${pkmn.instanceId}`}
                              type="button"
                              aria-pressed={checked}
                              onClick={() =>
                                toggleLocalDaycarePokemon(pkmn.instanceId)
                              }
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                                checked
                                  ? 'border-sky-400/70 bg-sky-500/20 text-[var(--pr-accent-sky)]'
                                  : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                              }`}
                            >
                              <span>{checked ? '✓' : '○'}</span>
                              <span>
                                {pkmn.nickname} ({location})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    );
                  })()}
                  <p className="text-[10px] text-[var(--pr-text-subtle)]">
                    Solo i Pokémon selezionati riceveranno i PA della Pensione durante il Tick.
                  </p>
                </div>
              )}

              {/* Azioni primarie: Tick Nuovo Giorno + Centro Pokémon 1-clic */}
              <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                <button
                  type="button"
                  disabled={tickBusy || isActionBusy('new-day-tick')}
                  onClick={() => void handleRunManualNewDayTick()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-50"
                >
                  <Sun className="h-4 w-4" aria-hidden="true" />
                  <span>
                    ☀️ Esegui Tick Nuovo Giorno (+{tickOptions.days}g)
                  </span>
                </button>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--pr-accent-emerald)]">
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={pokeCenterIncludePcBox}
                        onChange={(e) =>
                          setPokeCenterIncludePcBox(e.target.checked)
                        }
                        className="h-3.5 w-3.5 rounded accent-emerald-400"
                      />
                      <span>Includi Box PC</span>
                    </label>
                    <label className="inline-flex cursor-pointer items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={pokeCenterRechargeKeyStone}
                        onChange={(e) =>
                          setPokeCenterRechargeKeyStone(e.target.checked)
                        }
                        className="h-3.5 w-3.5 rounded accent-emerald-400"
                      />
                      <span>Ricarica Pietrachiave</span>
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={tickBusy || isActionBusy('pokecenter-heal')}
                    onClick={() => void handleRunPokemonCenterGroupHeal()}
                    className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-50"
                  >
                    🏥 Centro Pokémon (Gruppo)
                  </button>
                </div>
              </div>

              {/* Riepilogo Ultimo Tick (lastNewDayReport) */}
              {activeLastNewDayReport && (() => {
                const daycareTotalPa = Object.values(
                  activeLastNewDayReport.daycarePaByPokemonId ?? {},
                ).reduce((acc, v) => acc + v, 0);
                return (
                  <div className="space-y-2 rounded-xl border border-sky-500/35 bg-sky-500/10 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[var(--pr-accent-sky)]">
                        📋 Riepilogo Ultimo Tick (+
                        {activeLastNewDayReport.daysAdvanced}g)
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {(activeLastNewDayReport.readyToHatchEggIds ?? []).length > 0 && (
                          <span className="rounded bg-amber-500/25 px-2 py-0.5 font-bold text-[var(--pr-accent-gold)]">
                            🐣 {(activeLastNewDayReport.readyToHatchEggIds ?? []).length}{' '}
                            Uova pronte alla schiusa!
                          </span>
                        )}
                        {activeLastNewDayReport.honeyGatherPokedollars > 0 && (
                          <span className="font-mono-num rounded bg-amber-500/15 px-2 py-0.5 font-semibold text-[var(--pr-accent-gold)]">
                            🍯 Mielincetta: +₽
                            {activeLastNewDayReport.honeyGatherPokedollars.toLocaleString(
                              'it-IT',
                            )}
                          </span>
                        )}
                        {daycareTotalPa > 0 && (
                          <span className="font-mono-num rounded bg-sky-500/20 px-2 py-0.5 font-semibold text-[var(--pr-accent-sky)]">
                            🏫 Pensione: +{daycareTotalPa} PA
                          </span>
                        )}
                      </div>
                    </div>

                    {(activeLastNewDayReport.summaryLinesIt ?? []).length > 0 && (
                      <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-[var(--pr-text)]">
                        {(activeLastNewDayReport.summaryLinesIt ?? []).map((line, idx) => (
                          <li key={`tick-sum-${idx}`}>{line}</li>
                        ))}
                      </ul>
                    )}

                    {(activeLastNewDayReport.pickupFinds ?? []).length > 0 && (
                      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-emerald)]">
                        <strong>🎒 Raccolta:</strong>{' '}
                        {(activeLastNewDayReport.pickupFinds ?? [])
                          .map(
                            (f) =>
                              `${f.pokemonName} → +${f.quantity}× ${data.itemsMap[f.itemId]?.nameIt ?? f.itemId}`,
                          )
                          .join(' • ')}
                      </div>
                    )}

                    {(activeLastNewDayReport.warningsIt ?? []).length > 0 && (
                      <div className="space-y-0.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-[11px] text-[var(--pr-accent-gold)]">
                        {(activeLastNewDayReport.warningsIt ?? []).map((w, idx) => (
                          <div key={`tick-warn-${idx}`}>⚠️ {w}</div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </section>
              </div>
            )}

            {sceneSubTab === 'extended' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-scene-panel-extended`}
                aria-labelledby={`${tabIdPrefix}-scene-tab-extended`}
                className="space-y-4"
              >
      {/* Blocco 3.0-J (C): Controllo Prove Estese di Gruppo Live */}
      <section
        aria-label="Prove Estese di Gruppo"
        className="pr-card space-y-3 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <D6SuccessIcon
              size={17}
              className="text-[var(--pr-accent-sky)]"
            />
            <h2 className="font-display text-base font-bold text-[var(--pr-text)]">
              Prove Estese di Gruppo {isLive ? 'Live' : '(Locale)'}
            </h2>
            {activeExtendedCheck && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  activeExtendedCheck.status === 'succeeded'
                    ? 'bg-emerald-500/15 text-[var(--pr-accent-emerald)]'
                    : activeExtendedCheck.status === 'failed'
                      ? 'bg-rose-500/15 text-[var(--pr-accent-crimson)]'
                      : 'bg-sky-500/15 text-[var(--pr-accent-sky)]'
                }`}
              >
                {activeExtendedCheck.status === 'succeeded'
                  ? 'Riuscita'
                  : activeExtendedCheck.status === 'failed'
                    ? 'Fallita'
                    : 'In corso'}
              </span>
            )}
          </div>
          <button
            type="button"
            aria-expanded={extCheckPanelOpen}
            onClick={() => setExtCheckPanelOpen((v) => !v)}
            className="pr-btn-secondary px-2.5 py-1 text-xs"
          >
            {extCheckPanelOpen ? 'Nascondi' : 'Espandi'}
          </button>
        </div>

        {extCheckPanelOpen && (
          !activeExtendedCheck ? (
            <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3.5 text-xs">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <input
                  type="text"
                  value={extTitle}
                  onChange={(e) => setExtTitle(e.target.value)}
                  placeholder="Titolo prova (es. Attraversare la Bufera)"
                  aria-label="Titolo Prova Estesa"
                  className="sm:col-span-2 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                />
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]">
                  <span className="shrink-0">Target successi:</span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={extTargetSuccesses}
                    onChange={(e) =>
                      setExtTargetSuccesses(
                        Math.max(1, Math.min(99, Math.trunc(Number(e.target.value) || 6))),
                      )
                    }
                    aria-label="Target successi Prova Estesa"
                    className="font-mono-num w-16 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1.5 text-xs text-[var(--pr-text)]"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]">
                  <span className="shrink-0">Limite round:</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={extMaxRounds}
                    onChange={(e) => setExtMaxRounds(e.target.value)}
                    onBlur={() => {
                      const trimmed = extMaxRounds.trim();
                      if (!trimmed) return;
                      const n = Number.parseInt(trimmed, 10);
                      if (!Number.isFinite(n) || n <= 0) {
                        setExtMaxRounds('');
                      } else {
                        setExtMaxRounds(String(Math.max(1, Math.min(50, n))));
                      }
                    }}
                    placeholder="Opz."
                    aria-label="Limite round Prova Estesa"
                    className="font-mono-num w-16 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                  />
                </label>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <input
                  type="text"
                  value={extDescription}
                  onChange={(e) => setExtDescription(e.target.value)}
                  placeholder="Descrizione breve (opz.)"
                  aria-label="Descrizione Prova Estesa"
                  className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                />
                <input
                  type="text"
                  value={extSuggestedAttr}
                  onChange={(e) => setExtSuggestedAttr(e.target.value)}
                  placeholder="Attributo suggerito (opz. es. Intuito)"
                  aria-label="Attributo suggerito Prova Estesa"
                  className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                />
                <input
                  type="text"
                  value={extSuggestedSkill}
                  onChange={(e) => setExtSuggestedSkill(e.target.value)}
                  placeholder="Abilità suggerita (opz. es. Sopravvivenza)"
                  aria-label="Abilità suggerita Prova Estesa"
                  className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={isActionBusy('ext-start')}
                  onClick={() => void handleStartExtendedCheck()}
                  className="rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  🏁 Avvia Prova Estesa
                </button>
              </div>
            </div>
          ) : (() => {
            const pct = Math.min(
              100,
              Math.round(
                (activeExtendedCheck.currentSuccesses /
                  Math.max(1, activeExtendedCheck.targetSuccesses)) *
                  100,
              ),
            );
            return (
              <div className="space-y-3 rounded-xl border border-sky-500/35 bg-[var(--pr-surface-inset)] p-3.5 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-[var(--pr-text)]">
                      {activeExtendedCheck.title}
                    </div>
                    {activeExtendedCheck.description && (
                      <p className="text-xs text-[var(--pr-text-muted)]">
                        {activeExtendedCheck.description}
                      </p>
                    )}
                    {(activeExtendedCheck.suggestedAttribute ||
                      activeExtendedCheck.suggestedSkill) && (
                      <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-[var(--pr-accent-sky)]">
                        {activeExtendedCheck.suggestedAttribute && (
                          <span className="rounded bg-sky-500/15 px-1.5 py-0.5">
                            Attributo: {activeExtendedCheck.suggestedAttribute}
                          </span>
                        )}
                        {activeExtendedCheck.suggestedSkill && (
                          <span className="rounded bg-sky-500/15 px-1.5 py-0.5">
                            Abilità: {activeExtendedCheck.suggestedSkill}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <div className="font-mono-num flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded bg-[var(--pr-surface)] px-2 py-1 font-bold text-[var(--pr-accent-gold)]">
                      Round {activeExtendedCheck.currentRound}
                      {activeExtendedCheck.maxRounds
                        ? ` / ${activeExtendedCheck.maxRounds}`
                        : ''}
                    </span>
                    <span className="rounded bg-sky-500/20 px-2 py-1 font-extrabold text-[var(--pr-accent-sky)]">
                      {activeExtendedCheck.currentSuccesses} /{' '}
                      {activeExtendedCheck.targetSuccesses} successi
                    </span>
                  </div>
                </div>

                {/* Barra progressi */}
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--pr-surface-alt)]">
                  <div
                    className={`h-full transition-all ${
                      activeExtendedCheck.status === 'failed'
                        ? 'bg-red-500'
                        : activeExtendedCheck.status === 'succeeded'
                          ? 'bg-emerald-400'
                          : 'bg-sky-400'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {/* Pulsanti Master */}
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={
                      activeExtendedCheck.status !== 'active' ||
                      isActionBusy('ext-round')
                    }
                    onClick={() => void handleAdvanceExtendedCheckRound()}
                    className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-sky-500/25 disabled:opacity-40"
                  >
                    +1 Round
                  </button>
                  <button
                    type="button"
                    disabled={
                      activeExtendedCheck.status === 'succeeded' ||
                      isActionBusy('ext-close')
                    }
                    onClick={() => void handleCloseExtendedCheck('succeeded')}
                    className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-emerald)] hover:bg-emerald-500/25 disabled:opacity-40"
                  >
                    Segna Riuscita
                  </button>
                  <button
                    type="button"
                    disabled={
                      activeExtendedCheck.status === 'failed' ||
                      isActionBusy('ext-close')
                    }
                    onClick={() => void handleCloseExtendedCheck('failed')}
                    className="rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-crimson)] hover:bg-red-500/25 disabled:opacity-40"
                  >
                    Segna Fallita
                  </button>
                  <button
                    type="button"
                    disabled={isActionBusy('ext-clear')}
                    onClick={() => void handleClearExtendedCheck()}
                    className="ml-auto rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-40"
                  >
                    Rimuovi Prova
                  </button>
                </div>

                {/* Elenco contributi ricevuti */}
                {(activeExtendedCheck.contributions ?? []).length > 0 ? (
                  <div className="space-y-1 border-t border-[var(--pr-border)] pt-2">
                    <div className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                      Contributi ricevuti ({(activeExtendedCheck.contributions ?? []).length}):
                    </div>
                    <ul className="max-h-40 space-y-1 overflow-y-auto pr-1">
                      {(activeExtendedCheck.contributions ?? []).map((c) => (
                        <li
                          key={c.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1 text-[11px]"
                        >
                          <span className="text-[var(--pr-text)]">
                            <strong>{c.actorName}</strong>{' '}
                            <span className="text-[var(--pr-text-muted)]">({c.playerName})</span>
                            {c.note ? ` — ${c.note}` : ''}
                          </span>
                          <span className="font-mono-num font-bold text-[var(--pr-accent-emerald)]">
                            +{c.successes} succ. ({c.diceRolled}d6 • R{c.round})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-[11px] text-[var(--pr-text-subtle)]">
                    Nessun contributo ancora inviato dai giocatori.
                  </p>
                )}
              </div>
            );
          })()
        )}
      </section>
              </div>
            )}

            {sceneSubTab === 'journal' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-scene-panel-journal`}
                aria-labelledby={`${tabIdPrefix}-scene-tab-journal`}
                className="space-y-4"
              >
      {/* Blocco 3.0-J (D): Diario & Bacheca di Sessione Condivisa */}
      <section
        aria-label="Diario e Bacheca di Sessione"
        className="space-y-4 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              <BookOpen className="h-4 w-4 text-[var(--pr-accent-emerald)]" aria-hidden="true" />
              <span>📖 Diario &amp; Bacheca di Sessione</span>
            </h2>
            <p className="text-xs text-[var(--pr-text-muted)]">
              Luogo attuale, obiettivi attivi e note di campagna condivise con il tavolo.
            </p>
          </div>
          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-[var(--pr-accent-emerald)]">
            {isLive
              ? '👁️ Visibile a tutti i giocatori in Stanza Live'
              : '💾 Salvato nella sessione locale'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* 1. Riepilogo / Luogo Attuale Fissato */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="master-journal-pinned"
                className="font-bold text-[var(--pr-text)]"
              >
                Riepilogo / Luogo Attuale Fissato
              </label>
              {pinnedDraft !== null &&
                pinnedDraft !== activeCampaignJournal.pinnedSummary && (
                  <span className="text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                    Modifiche non salvate
                  </span>
                )}
            </div>
            <textarea
              id="master-journal-pinned"
              rows={3}
              value={effectivePinnedSummary}
              onChange={(e) => setPinnedDraft(e.target.value)}
              placeholder="Es. Accampamento fuori da Plumbeopoli — domani sfida in Palestra contro Brock..."
              className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-2.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
            />
            <div className="flex justify-end">
              <button
                type="button"
                disabled={isActionBusy('journal-pinned')}
                onClick={() => void handleSavePinnedSummary()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Salva Bacheca</span>
              </button>
            </div>
          </div>

          {/* 2. Obiettivi Attivi */}
          <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3.5 text-xs">
            <div className="font-bold text-[var(--pr-text)]">
              Obiettivi Attivi ({activeCampaignJournal.objectives.length})
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={newObjectiveText}
                onChange={(e) => setNewObjectiveText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddObjective();
                  }
                }}
                placeholder="Nuovo obiettivo di sessione..."
                aria-label="Nuovo obiettivo"
                className="min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
              />
              <button
                type="button"
                disabled={isActionBusy('journal-obj-add')}
                onClick={() => void handleAddObjective()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-500/20 px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-sky-500/30 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Aggiungi obiettivo</span>
              </button>
            </div>
            {activeCampaignJournal.objectives.length === 0 ? (
              <p className="text-[11px] text-[var(--pr-text-subtle)]">
                Nessun obiettivo attivo al momento.
              </p>
            ) : (
              <ul className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {activeCampaignJournal.objectives.map((obj) => (
                  <li
                    key={obj.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        disabled={isActionBusy(`journal-obj-toggle:${obj.id}`)}
                        checked={obj.completed}
                        onChange={() => void handleToggleObjective(obj.id)}
                        className="h-3.5 w-3.5 rounded accent-emerald-400"
                      />
                      <span
                        className={`truncate ${
                          obj.completed
                            ? 'text-[var(--pr-text-subtle)] line-through'
                            : 'text-[var(--pr-text)]'
                        }`}
                      >
                        {obj.text}
                      </span>
                    </label>
                    <button
                      type="button"
                      disabled={isActionBusy(`journal-obj-del:${obj.id}`)}
                      aria-label={`Rimuovi obiettivo ${obj.text}`}
                      onClick={() => void handleRemoveObjective(obj.id)}
                      className="rounded p-0.5 text-[var(--pr-text-muted)] hover:bg-red-500/20 hover:text-[var(--pr-accent-crimson)] disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* 3. Voci del Diario */}
        <div className="space-y-3 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3.5 text-xs">
          <div className="font-bold text-[var(--pr-text)]">
            Voci del Diario ({activeCampaignJournal.entries.length})
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
            <input
              type="text"
              value={newEntryTitle}
              onChange={(e) => setNewEntryTitle(e.target.value)}
              placeholder="Titolo nuova voce (es. Incontro col Prof. Oak)"
              aria-label="Titolo voce diario"
              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
            />
            <select
              aria-label="Categoria voce diario"
              value={newEntryCategory}
              onChange={(e) =>
                setNewEntryCategory(
                  e.target.value as CampaignJournalEntry['category'],
                )
              }
              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
            >
              <option value="note">Nota</option>
              <option value="recap">Recap</option>
              <option value="npc">PNG</option>
              <option value="location">Luogo</option>
              <option value="quest">Quest</option>
            </select>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <textarea
              rows={2}
              value={newEntryBody}
              onChange={(e) => setNewEntryBody(e.target.value)}
              placeholder="Testo della voce..."
              aria-label="Testo voce diario"
              className="min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] p-2 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
            />
            <button
              type="button"
              disabled={isActionBusy('journal-entry-add')}
              onClick={() => void handleAddJournalEntry()}
              className="inline-flex shrink-0 items-center justify-center gap-1 self-end rounded-lg bg-amber-500 px-3 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Nuova voce</span>
            </button>
          </div>

          {activeCampaignJournal.entries.length > 0 && (
            <ul className="max-h-60 space-y-2 overflow-y-auto pr-1">
              {activeCampaignJournal.entries.map((entry) => {
                const catLabel: Record<CampaignJournalEntry['category'], string> = {
                  note: 'Nota',
                  recap: 'Recap',
                  npc: 'PNG',
                  location: 'Luogo',
                  quest: 'Quest',
                };
                return (
                  <li
                    key={entry.id}
                    className="space-y-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--pr-accent-gold)]">
                          {catLabel[entry.category] ?? entry.category}
                        </span>
                        <span className="font-bold text-[var(--pr-text)]">
                          {entry.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-[10px] text-[var(--pr-text-subtle)]">
                          {new Date(entry.updatedAt).toLocaleDateString('it-IT')}
                        </span>
                        <button
                          type="button"
                          disabled={isActionBusy(`journal-entry-del:${entry.id}`)}
                          aria-label={`Elimina voce ${entry.title}`}
                          onClick={() => void handleRemoveJournalEntry(entry.id)}
                          className="rounded p-1 text-[var(--pr-text-muted)] hover:bg-red-500/20 hover:text-[var(--pr-accent-crimson)] disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    {entry.body && (
                      <p className="whitespace-pre-wrap text-[11px] text-[var(--pr-text-muted)]">
                        {entry.body}
                      </p>
                    )}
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
        )}
      </div>

      {/* ===================================================================== */}
      {/* TENDINA 2: Pokémon Selvatici & Habitat                                */}
      {/* ===================================================================== */}
      <div
        ref={(el) => {
          accordionRefs.current.wild = el;
        }}
        className={`pr-card-editorial transition-all ${
          highlightedAccordion === 'wild'
            ? 'ring-2 ring-[var(--pr-accent-gold)] ring-offset-2 ring-offset-[var(--pr-bg)]'
            : ''
        }`}
      >
        <button
          type="button"
          aria-expanded={openAccordions.wild}
          onClick={() => toggleAccordion('wild')}
          className="pr-sheet-header w-full flex-wrap px-4 py-3.5 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--pr-accent-emerald)]/45 bg-[var(--pr-surface)] text-[var(--pr-accent-emerald)]"
              aria-hidden="true"
            >
              <PokeballIcon size={19} />
            </span>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[var(--pr-text)] sm:text-base">
                Pokémon Selvatici &amp; Habitat
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px] font-normal text-[var(--pr-text-muted)]">
                <span className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-medium text-[var(--pr-accent-emerald)]">
                  <span className="font-mono-num font-bold">
                    {activeWildRoster.length}
                  </span>{' '}
                  salvati • <span className="font-mono-num font-bold">8</span> habitat
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1 font-sans text-xs font-semibold text-[var(--pr-text)]">
            <span>{openAccordions.wild ? 'Chiudi' : 'Apri'}</span>
            <ChevronDown
              className={`h-4 w-4 text-[var(--pr-accent-emerald)] transition-transform duration-200 ${
                openAccordions.wild ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {openAccordions.wild && (
          <div className="space-y-4 bg-[var(--pr-surface-inset)]/45 p-3.5 sm:p-4">
            <div
              role="tablist"
              aria-label="Sotto-sezioni Pokémon Selvatici e Habitat"
              className="flex flex-wrap gap-2"
            >
              {(
                [
                  ['manual', 'Generatore Manuale'],
                  ['habitat', 'Habitat & Orde'],
                  ['saved', `Selvatici Salvati (${activeWildRoster.length})`],
                ] as const
              ).map(([tabId, label]) => {
                const selected = wildSubTab === tabId;
                return (
                  <button
                    key={tabId}
                    id={`${tabIdPrefix}-wild-tab-${tabId}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`${tabIdPrefix}-wild-panel-${tabId}`}
                    tabIndex={selected ? 0 : -1}
                    onKeyDown={(e) =>
                      handleTabListKeyDown(
                        e,
                        'wild',
                        ['manual', 'habitat', 'saved'] as const,
                        tabId,
                        setWildSubTab,
                      )
                    }
                    onClick={() => setWildSubTab(tabId)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                      selected
                        ? 'border-[var(--pr-accent-emerald)] bg-emerald-500/15 text-[var(--pr-accent-emerald)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {wildSubTab === 'manual' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-wild-panel-manual`}
                aria-labelledby={`${tabIdPrefix}-wild-tab-manual`}
                className="space-y-4"
              >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Generator Form */}
        <form
          onSubmit={handleGenerate}
          className="space-y-4 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-5 lg:col-span-5"
        >
          <div className="flex items-center gap-2 border-b border-[var(--pr-border)] pb-3">
            <Crown className="h-5 w-5 text-[var(--pr-accent-gold)]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[var(--pr-text)]">
              Parametri Selvatico
            </h2>
          </div>

          <SpeciesPicker
            pokedex={data.pokedex}
            typeChart={data.typeChart}
            selectedSpeciesId={speciesId}
            onSelect={(sp) => {
              setSpeciesId(sp.id);
              setRank(sp.suggestedRank);
            }}
            idPrefix="master-species"
            label="Specie Pokémon Selvatico"
          />

          <div>
            <label
              htmlFor="master-rank"
              className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
            >
              Rango
            </label>
            <select
              id="master-rank"
              value={rank}
              onChange={(e) => setRank(e.target.value as RankId)}
              className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-2 text-sm text-[var(--pr-text)]"
            >
              {RANK_ORDER.map((r) => {
                const cfg = RANK_CONFIGS[r] ?? RANK_CONFIGS.starter;
                return (
                  <option key={r} value={r}>
                    {cfg.nameIt} (+{cfg.attributePoints} Attr, +{cfg.skillPoints}{' '}
                    Abilità • Cattura: {cfg.catchRequired} succ.)
                  </option>
                );
              })}
            </select>
          </div>

          <div>
            <label
              htmlFor="master-archetype"
              className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
            >
              Distribuzione Punti (Archetipo)
            </label>
            <select
              id="master-archetype"
              value={archetype}
              onChange={(e) => setArchetype(e.target.value as WildArchetype)}
              className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-2 text-sm text-[var(--pr-text)]"
            >
              {ARCHETYPE_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="master-nickname"
              className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
            >
              Nome Incontro (opzionale)
            </label>
            <input
              id="master-nickname"
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder={`${data.speciesMap[speciesId]?.name ?? 'Pokémon'} Selvatico`}
              className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-2 text-sm text-[var(--pr-text)]"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[var(--pr-text)]">
            <input
              type="checkbox"
              checked={isAlpha}
              onChange={(e) => {
                const checked = e.target.checked;
                setIsAlpha(checked);
                setPreview((prev) => {
                  if (!prev) return null;
                  const sp = data.speciesMap[prev.speciesId];
                  const next = { ...prev, isAlpha: checked };
                  if (!sp) return next;
                  const stats = calculateDerivedStats(
                    next,
                    sp,
                    activeDefenseMode,
                  );
                  return {
                    ...next,
                    currentHp: stats.maxHp,
                    currentWill: stats.maxWill,
                  };
                });
              }}
              className="h-4 w-4 rounded accent-amber-400"
            />
            <span>Pokémon Alfa (+2 PS Base, pag. 101)</span>
          </label>

          <div>
            <label
              htmlFor="wild-special-tag"
              className="mb-1 block text-xs font-medium text-[var(--pr-text-muted)]"
            >
              Flag Master (Boss / Ombra / Non Catturabile)
            </label>
            <select
              id="wild-special-tag"
              value={specialWildTag}
              onChange={(e) => {
                const tag = e.target.value as
                  | 'none'
                  | 'boss'
                  | 'shadow'
                  | 'uncatchable';
                setSpecialWildTag(tag);
                setPreview((prev) =>
                  prev ? { ...prev, specialWildTag: tag } : null,
                );
              }}
              className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-3 py-2 text-xs text-[var(--pr-text)]"
            >
              <option value="none">Selvatico Standard</option>
              <option value="boss">Boss (+2 Difficoltà Cattura)</option>
              <option value="shadow">Ombra / Shadow (+2 Difficoltà Cattura)</option>
              <option value="uncatchable">Non Catturabile (Bloccato)</option>
            </select>
          </div>

          <button
            type="submit"
            disabled={!data.speciesMap[speciesId]}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--pr-accent-crimson)] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--pr-accent-crimson-hover)] disabled:opacity-50"
          >
            <Dices className="h-4 w-4" aria-hidden="true" />
            <span>Genera Pokémon Selvatico</span>
          </button>
        </form>

        {/* Preview Panel */}
        {!preview || !previewSpecies || !previewDerived ? (
          <section
            aria-label="Anteprima Pokémon generato"
            className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-6 text-center text-xs text-[var(--pr-text-muted)] lg:col-span-7"
          >
            <PokeballIcon size={24} className="text-[var(--pr-text-subtle)]" />
            <p className="font-semibold text-[var(--pr-text)]">
              {data.pokedex.length === 0
                ? 'Pokédex vuoto: nessuna specie disponibile per generare un selvatico.'
                : 'Seleziona una specie e premi "Genera Pokémon Selvatico".'}
            </p>
          </section>
        ) : (
          <section
            aria-label="Anteprima Pokémon generato"
            className="space-y-4 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-5 lg:col-span-7"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--pr-border)] pb-4">
              <div className="flex min-w-0 items-center gap-3">
                <PokemonSprite
                  species={previewSpecies}
                  typeChart={data.typeChart}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display truncate text-xl font-bold text-[var(--pr-text)]">
                      {preview.nickname}
                    </h2>
                    {preview.isAlpha && (
                      <span className="rounded bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-[var(--pr-accent-gold)]">
                        ALFA
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    {previewSpecies.types.map((t) => (
                      <TypeBadge
                        key={t}
                        type={t}
                        typeChart={data.typeChart}
                        size="sm"
                      />
                    ))}
                    <RankBadge rank={preview.rank} showTier />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleGenerate()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3 py-2 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Rigenera</span>
                </button>

                <button
                  type="button"
                  disabled={isActionBusy(`wild-save:${preview.instanceId}`)}
                  onClick={() => void handleSaveWild(preview)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-3 py-2 text-xs font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-50"
                >
                  <BookmarkPlus className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]" aria-hidden="true" />
                  <span>Salva</span>
                </button>

                <button
                  type="button"
                  disabled={isActionBusy(`wild-arena:${preview.instanceId}`)}
                  onClick={() => void handleSendWildToArena(preview)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  <Swords className="h-4 w-4" aria-hidden="true" />
                  <span>Invia nell&apos;Arena come Nemico</span>
                </button>
              </div>
            </div>

            {savedNotice && (
              <p className="text-xs font-medium text-[var(--pr-accent-emerald)]">
                {savedNotice}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="pr-panel-inset px-3 py-2">
                <div className="flex items-center gap-1 text-[11px] text-[var(--pr-text-muted)]">
                  <HpHeartIcon
                    size={12}
                    className="text-[var(--pr-accent-crimson)]"
                  />
                  <span>PS Max</span>
                </div>
                <div className="font-mono-num text-base font-bold text-[var(--pr-text)]">
                  {previewDerived.maxHp}
                </div>
              </div>
              <div className="pr-panel-inset px-3 py-2">
                <div className="text-[11px] text-[var(--pr-text-muted)]">
                  Dif / D.Sp
                </div>
                <div className="font-mono-num text-base font-bold text-[var(--pr-text)]">
                  {previewDerived.baseDefense} / {previewDerived.baseSpDefense}
                </div>
              </div>
              <div className="pr-panel-inset px-3 py-2">
                <div className="text-[11px] text-[var(--pr-text-muted)]">
                  Iniz / Schivata
                </div>
                <div className="font-mono-num text-base font-bold text-[var(--pr-text)]">
                  {previewDerived.baseInitiative} / {previewDerived.evasionPool}d6
                </div>
              </div>
              <div className="pr-panel-inset px-3 py-2">
                <div className="flex items-center gap-1 text-[11px] text-[var(--pr-text-muted)]">
                  <PokeballIcon
                    size={12}
                    className="text-[var(--pr-accent-gold)]"
                  />
                  <span>Cattura Richiesta</span>
                </div>
                <div className="font-mono-num text-base font-bold text-[var(--pr-accent-gold)]">
                  {(RANK_CONFIGS[preview.rank] ?? RANK_CONFIGS.starter)
                    .catchRequired}{' '}
                  succ.
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-2.5 text-xs">
                <label
                  htmlFor="master-preview-ability"
                  className="mb-1 block font-semibold text-[var(--pr-text-muted)]"
                >
                  Abilità (modificabile)
                </label>
                <select
                  id="master-preview-ability"
                  value={preview.abilityId}
                  onChange={(e) =>
                    setPreview((p) =>
                      p ? { ...p, abilityId: e.target.value } : null,
                    )
                  }
                  className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                >
                  {previewSpecies.abilities.map((abId) => (
                    <option key={abId} value={abId}>
                      {data.abilitiesMap[abId]?.nameIt ?? abId}
                    </option>
                  ))}
                </select>
              </div>
              <div className="rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-2.5 text-xs">
                <label
                  htmlFor="master-preview-held"
                  className="mb-1 block font-semibold text-[var(--pr-text-muted)]"
                >
                  Strumento Tenuto (opzionale)
                </label>
                <select
                  id="master-preview-held"
                  value={preview.heldItem ?? ''}
                  onChange={(e) =>
                    setPreview((p) =>
                      p
                        ? {
                            ...p,
                            heldItem: e.target.value || undefined,
                          }
                        : null,
                    )
                  }
                  className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                >
                  <option value="">— Nessuno —</option>
                  {data.items
                    .filter((it) => it.category === 'held')
                    .map((it) => (
                      <option key={it.id} value={it.id}>
                        {it.nameIt}
                      </option>
                    ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                  Attributi (modificabili a mano)
                </h3>
                {PHYSICAL_ATTRS.map(({ key, label }) => {
                  const cap = getEffectiveAttributeMax(
                    previewSpecies,
                    preview.rank,
                    key,
                  );
                  const minVal = previewSpecies.attributes?.[key]?.min ?? 1;
                  const curVal = preview.attributes?.[key] ?? minVal;
                  return (
                    <DotTrack
                      key={key}
                      label={label}
                      value={curVal}
                      min={minVal}
                      max={cap}
                      onDecrement={() =>
                        setPreview((p) => {
                          if (!p) return null;
                          const next: PokemonInstance = {
                            ...p,
                            attributes: {
                              ...(p.attributes ?? {}),
                              [key]: Math.max(
                                minVal,
                                (p.attributes?.[key] ?? minVal) - 1,
                              ),
                            },
                          };
                          const stats = calculateDerivedStats(
                            next,
                            previewSpecies,
                            activeDefenseMode,
                          );
                          return {
                            ...next,
                            currentHp: stats.maxHp,
                            currentWill: stats.maxWill,
                          };
                        })
                      }
                      onIncrement={() =>
                        setPreview((p) => {
                          if (!p) return null;
                          const next: PokemonInstance = {
                            ...p,
                            attributes: {
                              ...(p.attributes ?? {}),
                              [key]: Math.min(
                                cap,
                                (p.attributes?.[key] ?? minVal) + 1,
                              ),
                            },
                          };
                          const stats = calculateDerivedStats(
                            next,
                            previewSpecies,
                            activeDefenseMode,
                          );
                          return {
                            ...next,
                            currentHp: stats.maxHp,
                            currentWill: stats.maxWill,
                          };
                        })
                      }
                    />
                  );
                })}
              </div>

              <div className="space-y-3">
                <div>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                    Abilità Principali
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      Object.entries(preview.skills ?? {}) as Array<
                        [PokemonSkillKey, number]
                      >
                    )
                      .filter(([, val]) => val > 0)
                      .map(([k, val]) => (
                        <span
                          key={k}
                          className="font-mono-num rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2.5 py-1 text-xs text-[var(--pr-text)]"
                        >
                          {SKILL_LABELS[k]}: <strong>{val}</strong>
                        </span>
                      ))}
                  </div>
                </div>

                <div>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--pr-text-muted)]">
                    Mosse ({(preview.knownMoveIds ?? []).length})
                  </h3>
                  <div className="space-y-1.5">
                    {(preview.knownMoveIds ?? []).map((mId) => {
                      const m = data.movesMap[mId];
                      if (!m) return null;
                      return (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-3 py-1.5 text-xs"
                        >
                          <span className="font-semibold text-[var(--pr-text)]">
                            {m.nameIt}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <TypeBadge
                              type={m.type}
                              typeChart={data.typeChart}
                              size="sm"
                            />
                            {m.power > 0 && (
                              <span className="font-mono-num text-[var(--pr-text-muted)]">
                                Pot {m.power}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
              </div>
            )}

            {wildSubTab === 'habitat' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-wild-panel-habitat`}
                aria-labelledby={`${tabIdPrefix}-wild-tab-habitat`}
                className="space-y-4"
              >
        {/* Generatore 8 Habitat & Orde */}
        <section className="pr-card space-y-3 p-4">
          <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
            <PokeballIcon
              size={16}
              className="text-[var(--pr-accent-emerald)]"
            />
            <span>Incontri per 8 Habitat (p. 610) &amp; Orde (2–5)</span>
          </h2>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <select
              aria-label="Habitat Incontro"
              value={selectedHabitat}
              onChange={(e) => setSelectedHabitat(e.target.value as HabitatId)}
              className="pr-input text-xs"
            >
              {(Object.keys(HABITAT_CONFIGS) as HabitatId[]).map((hid) => (
                <option key={hid} value={hid}>
                  {HABITAT_CONFIGS[hid].nameIt}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={data.pokedex.length === 0}
              onClick={() => {
                if (data.pokedex.length === 0) {
                  showMasterToast(
                    'Pokédex vuoto: impossibile generare un incontro.',
                    'error',
                  );
                  return;
                }
                const enc = generateHabitatEncounter(
                  selectedHabitat,
                  rank,
                  data.pokedex,
                  data.movesMap,
                  activeDefenseMode,
                );
                setSpeciesId(enc.species.id);
                setPreview(enc.pokemon);
                setIsAlpha(Boolean(enc.pokemon.isAlpha));
                setSpecialWildTag(enc.pokemon.specialWildTag ?? 'none');
                setSavedNotice(null);
                setWildSubTab('manual');
                showMasterToast(
                  `🌿 Incontro in ${enc.habitat.nameIt}: apparso ${enc.species.name} (${(RANK_CONFIGS[rank] ?? RANK_CONFIGS.starter).nameIt})!`,
                );
              }}
              className="inline-flex items-center justify-center gap-1.5 rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-emerald)]/45 bg-emerald-500/15 px-3 py-2 text-xs font-bold text-[var(--pr-accent-emerald)] transition-colors hover:bg-emerald-500/25 disabled:opacity-50"
            >
              <PokeballIcon size={14} />
              <span>Genera Incontro Habitat</span>
            </button>
          </div>
          <p className="text-[11px] text-[var(--pr-text-muted)]">
            {HABITAT_CONFIGS[selectedHabitat].descriptionIt}
          </p>

          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--pr-border)] pt-3">
            <span className="text-xs font-semibold text-[var(--pr-text-muted)]">
              Genera Orda di {data.speciesMap[speciesId]?.name ?? 'Pokémon'}:
            </span>
            <select
              aria-label="Numero Pokémon Orda"
              value={hordeCount}
              onChange={(e) => setHordeCount(Number(e.target.value))}
              className="pr-input !w-auto px-2 py-1 text-xs"
            >
              {[2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} Pokémon
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!data.speciesMap[speciesId] || isActionBusy('horde-save')}
              onClick={() => {
                const sp = data.speciesMap[speciesId];
                if (!sp) return;
                void runBusyAction('horde-save', async () => {
                  const horde = generateHordeEncounter(
                    sp,
                    rank,
                    hordeCount,
                    data.movesMap,
                    activeDefenseMode,
                  );
                  const saved = await saveWildBatch(horde);
                  if (!saved) return;
                  showMasterToast(
                    `🐾 Orda di ${horde.length}× ${sp.name} aggiunta agli Incontri!`,
                  );
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-crimson)]/45 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-crimson)] transition-colors hover:bg-rose-500/25 disabled:opacity-50"
            >
              <PokeballIcon size={13} />
              <span>Aggiungi Orda agli Incontri</span>
            </button>
            <button
              type="button"
              disabled={!data.speciesMap[speciesId] || isActionBusy('horde-deploy')}
              onClick={() => {
                const sp = data.speciesMap[speciesId];
                if (!sp) return;
                void runBusyAction('horde-deploy', async () => {
                  const horde = generateHordeEncounter(
                    sp,
                    rank,
                    hordeCount,
                    data.movesMap,
                    activeDefenseMode,
                  );
                  const saved = await saveWildBatch(horde);
                  if (!saved) return;
                  await deployMultiFormationToArena({
                    foePokemons: horde,
                    battleFormat: horde.length >= 3 ? 'horde' : '2v2',
                  });
                });
              }}
              className="pr-btn-primary px-3 py-1.5 text-xs disabled:opacity-50"
            >
              <Swords className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Salva &amp; Schiera Orda in Arena ({hordeCount})</span>
            </button>
          </div>
        </section>
              </div>
            )}

            {wildSubTab === 'saved' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-wild-panel-saved`}
                aria-labelledby={`${tabIdPrefix}-wild-tab-saved`}
                className="space-y-4"
              >
      {/* Saved Wild Encounters */}
      <section
        aria-label="Incontri selvatici salvati"
        className="pr-card space-y-3 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
            <PokeballIcon
              size={16}
              className="text-[var(--pr-accent-emerald)]"
            />
            <span>
              {isLive
                ? `Selvatici nella Stanza (${activeWildRoster.length})`
                : `Incontri Selvatici in Sessione (${activeWildRoster.length})`}
            </span>
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {!isLive && livingParticipantPokemonCount >= 2 && (
              <button
                type="button"
                disabled={isActionBusy('deploy-two-allies')}
                onClick={() => void deployTwoAlliesToArena()}
                className="pr-btn-secondary px-2.5 py-1 text-xs disabled:opacity-50"
              >
                <PokeballIcon
                  size={13}
                  className="text-[var(--pr-accent-sky)]"
                />
                <span>Schiera 2 Alleati (2v2)</span>
              </button>
            )}
            {livingWildRoster.length >= 2 && (
              <button
                type="button"
                disabled={isActionBusy('saved-horde-deploy')}
                onClick={() => {
                  const batch = livingWildRoster.slice(0, 5);
                  void runBusyAction('saved-horde-deploy', async () => {
                    await deployMultiFormationToArena({
                      foePokemons: batch,
                      battleFormat: batch.length >= 3 ? 'horde' : '2v2',
                    });
                  });
                }}
                className="pr-btn-primary px-2.5 py-1 text-xs disabled:opacity-50"
              >
                <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Schiera Selvatici come Orda (
                  {Math.min(livingWildRoster.length, 5)})
                </span>
              </button>
            )}
          </div>
        </div>

        {activeWildRoster.length === 0 ? (
          <p className="text-xs text-[var(--pr-text-muted)]">
            Nessun Pokémon selvatico salvato. Genera un Pokémon qui sopra e
            invialo in Arena o salvalo.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {activeWildRoster.map((wild) => {
              const sp = data.speciesMap[wild.speciesId];
              if (!sp) {
                return (
                  <div
                    key={wild.instanceId}
                    className="pr-panel-inset flex flex-col justify-between gap-3 border border-[var(--pr-accent-crimson)]/40 p-3.5"
                  >
                    <div className="space-y-1">
                      <div className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                        {wild.nickname}
                      </div>
                      <p className="text-xs font-medium text-[var(--pr-accent-crimson)]">
                        Specie mancante nel Pokédex ({wild.speciesId}).
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <RankBadge rank={wild.rank} />
                      <button
                        type="button"
                        onClick={() => handleDeleteWild(wild.instanceId)}
                        aria-label={`Elimina ${wild.nickname}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-xs font-semibold text-[var(--pr-accent-crimson)] hover:bg-red-500/20"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Elimina</span>
                      </button>
                    </div>
                  </div>
                );
              }
              const stats = calculateDerivedStats(wild, sp, activeDefenseMode);
              const hpPct =
                stats.maxHp > 0
                  ? Math.max(0, Math.min(100, (wild.currentHp / stats.maxHp) * 100))
                  : 0;
              return (
                <div
                  key={wild.instanceId}
                  className="pr-panel-inset flex flex-col justify-between gap-3 p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <PokemonSprite
                        species={sp}
                        typeChart={data.typeChart}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="font-display truncate text-sm font-bold text-[var(--pr-text)]">
                          {wild.nickname}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {sp.types.map((t) => (
                            <TypeBadge
                              key={t}
                              type={t}
                              typeChart={data.typeChart}
                              size="sm"
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                    <RankBadge rank={wild.rank} />
                  </div>

                  {(wild.statuses ?? []).length > 0 && (
                    <div className="flex flex-wrap items-center gap-1">
                      {(wild.statuses ?? []).map((st) => (
                        <span
                          key={st.id}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]"
                        >
                          <StatusIcon status={st.id} size={12} />
                          <span>{STATUS_LABELS_IT[st.id] ?? st.id}</span>
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-[var(--pr-text-muted)]">
                      <span className="font-mono-num inline-flex items-center gap-1 font-semibold text-[var(--pr-text)]">
                        <HpHeartIcon
                          size={12}
                          className="text-[var(--pr-accent-crimson)]"
                        />
                        <span>
                          PS {wild.currentHp}/{stats.maxHp}
                        </span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isActionBusy(`wild-arena:${wild.instanceId}`)}
                          onClick={() => void handleSendWildToArena(wild)}
                          className="pr-btn-primary px-2.5 py-1 text-xs disabled:opacity-50"
                        >
                          <Swords className="h-3 w-3" aria-hidden="true" />
                          <span>Arena</span>
                        </button>
                        <button
                          type="button"
                          disabled={isActionBusy(`wild-del:${wild.instanceId}`)}
                          onClick={() => void handleDeleteWild(wild.instanceId)}
                          aria-label={`Elimina ${wild.nickname}`}
                          className="pr-btn-secondary p-1 text-[var(--pr-text-muted)] hover:text-[var(--pr-accent-crimson)] disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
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
                </div>
              );
            })}
          </div>
        )}
      </section>
      {/* Multi-Combatant Initiative Tracker (allineato a activeArena.turnTracker) */}
      <section
        aria-label="Tracker Iniziativa Multi-Combattente"
        className="space-y-3 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              <Dices className="h-4 w-4 text-[var(--pr-accent-gold)]" aria-hidden="true" />
              <span>Tracker Iniziativa &amp; Ordine Turni</span>
              <span className="font-mono-num rounded-md border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold)]">
                Round {activeTurnTracker.active ? activeTurnTracker.round : activeArena.round}
              </span>
              {activeTurnTracker.freeplayPaused && (
                <span className="rounded-md border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)]">
                  Pausa Roleplay
                </span>
              )}
            </h2>
            <p className="text-xs text-[var(--pr-text-muted)]">
              Stato in lettura sincronizzato con la Barra Turni dell&apos;Arena
              {isLive ? ' (Live)' : ''}.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('arena')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Gestisci Barra Turni in Arena</span>
          </button>
        </div>

        {!activeTurnTracker.active || sortedTurnEntries.length === 0 ? (
          <p className="text-xs text-[var(--pr-text-subtle)]">
            Nessun tracker turni attivo. Apri l&apos;Arena e premi &quot;Avvia
            Lotta / Tira Iniziative&quot; per generare l&apos;ordine di turno.
          </p>
        ) : (
          <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {sortedTurnEntries.map((entry, idx) => {
              const isCurrent =
                entry.refId === activeTurnTracker.activeTurnRefId;
              return (
                <li
                  key={entry.refId}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                    isCurrent
                      ? 'border-emerald-400 bg-emerald-500/15 text-[var(--pr-accent-emerald)]'
                      : entry.turnCompleted
                        ? 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
                        : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text)]'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono-num font-bold text-[var(--pr-accent-gold)]">
                        #{idx + 1}
                      </span>
                      <span className="truncate font-bold">
                        {entry.displayName}
                      </span>
                      {isCurrent && (
                        <span className="rounded bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-slate-950">
                          DI TURNO
                        </span>
                      )}
                      {!isCurrent && entry.turnCompleted && (
                        <span className="rounded bg-[var(--pr-surface-alt)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)]">
                          Ha agito
                        </span>
                      )}
                      {!entry.turnCompleted && entry.delayed && (
                        <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)]">
                          Ritardato
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-[var(--pr-text-muted)]">
                      <span>
                        {entry.side === 'foes' ? 'Nemico / Selvatico' : 'Squadra'}
                      </span>
                      <span className="font-mono-num text-[var(--pr-accent-sky)]">
                        Azioni {entry.actionsUsed}/{SOFT_MAX_ACTIONS_PER_ROUND}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-mono-num rounded-md bg-[var(--pr-surface)] px-2 py-1 text-sm font-bold text-[var(--pr-accent-gold)]">
                      {entry.initiativeTotal}
                    </span>
                    <div className="font-mono-num mt-0.5 text-[10px] text-[var(--pr-text-subtle)]">
                      {entry.baseInitiative}+{entry.initiativeDie}
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </section>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TENDINA 3: Allenatori PNG & Squadre                                   */}
      {/* ===================================================================== */}
      <div
        ref={(el) => {
          accordionRefs.current.npc = el;
        }}
        className={`pr-card-editorial transition-all ${
          highlightedAccordion === 'npc'
            ? 'ring-2 ring-[var(--pr-accent-gold)] ring-offset-2 ring-offset-[var(--pr-bg)]'
            : ''
        }`}
      >
        <button
          type="button"
          aria-expanded={openAccordions.npc}
          onClick={() => toggleAccordion('npc')}
          className="pr-sheet-header w-full flex-wrap px-4 py-3.5 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--pr-accent-crimson)]/45 bg-[var(--pr-surface)] text-[var(--pr-accent-crimson)]"
              aria-hidden="true"
            >
              <RankIcon rank="ace" size={20} />
            </span>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[var(--pr-text)] sm:text-base">
                Allenatori PNG &amp; Squadre
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px] font-normal text-[var(--pr-text-muted)]">
                <span className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-medium text-[var(--pr-accent-gold)]">
                  <span className="font-mono-num font-bold">
                    {activeNpcRoster.length}
                  </span>{' '}
                  PNG pronti
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1 font-sans text-xs font-semibold text-[var(--pr-text)]">
            <span>{openAccordions.npc ? 'Chiudi' : 'Apri'}</span>
            <ChevronDown
              className={`h-4 w-4 text-[var(--pr-accent-crimson)] transition-transform duration-200 ${
                openAccordions.npc ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {openAccordions.npc && (
          <div className="space-y-4 bg-[var(--pr-surface-inset)]/45 p-3.5 sm:p-4">
            <div
              role="tablist"
              aria-label="Sotto-sezioni Allenatori PNG e Squadre"
              className="flex flex-wrap gap-2"
            >
              <button
                id={`${tabIdPrefix}-npc-tab-roster`}
                type="button"
                role="tab"
                aria-selected={npcSubTab === 'roster'}
                aria-controls={`${tabIdPrefix}-npc-panel-roster`}
                tabIndex={npcSubTab === 'roster' ? 0 : -1}
                onKeyDown={(e) =>
                  handleTabListKeyDown(
                    e,
                    'npc',
                    ['roster', 'editor'] as const,
                    'roster',
                    setNpcSubTab,
                  )
                }
                onClick={() => setNpcSubTab('roster')}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  npcSubTab === 'roster'
                    ? 'border-[var(--pr-accent-gold)] bg-amber-500/15 text-[var(--pr-accent-gold)]'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                }`}
              >
                Roster &amp; Schieramento ({activeNpcRoster.length})
              </button>
              <button
                id={`${tabIdPrefix}-npc-tab-editor`}
                type="button"
                role="tab"
                aria-selected={npcSubTab === 'editor'}
                aria-controls={`${tabIdPrefix}-npc-panel-editor`}
                tabIndex={npcSubTab === 'editor' ? 0 : -1}
                onKeyDown={(e) =>
                  handleTabListKeyDown(
                    e,
                    'npc',
                    ['roster', 'editor'] as const,
                    'editor',
                    setNpcSubTab,
                  )
                }
                onClick={() => setNpcSubTab('editor')}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  npcSubTab === 'editor'
                    ? 'border-[var(--pr-accent-gold)] bg-amber-500/15 text-[var(--pr-accent-gold)]'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                }`}
              >
                {editingNpcId ? 'Modifica PNG selezionato' : 'Crea / Modifica PNG'}
              </button>
            </div>

            {npcSubTab === 'roster' && (
              <section
                role="tabpanel"
                id={`${tabIdPrefix}-npc-panel-roster`}
                aria-labelledby={`${tabIdPrefix}-npc-tab-roster`}
                className="pr-card space-y-3 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                    <RankIcon
                      rank="ace"
                      size={16}
                      className="text-[var(--pr-accent-gold)]"
                    />
                    <span>
                      Roster Allenatori PNG / Capipalestra ({activeNpcRoster.length})
                    </span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      handleResetNpcEditor();
                      setNpcSubTab('editor');
                    }}
                    className="pr-btn-secondary px-3 py-1.5 text-xs"
                  >
                    <Plus
                      className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>Nuovo PNG</span>
                  </button>
                </div>

                {activeNpcRoster.length === 0 ? (
                  <p className="pr-panel-inset p-4 text-xs text-[var(--pr-text-muted)]">
                    Nessun PNG salvato. Usa &quot;Crea / Modifica PNG&quot; per
                    preparare Capipalestra, Rivali o Allenatori con squadre fino
                    a 6 Pokémon.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {activeNpcRoster.map((npc) => (
                      <div
                        key={npc.id}
                        className="pr-panel-inset space-y-2.5 p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <RankIcon
                              rank={npc.rank}
                              size={15}
                              className="shrink-0 text-[var(--pr-accent-gold)]"
                            />
                            <span className="font-display text-sm font-bold text-[var(--pr-text)]">
                              {npc.title} {npc.name}
                            </span>
                            <RankBadge rank={npc.rank} />
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleStartEditNpc(npc)}
                              className="pr-btn-secondary px-2 py-0.5 text-[10px]"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              <span>Modifica</span>
                            </button>
                            {(npc.team ?? []).length < 6 && preview && (
                              <button
                                type="button"
                                disabled={isActionBusy(`npc-add:${npc.id}`)}
                                onClick={() => {
                                  void runBusyAction(
                                    `npc-add:${npc.id}`,
                                    async () => {
                                      const updated: NpcTrainer = {
                                        ...npc,
                                        team: [
                                          ...(npc.team ?? []),
                                          {
                                            ...preview,
                                            instanceId: `npc-pkmn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                                            nickname: `${preview.nickname} (${npc.name})`,
                                            specialWildTag: 'uncatchable',
                                          },
                                        ],
                                      };
                                      if (isLive) {
                                        const ok =
                                          await saveRoomNpcTrainer(updated);
                                        if (!ok) {
                                          showMasterToast(
                                            getLiveError(
                                              `Impossibile aggiornare la squadra di ${npc.name}.`,
                                            ),
                                            'error',
                                          );
                                          return;
                                        }
                                      } else {
                                        saveNpcTrainer(updated);
                                      }
                                      showMasterToast(
                                        `+1 Pokémon (${preview.nickname}) aggiunto alla squadra di ${npc.name}.`,
                                      );
                                    },
                                  );
                                }}
                                className="inline-flex items-center gap-1 rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-sky)]/45 bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-sky)] hover:bg-sky-500/25 disabled:opacity-50"
                              >
                                <PokeballIcon size={11} />
                                <span>
                                  + Anteprima ({(npc.team ?? []).length}/6)
                                </span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isActionBusy(`npc-deploy-1v1:${npc.id}`)}
                              onClick={() => {
                                void runBusyAction(
                                  `npc-deploy-1v1:${npc.id}`,
                                  async () => {
                                    const npcTeam = npc.team ?? [];
                                    if (npcTeam.length === 0) {
                                      showMasterToast(
                                        `Impossibile schierare ${npc.name}: la squadra PNG è vuota.`,
                                        'error',
                                      );
                                      return;
                                    }
                                    const lead =
                                      npcTeam.find((p) => p.currentHp > 0) ??
                                      null;
                                    if (!lead) {
                                      showMasterToast(
                                        `Impossibile schierare ${npc.name}: nessun Pokémon con PS > 0 schierabile.`,
                                        'error',
                                      );
                                      return;
                                    }
                                    const saved = await saveWildBatch(npcTeam);
                                    if (!saved) return;
                                    const sent = await sendWildToArenaCore(
                                      lead,
                                      npc.id,
                                    );
                                    if (!sent) return;
                                    showMasterToast(
                                      `⚔️ Squadra di ${npc.name} (${npcTeam.length}) caricata in Arena!`,
                                    );
                                  },
                                );
                              }}
                              className="pr-btn-primary px-2 py-0.5 text-[10px] disabled:opacity-50"
                            >
                              <PokeballIcon size={11} />
                              <span>Schiera in Arena (1v1)</span>
                            </button>
                            {(npc.team ?? []).filter((p) => p.currentHp > 0)
                              .length >= 2 && (
                              <button
                                type="button"
                                disabled={isActionBusy(
                                  `npc-deploy-2v2:${npc.id}`,
                                )}
                                onClick={() => {
                                  const npcTeam = npc.team ?? [];
                                  const pair = npcTeam
                                    .filter((p) => p.currentHp > 0)
                                    .slice(0, 2);
                                  void runBusyAction(
                                    `npc-deploy-2v2:${npc.id}`,
                                    async () => {
                                      const saved = await saveWildBatch(npcTeam);
                                      if (!saved) return;
                                      await deployMultiFormationToArena({
                                        foePokemons: pair,
                                        battleFormat: '2v2',
                                        npcTrainerId: npc.id,
                                        npcTrainerName: npc.name,
                                      });
                                    },
                                  );
                                }}
                                className="inline-flex items-center gap-1 rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-gold)]/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)] hover:bg-amber-500/25 disabled:opacity-50"
                              >
                                <PokeballIcon size={11} />
                                <span>Schiera Coppia (2v2)</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isActionBusy(`npc-del:${npc.id}`)}
                              aria-label={`Elimina PNG ${npc.name}`}
                              onClick={() => {
                                void runBusyAction(
                                  `npc-del:${npc.id}`,
                                  async () => {
                                    if (isLive) {
                                      const ok =
                                        await removeRoomNpcTrainer(npc.id);
                                      if (!ok) {
                                        showMasterToast(
                                          getLiveError(
                                            `Impossibile eliminare il PNG ${npc.name}.`,
                                          ),
                                          'error',
                                        );
                                        return;
                                      }
                                    } else {
                                      removeNpcTrainer(npc.id);
                                    }
                                    if (editingNpcId === npc.id) {
                                      handleResetNpcEditor();
                                    }
                                  },
                                );
                              }}
                              className="rounded border border-[var(--pr-accent-crimson)]/40 p-1 text-[var(--pr-accent-crimson)] hover:bg-rose-500/15 disabled:opacity-50"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                          {(npc.team ?? []).map((p) => {
                            const sp = data.speciesMap[p.speciesId];
                            const maxHp = sp
                              ? calculateDerivedStats(p, sp, activeDefenseMode)
                                  .maxHp
                              : Math.max(p.currentHp, 1);
                            const hpPct =
                              maxHp > 0
                                ? Math.max(
                                    0,
                                    Math.min(100, (p.currentHp / maxHp) * 100),
                                  )
                                : 0;
                            return (
                              <div
                                key={p.instanceId}
                                className="space-y-1 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-[11px]"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="inline-flex min-w-0 items-center gap-1.5 font-semibold text-[var(--pr-text)]">
                                    <PokeballIcon
                                      size={12}
                                      className="shrink-0 text-[var(--pr-accent-crimson)]"
                                    />
                                    <span className="truncate">{p.nickname}</span>
                                  </span>
                                  <span className="font-mono-num inline-flex shrink-0 items-center gap-1 text-[10px] font-semibold text-[var(--pr-text-muted)]">
                                    <HpHeartIcon
                                      size={10}
                                      className="text-[var(--pr-accent-crimson)]"
                                    />
                                    <span>
                                      {p.currentHp}/{maxHp}
                                    </span>
                                  </span>
                                </div>
                                <div className="pr-hp-track !h-1.5">
                                  <div
                                    className="pr-hp-fill"
                                    style={{
                                      width: `${hpPct}%`,
                                      backgroundColor: hpFillColor(hpPct),
                                    }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {npcSubTab === 'editor' && (
              <section
                role="tabpanel"
                id={`${tabIdPrefix}-npc-panel-editor`}
                aria-labelledby={`${tabIdPrefix}-npc-tab-editor`}
                className="space-y-4 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                    <Crown className="h-4 w-4 text-[var(--pr-accent-gold)]" aria-hidden="true" />
                    {editingNpcId
                      ? 'Modifica Allenatore PNG'
                      : 'Crea Nuovo Allenatore PNG / Capipalestra'}
                  </h2>
                  {editingNpcId && (
                    <button
                      type="button"
                      onClick={handleResetNpcEditor}
                      className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1 text-xs font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                    >
                      Annulla modifica (Nuovo PNG)
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <input
                    type="text"
                    value={npcName}
                    onChange={(e) => setNpcName(e.target.value)}
                    placeholder="Nome PNG (es. Brock)"
                    aria-label="Nome PNG"
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-2 text-xs text-[var(--pr-text)]"
                  />
                  <input
                    type="text"
                    value={npcTitle}
                    onChange={(e) => setNpcTitle(e.target.value)}
                    placeholder="Titolo (es. Capopalestra)"
                    aria-label="Titolo PNG"
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-2 text-xs text-[var(--pr-text)]"
                  />
                  <select
                    aria-label="Rango PNG"
                    value={npcRank}
                    onChange={(e) => setNpcRank(e.target.value as RankId)}
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-2 text-xs text-[var(--pr-text)]"
                  >
                    {RANK_ORDER.map((r) => (
                      <option key={r} value={r}>
                        {(RANK_CONFIGS[r] ?? RANK_CONFIGS.starter).nameIt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--pr-text)]">
                      Squadra PNG ({npcDraftTeam.length}/6)
                    </span>
                    <button
                      type="button"
                      disabled={npcDraftTeam.length >= 6 || !preview}
                      onClick={() => {
                        if (!preview) return;
                        const label = npcName.trim() || 'PNG';
                        setNpcDraftTeam((prev) => [
                          ...prev,
                          {
                            ...preview,
                            instanceId: `npc-pkmn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                            nickname: `${preview.nickname} (${label})`,
                            specialWildTag: 'uncatchable',
                          },
                        ]);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-sky-500/25 disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        Aggiungi Anteprima Corrente (
                        {preview?.nickname ?? 'nessuna'})
                      </span>
                    </button>
                  </div>

                  {npcDraftTeam.length === 0 ? (
                    <p className="text-[11px] text-[var(--pr-text-muted)]">
                      {preview
                        ? `Se salvi con squadra vuota, verrà incluso automaticamente il Pokémon in Anteprima (${preview.nickname}). Puoi generare altri Pokémon dalla tendina "Pokémon Selvatici & Habitat" e aggiungerli qui.`
                        : 'Genera almeno un Pokémon dalla tendina "Pokémon Selvatici & Habitat" e aggiungilo qui prima di salvare il PNG.'}
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {npcDraftTeam.map((p, idx) => (
                        <li
                          key={p.instanceId}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono-num text-[var(--pr-text-subtle)]">
                              #{idx + 1}
                            </span>
                            <span className="font-semibold text-[var(--pr-text)]">
                              {p.nickname}
                            </span>
                            <RankBadge rank={p.rank} />
                            <span className="font-mono-num text-[var(--pr-text-muted)]">
                              {p.currentHp} PS
                            </span>
                          </div>
                          <button
                            type="button"
                            aria-label={`Rimuovi ${p.nickname} dalla squadra PNG`}
                            onClick={() =>
                              setNpcDraftTeam((prev) =>
                                prev.filter((x) => x.instanceId !== p.instanceId),
                              )
                            }
                            className="rounded border border-red-500/30 p-1 text-[var(--pr-accent-crimson)] hover:bg-red-500/15"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={isActionBusy('npc-save')}
                    onClick={() => void handleSaveNpcEditor()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {editingNpcId ? 'Salva Modifiche PNG' : 'Crea PNG nel Roster'}
                    </span>
                  </button>
                </div>
              </section>
            )}
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TENDINA 4: Toolkit Rapido & Backup                                    */}
      {/* ===================================================================== */}
      <div
        ref={(el) => {
          accordionRefs.current.toolkit = el;
        }}
        className={`pr-card-editorial transition-all ${
          highlightedAccordion === 'toolkit'
            ? 'ring-2 ring-[var(--pr-accent-gold)] ring-offset-2 ring-offset-[var(--pr-bg)]'
            : ''
        }`}
      >
        <button
          type="button"
          aria-expanded={openAccordions.toolkit}
          onClick={() => toggleAccordion('toolkit')}
          className="pr-sheet-header w-full flex-wrap px-4 py-3.5 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--pr-accent-violet)]/45 bg-[var(--pr-surface)] text-[var(--pr-accent-violet)]"
              aria-hidden="true"
            >
              <D6SuccessIcon size={18} />
            </span>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[var(--pr-text)] sm:text-base">
                Toolkit Rapido &amp; Backup
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px] font-normal text-[var(--pr-text-muted)]">
                <span
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-medium ${
                    activeMasterRequest
                      ? 'border-[var(--pr-accent-gold)]/55 bg-amber-500/15 font-bold text-[var(--pr-accent-gold)]'
                      : 'border-[var(--pr-border)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)]'
                  }`}
                >
                  {activeMasterRequest ? (
                    <>
                      <BellRing className="h-3 w-3" aria-hidden="true" />
                      <span>Richiesta attiva</span>
                    </>
                  ) : (
                    <span>Strumenti &amp; Backup</span>
                  )}
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1 font-sans text-xs font-semibold text-[var(--pr-text)]">
            <span>{openAccordions.toolkit ? 'Chiudi' : 'Apri'}</span>
            <ChevronDown
              className={`h-4 w-4 text-[var(--pr-accent-violet)] transition-transform duration-200 ${
                openAccordions.toolkit ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {openAccordions.toolkit && (
          <div className="space-y-4 bg-[var(--pr-surface-inset)]/45 p-3.5 sm:p-4">
            <div
              role="tablist"
              aria-label="Sotto-sezioni Toolkit Rapido e Backup"
              className="flex flex-wrap gap-2"
            >
              {(
                [
                  ['requests', 'Richieste Rapide'],
                  ['generators', 'Generatori & Tiro Segreto'],
                  ['backup', 'Backup JSON'],
                ] as const
              ).map(([tabId, label]) => {
                const selected = toolkitSubTab === tabId;
                return (
                  <button
                    key={tabId}
                    id={`${tabIdPrefix}-toolkit-tab-${tabId}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`${tabIdPrefix}-toolkit-panel-${tabId}`}
                    tabIndex={selected ? 0 : -1}
                    onKeyDown={(e) =>
                      handleTabListKeyDown(
                        e,
                        'toolkit',
                        ['requests', 'generators', 'backup'] as const,
                        tabId,
                        setToolkitSubTab,
                      )
                    }
                    onClick={() => setToolkitSubTab(tabId)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                      selected
                        ? 'border-[var(--pr-accent-violet)] bg-purple-500/15 text-[var(--pr-accent-violet)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {toolkitSubTab === 'requests' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-toolkit-panel-requests`}
                aria-labelledby={`${tabIdPrefix}-toolkit-tab-requests`}
                className="space-y-4"
              >
      {/* Blocco 2A (alpha-1.2.S): Richiedi Azione / Tiro (1-clic con preset rapidi) */}
      <section
        aria-label="Richiedi Azione o Tiro ai Giocatori"
        className="pr-card space-y-3 border-[var(--pr-accent-gold)]/40 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              <D6SuccessIcon
                size={16}
                className="text-[var(--pr-accent-gold)]"
              />
              <span>Richiedi Azione / Tiro</span>
            </h2>
            <p className="text-xs text-[var(--pr-text-muted)]">
              Invia in 1 clic una richiesta di tiro, reazione in Arena, cura o
              cambio Pokémon{isLive ? ' ai giocatori in stanza' : ' in locale'}.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
              Soggetto:
            </span>
            {(['pokemon', 'trainer'] as MasterRequestSubject[]).map((subj) => {
              const active = reqSubject === subj;
              return (
                <button
                  key={subj}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setReqSubject(subj);
                    if (
                      reqSkill &&
                      subj === 'pokemon' &&
                      !POKEMON_SKILL_OPTIONS.includes(reqSkill)
                    ) {
                      setReqSkill('alert');
                    }
                  }}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    active
                      ? 'border-amber-400/60 bg-amber-500/20 text-[var(--pr-accent-gold)]'
                      : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                  }`}
                >
                  {subj === 'pokemon' ? 'Pokémon' : 'Allenatore'}
                </button>
              );
            })}
          </div>
        </div>

        {/* Stato compatto richiesta attiva */}
        {activeMasterRequest && (
          <div
            role="status"
            aria-live="polite"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/45 bg-emerald-500/10 px-3.5 py-2.5 text-xs"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 font-bold text-[var(--pr-accent-emerald)]">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{formatMasterRequestSummary(activeMasterRequest)}</span>
                <span className="font-mono-num rounded bg-[var(--pr-surface-inset)]/80 px-2 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold)]">
                  {(activeMasterRequest.completedBy ?? []).length}/
                  {activeRequestTargetCount} completati
                </span>
              </div>
              {activeMasterRequest.reason && (
                <p className="truncate text-[11px] text-[var(--pr-accent-emerald)]/85">
                  Nota: {activeMasterRequest.reason}
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={isActionBusy('master-req-clear')}
              onClick={() => void handleClearMasterRequest()}
              className="inline-flex items-center gap-1 rounded-lg border border-red-400/45 bg-red-500/15 px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-crimson)] hover:bg-red-500/25 disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chiudi Richiesta</span>
            </button>
          </div>
        )}

        {/* Destinatari & Nota opzionale */}
        <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs lg:grid-cols-12">
          <div className="space-y-1.5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-[var(--pr-text-muted)]">Destinatari:</span>
              <button
                type="button"
                aria-pressed={reqTargetMode === 'all'}
                onClick={() => setReqTargetMode('all')}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  reqTargetMode === 'all'
                    ? 'border-amber-400/60 bg-amber-500/20 text-[var(--pr-accent-gold)]'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                }`}
              >
                Tutti ({isLive ? defaultRewardTargets.length : 1})
              </button>
              {isLive &&
                roomParticipants.map((p) => {
                  const selected =
                    reqTargetMode === 'custom' &&
                    validReqTargetIds.includes(p.playerId);
                  return (
                    <button
                      key={`req-target-${p.playerId}`}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleReqTarget(p.playerId)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                        selected
                          ? 'border-sky-400/60 bg-sky-500/20 text-[var(--pr-accent-sky)]'
                          : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                      }`}
                    >
                      <span>{selected ? '✓' : '○'}</span>
                      <span>{p.trainerName}</span>
                    </button>
                  );
                })}
            </div>
          </div>

          <div className="lg:col-span-5">
            <input
              type="text"
              value={reqReason}
              onChange={(e) => setReqReason(e.target.value)}
              placeholder="Nota breve opzionale (es. Rumore tra i cespugli...)"
              aria-label="Nota breve opzionale per la richiesta Master"
              className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
            />
          </div>
        </div>

        {/* 1. Tiro / Prova (skill_check) */}
        <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[var(--pr-accent-gold)]">
              1. Tiro / Prova (1-clic Preset o Personalizzata)
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SKILL_CHECK_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={isActionBusy('master-req-send')}
                onClick={() => {
                  const targets = resolveReqTargets();
                  if (!targets) return;
                  void handleSendMasterRequest({
                    kind: 'skill_check',
                    targetPlayerIds: targets,
                    subject: preset.subject,
                    reason: reqReason.trim() || preset.defaultReason,
                    attribute: preset.attribute,
                    ...(preset.skill ? { skill: preset.skill } : {}),
                    presetId: preset.id,
                    ...(parsedReqModifier !== 0
                      ? { modifier: parsedReqModifier }
                      : {}),
                    ...(reqOpposed
                      ? {
                          opposed: true,
                          ...(reqOpposedLabel.trim()
                            ? { opposedLabel: reqOpposedLabel.trim() }
                            : {}),
                        }
                      : {}),
                  });
                }}
                className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-[var(--pr-accent-gold)] hover:bg-amber-500/25 disabled:opacity-50"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[var(--pr-border)] pt-2.5">
            <select
              aria-label="Attributo o Tratto per la prova"
              value={reqAttr}
              onChange={(e) =>
                setReqAttr(e.target.value as AttributeOrTraitKey)
              }
              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1.5 text-xs text-[var(--pr-text)]"
            >
              {ATTRIBUTE_OR_TRAIT_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Abilità per la prova"
              value={reqSkill}
              onChange={(e) => setReqSkill(e.target.value as SkillKey | '')}
              className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1.5 text-xs text-[var(--pr-text)]"
            >
              <option value="">— Solo Attributo/Tratto —</option>
              {(reqSubject === 'trainer'
                ? TRAINER_SKILL_OPTIONS
                : POKEMON_SKILL_OPTIONS
              ).map((sk) => (
                <option key={sk} value={sk}>
                  {ALL_SKILL_LABELS[sk]}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-1 text-[11px] text-[var(--pr-text-muted)]">
              <span>Mod:</span>
              <input
                type="number"
                min={-6}
                max={6}
                value={reqModifierDraft}
                onChange={(e) => setReqModifierDraft(e.target.value)}
                onBlur={() => setReqModifierDraft(String(parsedReqModifier))}
                aria-label="Modificatore dadi prova"
                className="font-mono-num w-14 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--pr-text)]">
              <input
                type="checkbox"
                checked={reqOpposed}
                onChange={(e) => setReqOpposed(e.target.checked)}
                className="h-3.5 w-3.5 rounded accent-amber-400"
              />
              <span>Contrapposta</span>
            </label>

            {reqOpposed && (
              <input
                type="text"
                value={reqOpposedLabel}
                onChange={(e) => setReqOpposedLabel(e.target.value)}
                placeholder="Contro (es. 3 succ. / Furtività)"
                aria-label="Etichetta prova contrapposta"
                className="min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
              />
            )}

            <button
              type="button"
              disabled={isActionBusy('master-req-send')}
              onClick={() => {
                const targets = resolveReqTargets();
                if (!targets) return;
                void handleSendMasterRequest({
                  kind: 'skill_check',
                  targetPlayerIds: targets,
                  subject: reqSubject,
                  reason: reqReason.trim(),
                  attribute: reqAttr,
                  ...(reqSkill ? { skill: reqSkill } : {}),
                  ...(parsedReqModifier !== 0
                    ? { modifier: parsedReqModifier }
                    : {}),
                  ...(reqOpposed
                    ? {
                        opposed: true,
                        ...(reqOpposedLabel.trim()
                          ? { opposedLabel: reqOpposedLabel.trim() }
                          : {}),
                      }
                    : {}),
                });
              }}
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              Invia Prova
            </button>
          </div>
        </div>

        {/* 2. Arena, 3. Oggetto/Cura/Riposo, 4. Cambio/Schieramento */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {/* Reazione / Azione in Arena */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="font-bold text-[var(--pr-accent-crimson)]">
              2. Reazione / Azione in Arena
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(ARENA_REACTION_LABELS) as ArenaReactionKind[]).map(
                (reaction) => (
                  <button
                    key={reaction}
                    type="button"
                    disabled={isActionBusy('master-req-send')}
                    onClick={() => {
                      const targets = resolveReqTargets();
                      if (!targets) return;
                      void handleSendMasterRequest({
                        kind: 'arena_reaction',
                        targetPlayerIds: targets,
                        subject: reqSubject,
                        reason: reqReason.trim(),
                        reaction,
                      });
                    }}
                    className="rounded-lg border border-red-500/40 bg-red-500/15 px-2.5 py-1.5 text-[11px] font-bold text-[var(--pr-accent-crimson)] hover:bg-red-500/25 disabled:opacity-50"
                  >
                    {ARENA_REACTION_LABELS[reaction]}
                  </button>
                ),
              )}
            </div>
          </div>

          {/* Uso Oggetto / Cura / Riposo */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-[var(--pr-accent-emerald)]">
                3. Oggetto / Cura / Riposo
              </span>
              <select
                aria-label="Oggetto suggerito opzionale"
                value={reqItemId}
                onChange={(e) => setReqItemId(e.target.value)}
                className="max-w-[140px] rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[11px] text-[var(--pr-text)]"
              >
                <option value="">Qualsiasi oggetto</option>
                {data.items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.nameIt}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(Object.keys(ITEM_OR_REST_LABELS) as MasterItemOrRestKind[]).map(
                (action) => (
                  <button
                    key={action}
                    type="button"
                    disabled={isActionBusy('master-req-send')}
                    onClick={() => {
                      const targets = resolveReqTargets();
                      if (!targets) return;
                      void handleSendMasterRequest({
                        kind: 'item_or_rest',
                        targetPlayerIds: targets,
                        subject: reqSubject,
                        reason: reqReason.trim(),
                        action,
                        ...(action === 'item' && reqItemId
                          ? { itemId: reqItemId }
                          : {}),
                      });
                    }}
                    className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-1.5 text-[11px] font-bold text-[var(--pr-accent-emerald)] hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    {ITEM_OR_REST_LABELS[action]}
                  </button>
                ),
              )}
            </div>
          </div>

          {/* Cambio / Schieramento Pokémon */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="font-bold text-[var(--pr-accent-sky)]">
              4. Cambio / Schieramento Pokémon
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(SWITCH_POKEMON_LABELS) as MasterSwitchKind[]).map(
                (action) => (
                  <button
                    key={action}
                    type="button"
                    disabled={isActionBusy('master-req-send')}
                    onClick={() => {
                      const targets = resolveReqTargets();
                      if (!targets) return;
                      void handleSendMasterRequest({
                        kind: 'switch_pokemon',
                        targetPlayerIds: targets,
                        subject: 'pokemon',
                        reason: reqReason.trim(),
                        action,
                      });
                    }}
                    className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-bold text-[var(--pr-accent-sky)] hover:bg-sky-500/25 disabled:opacity-50"
                  >
                    {SWITCH_POKEMON_LABELS[action]}
                  </button>
                ),
              )}
            </div>
          </div>
        </div>
      </section>
              </div>
            )}

            {toolkitSubTab === 'generators' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-toolkit-panel-generators`}
                aria-labelledby={`${tabIdPrefix}-toolkit-tab-generators`}
                className="space-y-4"
              >
      {/* Blocco 4 (alpha-1.1.S): Toolkit Rapido del Master — 3 Micro-Generatori al Volo */}
      <section
        aria-label="Toolkit Rapido del Master: Generatori al Volo"
        className="pr-card space-y-3 p-4 sm:p-5"
      >
        <div>
          <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
            <D6SuccessIcon
              size={16}
              className="text-[var(--pr-accent-gold)]"
            />
            <span>Toolkit Rapido del Master — Generatori al Volo</span>
          </h2>
          <p className="text-xs text-[var(--pr-text-muted)]">
            Improvvisa in 1 clic PNG con tratto narrativo, imprevisti di viaggio
            calibrati sull&apos;ambiente e bottini bilanciati per Rango.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {/* 1. Nome & Spunto PNG */}
          <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="quick-npc-cat"
                className="font-bold text-[var(--pr-text)]"
              >
                1. Nome &amp; Spunto PNG
              </label>
              <select
                id="quick-npc-cat"
                value={quickNpcCat}
                onChange={(e) =>
                  setQuickNpcCat(e.target.value as QuickNpcCategory)
                }
                className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-[11px] text-[var(--pr-text)]"
              >
                <option value="any">Qualsiasi Ruolo</option>
                <option value="trainer">Allenatore / Rivale</option>
                <option value="leader">Capopalestra / Boss</option>
                <option value="civilian">Civile / Esperto</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() =>
                setQuickNpcResult(generateQuickNpcProfile(quickNpcCat))
              }
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-gold)] hover:bg-amber-500/30"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Genera Nome PNG</span>
            </button>

            {quickNpcResult && (
              <div className="space-y-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <div>
                  <div className="font-bold text-[var(--pr-accent-gold)]">
                    {quickNpcResult.fullName}
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--pr-text-muted)]">
                    {quickNpcResult.roleIt}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--pr-text-muted)]">
                    {quickNpcResult.traitIt}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setNpcName(quickNpcResult.fullName);
                      setNpcTitle(quickNpcResult.roleIt);
                      showMasterToast(
                        `👤 Modulo PNG compilato: ${quickNpcResult.fullName} (${quickNpcResult.roleIt}).`,
                      );
                    }}
                    className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    Usa in Nuovo PNG
                  </button>
                  <button
                    type="button"
                    disabled={isActionBusy('log-quick-npc')}
                    onClick={() => {
                      void runBusyAction('log-quick-npc', async () => {
                        if (isLive) {
                          const ok = await appendRoomLog(
                            'info',
                            quickNpcResult.summaryIt,
                          );
                          if (!ok) {
                            showMasterToast(
                              getLiveError('Impossibile inviare il log alla stanza.'),
                              'error',
                            );
                            return;
                          }
                        } else {
                          appendCombatLog('info', quickNpcResult.summaryIt);
                        }
                        showMasterToast(quickNpcResult.summaryIt);
                      });
                    }}
                    className="rounded border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-gold)] hover:bg-amber-500/25 disabled:opacity-50"
                  >
                    Invia al Log
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 2. Imprevisto di Viaggio */}
          <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="quick-travel-env"
                className="font-bold text-[var(--pr-text)]"
              >
                2. Imprevisto di Viaggio
              </label>
              <select
                id="quick-travel-env"
                value={travelEnvFilter}
                onChange={(e) =>
                  setTravelEnvFilter(
                    e.target.value as SceneEnvironmentId | 'any',
                  )
                }
                className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-[11px] text-[var(--pr-text)]"
              >
                <option value="any">
                  Da Scena ({SCENE_ENVIRONMENT_LABELS_IT[activeSceneClock.environment]}) / Tutti
                </option>
                <option value="open">Aperto / Sentiero</option>
                <option value="cave">Caverna / Montagna</option>
                <option value="water">Acqua / Costa</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => {
                const envToUse =
                  travelEnvFilter === 'any'
                    ? activeSceneClock.environment
                    : travelEnvFilter;
                setTravelResult(generateTravelComplication(envToUse));
              }}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-sky-500/30"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Genera Imprevisto</span>
            </button>

            {travelResult && (
              <div className="space-y-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <div>
                  <div className="font-bold text-[var(--pr-accent-sky)]">
                    {travelResult.titleIt}
                  </div>
                  <p className="mt-0.5 text-[11px] text-[var(--pr-text-muted)]">
                    {travelResult.descriptionIt}
                  </p>
                  <p className="mt-1 text-[11px] font-semibold text-[var(--pr-accent-gold)]">
                    Prova: {travelResult.suggestedCheckIt} (Diff.{' '}
                    {travelResult.difficulty})
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isActionBusy('log-quick-travel')}
                  onClick={() => {
                    void runBusyAction('log-quick-travel', async () => {
                      if (isLive) {
                        const ok = await appendRoomLog(
                          'info',
                          travelResult.summaryIt,
                        );
                        if (!ok) {
                          showMasterToast(
                            getLiveError('Impossibile inviare il log alla stanza.'),
                            'error',
                          );
                          return;
                        }
                      } else {
                        appendCombatLog('info', travelResult.summaryIt);
                      }
                      showMasterToast(travelResult.summaryIt);
                    });
                  }}
                  className="rounded border border-sky-400/40 bg-sky-500/15 px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-sky)] hover:bg-sky-500/25 disabled:opacity-50"
                >
                  Invia al Log
                </button>
              </div>
            )}
          </div>

          {/* 3. Bottino Rapido per Rango */}
          <div className="space-y-2.5 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="quick-loot-rank"
                className="font-bold text-[var(--pr-text)]"
              >
                3. Bottino Rapido per Rango
              </label>
              <select
                id="quick-loot-rank"
                value={lootRank}
                onChange={(e) => setLootRank(e.target.value as RankId)}
                className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-[11px] text-[var(--pr-text)]"
              >
                {RANK_ORDER.map((r) => (
                  <option key={r} value={r}>
                    {(RANK_CONFIGS[r] ?? RANK_CONFIGS.starter).nameIt}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() =>
                setLootResult(generateQuickLootForRank(lootRank, data.items))
              }
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-emerald)] hover:bg-emerald-500/30"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Genera Bottino</span>
            </button>

            {lootResult && (
              <div className="space-y-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                <div className="font-bold text-[var(--pr-accent-emerald)]">
                  ₽{lootResult.money.toLocaleString('it-IT')} +{' '}
                  {lootResult.itemQty}× {lootResult.itemNameIt}
                </div>
                <div className="text-[11px] text-[var(--pr-text-muted)]">
                  Fascia Rango: {lootResult.rankNameIt}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={isActionBusy('group-reward')}
                    onClick={() =>
                      void handleExecuteGroupReward({
                        moneyDelta: lootResult.money,
                        itemId: lootResult.itemId,
                        itemQty: lootResult.itemQty,
                      })
                    }
                    className="rounded bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                  >
                    Assegna subito al Gruppo
                  </button>
                  <button
                    type="button"
                    disabled={isActionBusy('log-quick-loot')}
                    onClick={() => {
                      void runBusyAction('log-quick-loot', async () => {
                        if (isLive) {
                          const ok = await appendRoomLog(
                            'info',
                            lootResult.summaryIt,
                          );
                          if (!ok) {
                            showMasterToast(
                              getLiveError('Impossibile inviare il log alla stanza.'),
                              'error',
                            );
                            return;
                          }
                        } else {
                          appendCombatLog('info', lootResult.summaryIt);
                        }
                        showMasterToast(lootResult.summaryIt);
                      });
                    }}
                    className="rounded border border-emerald-400/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-[var(--pr-accent-emerald)] hover:bg-emerald-500/25 disabled:opacity-50"
                  >
                    Solo nel Log
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
        {/* Tiri Segreti del Master */}
        <section className="pr-card space-y-3 p-4">
          <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
            <D6SuccessIcon
              size={16}
              className="text-[var(--pr-accent-violet)]"
            />
            <EyeOff
              className="h-4 w-4 text-[var(--pr-accent-violet)]"
              aria-hidden="true"
            />
            <span>Tiri Segreti del Master (Privati finché non rivelati)</span>
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={secretLabel}
              onChange={(e) => setSecretLabel(e.target.value)}
              placeholder="Es. Percezione PNG / Trappola..."
              aria-label="Etichetta tiro segreto"
              className="pr-input min-w-0 flex-1 text-xs"
            />
            <input
              type="number"
              min={1}
              max={20}
              value={secretPool}
              onChange={(e) =>
                setSecretPool(
                  Math.max(1, Math.min(20, Math.trunc(Number(e.target.value) || 1))),
                )
              }
              aria-label="Numero dadi tiro segreto"
              className="pr-input font-mono-num !w-16 text-xs"
            />
            <button
              type="button"
              onClick={() => {
                const safePool = Math.max(
                  1,
                  Math.min(20, Math.trunc(secretPool) || 1),
                );
                const entry = createSecretMasterRoll(secretLabel, safePool);
                setSecretRolls((prev) => [entry, ...prev.slice(0, 9)]);
                setSecretLabel('');
              }}
              className="inline-flex items-center gap-1.5 rounded-[var(--pr-radius-btn)] border border-[var(--pr-accent-violet)]/50 bg-purple-500/15 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-violet)] transition-colors hover:bg-purple-500/25"
            >
              <D6SuccessIcon size={13} />
              <span>Tira Segreto</span>
            </button>
          </div>

          {secretRolls.length > 0 && (
            <ul className="max-h-44 space-y-1.5 overflow-y-auto">
              {secretRolls.map((r) => (
                <li
                  key={r.id}
                  className="pr-panel-inset flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <span className="font-semibold text-[var(--pr-text)]">
                      {r.label}
                    </span>{' '}
                    <span className="font-mono-num font-semibold text-[var(--pr-accent-violet)]">
                      ({r.dicePool}d6 → {r.successes} succ. [{r.dice.join(', ')}])
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={r.revealed || isActionBusy(`secret-reveal:${r.id}`)}
                    onClick={() => {
                      const msg = `🎲 [Tiro Master Rivelato] ${r.label}: ${r.dicePool}d6 → ${r.successes} successi [${r.dice.join(', ')}]`;
                      void runBusyAction(`secret-reveal:${r.id}`, async () => {
                        if (isLive) {
                          const ok = await appendRoomLog('info', msg);
                          if (!ok) {
                            showMasterToast(
                              getLiveError(
                                'Impossibile rivelare il tiro nella stanza.',
                              ),
                              'error',
                            );
                            return;
                          }
                        } else {
                          appendCombatLog('info', msg);
                        }
                        setSecretRolls((prev) =>
                          prev.map((x) =>
                            x.id === r.id ? { ...x, revealed: true } : x,
                          ),
                        );
                      });
                    }}
                    className={`rounded-[var(--pr-radius-btn)] border px-2.5 py-1 text-[11px] font-bold transition-colors disabled:opacity-60 ${
                      r.revealed
                        ? 'border-[var(--pr-accent-emerald)]/45 bg-emerald-500/15 text-[var(--pr-accent-emerald)]'
                        : 'border-[var(--pr-accent-violet)]/50 bg-purple-500/15 text-[var(--pr-accent-violet)] hover:bg-purple-500/25'
                    }`}
                  >
                    {r.revealed ? 'Rivelato ✓' : 'Rivela ai Giocatori'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
              </div>
            )}

            {toolkitSubTab === 'backup' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-toolkit-panel-backup`}
                aria-labelledby={`${tabIdPrefix}-toolkit-tab-backup`}
                className="space-y-4"
              >
      {/* Blocco 3.0-J (E): Backup Campagna — Export / Import Snapshot JSON Stanza Live */}
      <section
        aria-label="Backup Campagna Snapshot Stanza Live"
        className="pr-card space-y-3 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              <HardDrive
                className="h-4 w-4 text-[var(--pr-accent-sky)]"
                aria-hidden="true"
              />
              <span>Backup Campagna — Snapshot Stanza Live</span>
            </h2>
            <p className="text-xs text-[var(--pr-text-muted)]">
              Salva o ripristina l&apos;intero stato della Stanza Live (giocatori, squadre, selvatici, PNG, diario, prove estese e gara).
            </p>
          </div>
          {isLive && roomCode && (
            <span className="font-mono-num rounded-lg border border-[var(--pr-accent-sky)]/45 bg-sky-500/15 px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-sky)]">
              Stanza: {roomCode}
            </span>
          )}
        </div>

        {!isLive ? (
          <div className="pr-panel-inset p-3 text-xs text-[var(--pr-text-muted)]">
            ℹ️ Sei in modalità <strong className="text-[var(--pr-text)]">Locale</strong>: il backup completo della tua sessione locale è già disponibile nella barra di navigazione in alto con <strong className="text-[var(--pr-text)]">Esporta / Importa JSON</strong>. Connettiti a una Stanza Live come Master per esportare o ripristinare uno Snapshot di gruppo.
          </div>
        ) : (
          <div className="pr-panel-inset space-y-3 p-3.5 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportRoomSnapshot}
                className="pr-btn-primary text-xs"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Esporta Snapshot Stanza Live (.json)</span>
              </button>

              <label className="pr-btn-secondary cursor-pointer text-xs">
                <Upload
                  className="h-4 w-4 text-[var(--pr-accent-gold)]"
                  aria-hidden="true"
                />
                <span>Importa / Ripristina Snapshot (.json)</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  onChange={handleSelectSnapshotFile}
                  className="hidden"
                />
              </label>
            </div>

            {snapshotStatusMsg && (
              <div
                className={`rounded-lg border px-3 py-2 text-xs font-semibold ${
                  snapshotStatusMsg.kind === 'ok'
                    ? 'border-[var(--pr-accent-emerald)]/45 bg-emerald-500/15 text-[var(--pr-accent-emerald)]'
                    : 'border-[var(--pr-accent-crimson)]/45 bg-rose-500/15 text-[var(--pr-accent-crimson)]'
                }`}
              >
                {snapshotStatusMsg.text}
              </div>
            )}

            {/* Anteprima & Conferma Esplicita Ripristino Snapshot */}
            {pendingSnapshot && (() => {
              const snap = pendingSnapshot.snapshot;
              const playersCount = Object.keys(snap.roomData.players ?? {}).length;
              const wildCount = snap.roomData.wildRoster?.length ?? 0;
              const npcCount = snap.roomData.npcRoster?.length ?? 0;
              const hasJournal = Boolean(
                snap.roomData.campaignJournal?.pinnedSummary ||
                  (snap.roomData.campaignJournal?.objectives?.length ?? 0) > 0 ||
                  (snap.roomData.campaignJournal?.entries?.length ?? 0) > 0,
              );
              const hasContest = Boolean(snap.roomData.activeContest);
              return (
                <div className="space-y-3 rounded-xl border border-amber-400/60 bg-amber-500/10 p-3.5">
                  <div className="font-bold text-[var(--pr-accent-gold)]">
                    ⚠️ Anteprima Snapshot pronto per il ripristino
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 text-[11px] text-[var(--pr-text)] sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      Stanza origine:{' '}
                      <strong className="font-mono-num text-[var(--pr-accent-gold)]">
                        {snap.sourceRoomCode || 'N/D'}
                      </strong>
                    </div>
                    <div>
                      Data export:{' '}
                      <strong className="font-mono-num">
                        {new Date(snap.exportedAt).toLocaleString('it-IT')}
                      </strong>
                    </div>
                    <div>
                      Giocatori: <strong className="font-mono-num">{playersCount}</strong> •
                      Selvatici: <strong className="font-mono-num">{wildCount}</strong> •
                      PNG: <strong className="font-mono-num">{npcCount}</strong>
                    </div>
                    <div>
                      Diario Campagna:{' '}
                      <strong>{hasJournal ? 'Presente' : 'Vuoto'}</strong>
                    </div>
                    <div>
                      Gara Pokémon:{' '}
                      <strong>{hasContest ? 'Attiva nello snapshot' : 'Nessuna'}</strong>
                    </div>
                  </div>
                  <p className="text-[11px] text-[var(--pr-accent-gold)]">
                    Il ripristino sostituirà tutti i dati della stanza corrente mantenendo il codice stanza attuale (<strong>{roomCode}</strong>).
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={snapshotRestoring}
                      onClick={() => void handleConfirmRestoreSnapshot()}
                      className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                    >
                      {snapshotRestoring
                        ? 'Ripristino in corso...'
                        : '✅ Conferma Ripristino Snapshot'}
                    </button>
                    <button
                      type="button"
                      disabled={snapshotRestoring}
                      onClick={() => setPendingSnapshot(null)}
                      className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                    >
                      Annulla
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </section>
              </div>
            )}
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TENDINA 5: Giocatori, Schede & Regali                                 */}
      {/* ===================================================================== */}
      <div
        ref={(el) => {
          accordionRefs.current.players = el;
        }}
        className={`pr-card-editorial transition-all ${
          highlightedAccordion === 'players'
            ? 'ring-2 ring-[var(--pr-accent-gold)] ring-offset-2 ring-offset-[var(--pr-bg)]'
            : ''
        }`}
      >
        <button
          type="button"
          aria-expanded={openAccordions.players}
          onClick={() => toggleAccordion('players')}
          className="pr-sheet-header w-full flex-wrap px-4 py-3.5 text-left transition-colors hover:bg-[var(--pr-surface-hover)]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--pr-accent-sky)]/45 bg-[var(--pr-surface)] text-[var(--pr-accent-sky)]"
              aria-hidden="true"
            >
              <GymBadgeIcon size={19} />
            </span>
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-[var(--pr-text)] sm:text-base">
                Giocatori, Schede &amp; Regali
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 font-sans text-[11px] font-normal text-[var(--pr-text-muted)]">
                <span className="rounded-md border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-0.5 font-medium text-[var(--pr-accent-sky)]">
                  {isLive ? (
                    <>
                      <span className="font-mono-num font-bold">
                        {roomParticipants.length}
                      </span>{' '}
                      Giocatori
                    </>
                  ) : (
                    'Sessione Locale'
                  )}{' '}
                  • {lockManualPokedexAdd ? 'Pokédex bloccato' : 'Pokédex libero'}
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-1 font-sans text-xs font-semibold text-[var(--pr-text)]">
            <span>{openAccordions.players ? 'Chiudi' : 'Apri'}</span>
            <ChevronDown
              className={`h-4 w-4 text-[var(--pr-accent-sky)] transition-transform duration-200 ${
                openAccordions.players ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {openAccordions.players && (
          <div className="space-y-4 bg-[var(--pr-surface-inset)]/45 p-3.5 sm:p-4">
            <div
              role="tablist"
              aria-label="Sotto-sezioni Giocatori, Schede e Regali"
              className="flex flex-wrap gap-2"
            >
              {(
                [
                  ['roster', 'Squadre & Schede Giocatori'],
                  ['gift', 'Regala Pokémon'],
                  ['rewards', 'Ricompense, Medaglie, Uova & Scambi'],
                ] as const
              ).map(([tabId, label]) => {
                const selected = playersSubTab === tabId;
                return (
                  <button
                    key={tabId}
                    id={`${tabIdPrefix}-players-tab-${tabId}`}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-controls={`${tabIdPrefix}-players-panel-${tabId}`}
                    tabIndex={selected ? 0 : -1}
                    onKeyDown={(e) =>
                      handleTabListKeyDown(
                        e,
                        'players',
                        ['roster', 'gift', 'rewards'] as const,
                        tabId,
                        setPlayersSubTab,
                      )
                    }
                    onClick={() => setPlayersSubTab(tabId)}
                    className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                      selected
                        ? 'border-[var(--pr-accent-sky)] bg-sky-500/15 text-[var(--pr-accent-sky)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            {playersSubTab === 'roster' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-players-panel-roster`}
                aria-labelledby={`${tabIdPrefix}-players-tab-roster`}
                className="space-y-4"
              >
                {/* Toggle Blocco Pokédex Manuale */}
                <div className="pr-card flex flex-wrap items-center justify-between gap-3 border-[var(--pr-accent-gold)]/40 p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="font-display flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
                      <PokeballIcon
                        size={16}
                        className="shrink-0 text-[var(--pr-accent-crimson)]"
                      />
                      {lockManualPokedexAdd ? (
                        <Lock
                          className="h-4 w-4 text-[var(--pr-accent-gold)]"
                          aria-hidden="true"
                        />
                      ) : (
                        <Unlock
                          className="h-4 w-4 text-[var(--pr-accent-emerald)]"
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        Blocca &quot;Aggiungi dal Pokédex&quot; per i Giocatori
                      </span>
                    </div>
                    <p className="text-xs text-[var(--pr-text-muted)]">
                      Quando attivo, i Giocatori non possono aggiungere Pokémon
                      liberamente dal Pokédex: potranno ottenerli solo tramite
                      Cattura in Arena o tramite &quot;Regala Pokémon&quot; del
                      Master.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    disabled={isActionBusy('toggle-pokedex-lock')}
                    aria-checked={lockManualPokedexAdd}
                    onClick={() => void handleToggleLockPokedex()}
                    className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors disabled:opacity-50 ${
                      lockManualPokedexAdd
                        ? 'border-[var(--pr-accent-gold)] bg-amber-500/15 text-[var(--pr-accent-gold)] hover:bg-amber-500/25'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]'
                    }`}
                  >
                    {lockManualPokedexAdd ? (
                      <>
                        <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Bloccato (Solo Cattura / Regalo)</span>
                      </>
                    ) : (
                      <>
                        <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Libero (Clicca per bloccare)</span>
                      </>
                    )}
                  </button>
                </div>

                {isLive && roomDoc ? (
                  <>
      {/* Live Room Participants Overview & Controls for Master */}
      {isLive && roomDoc && (
        <section
          aria-label="Partecipanti nella Stanza"
          className="pr-card space-y-3 p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              <Users
                className="h-4 w-4 text-[var(--pr-accent-sky)]"
                aria-hidden="true"
              />
              <span>
                Controlli Live Partecipanti ({roomParticipants.length})
              </span>
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              {livingParticipantPokemonCount >= 2 && (
                <button
                  type="button"
                  disabled={isActionBusy('deploy-two-allies')}
                  onClick={() => void deployTwoAlliesToArena()}
                  className="pr-btn-secondary px-3 py-1.5 text-xs disabled:opacity-50"
                >
                  <PokeballIcon
                    size={13}
                    className="text-[var(--pr-accent-sky)]"
                  />
                  <span>Schiera 2 Alleati (2v2)</span>
                </button>
              )}
              <button
                type="button"
                disabled={isActionBusy('toggle-hide-enemy')}
                onClick={() => {
                  void runBusyAction('toggle-hide-enemy', async () => {
                    const ok = await setRoomHideEnemyDetails(
                      !roomDoc.hideEnemyDetails,
                    );
                    if (!ok) {
                      showMasterToast(
                        getLiveError(
                          'Impossibile aggiornare la visibilità dei nemici.',
                        ),
                        'error',
                      );
                    }
                  });
                }}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                  roomDoc.hideEnemyDetails
                    ? 'border-[var(--pr-accent-violet)]/60 bg-purple-500/15 text-[var(--pr-accent-violet)]'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)] hover:text-[var(--pr-text)]'
                }`}
              >
                {roomDoc.hideEnemyDetails ? (
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {roomDoc.hideEnemyDetails
                    ? 'PS Nemici Nascosti ai Giocatori'
                    : 'PS Nemici Visibili ai Giocatori'}
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {roomParticipants.map((p) => {
              const pTrainer = normalizeTrainer({
                name: p.trainerName,
                rank: p.trainerRank,
                badges: p.badges ?? 0,
                badgeList: p.badgeList ?? [],
                ribbons: p.ribbons ?? [],
                pokedex: p.pokedex,
                eggs: p.eggs ?? [],
              });
              const pRankEval = evaluateTrainerRankPromotion(
                pTrainer,
                p.team ?? [],
                p.pcBox ?? [],
              );
              const pEggCount = (p.eggs ?? []).length;
              return (
              <div
                key={p.playerId}
                className="pr-panel-inset space-y-2.5 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-bold text-[var(--pr-text)]">
                      {p.trainerName}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        p.role === 'master'
                          ? 'bg-amber-500/15 text-[var(--pr-accent-gold)]'
                          : 'bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]'
                      }`}
                    >
                      {p.role === 'master' ? 'Master' : 'Giocatore'}
                    </span>
                    <RankBadge rank={p.trainerRank} />
                    <span className="font-mono-num rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold text-[var(--pr-accent-gold)]">
                      ₽{(p.money ?? DEFAULT_ROOM_PLAYER_MONEY).toLocaleString('it-IT')}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={isActionBusy(`reward-money:${p.playerId}`)}
                      onClick={() => {
                        void runBusyAction(
                          `reward-money:${p.playerId}`,
                          async () => {
                            const ok = await grantRoomPlayerReward(p.playerId, {
                              moneyDelta: 500,
                            });
                            if (!ok) {
                              showMasterToast(
                                getLiveError(
                                  `Impossibile assegnare +₽500 a ${p.trainerName}.`,
                                ),
                                'error',
                              );
                              return;
                            }
                            showMasterToast(
                              `+₽500 assegnati a ${p.trainerName}.`,
                            );
                          },
                        );
                      }}
                      className="font-mono-num rounded border border-[var(--pr-accent-gold)]/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-gold)] hover:bg-amber-500/25 disabled:opacity-50"
                    >
                      +₽500
                    </button>
                    <button
                      type="button"
                      disabled={isActionBusy(`reward-item:${p.playerId}`)}
                      onClick={() => {
                        void runBusyAction(
                          `reward-item:${p.playerId}`,
                          async () => {
                            const ok = await grantRoomPlayerReward(p.playerId, {
                              itemId: rewardItemId,
                              itemQty: rewardItemQty,
                            });
                            if (!ok) {
                              showMasterToast(
                                getLiveError(
                                  `Impossibile assegnare oggetti a ${p.trainerName}.`,
                                ),
                                'error',
                              );
                              return;
                            }
                            showMasterToast(
                              `+${rewardItemQty}× ${
                                data.itemsMap[rewardItemId]?.nameIt ??
                                rewardItemId
                              } assegnato a ${p.trainerName}.`,
                            );
                          },
                        );
                      }}
                      className="rounded border border-[var(--pr-accent-emerald)]/45 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-[var(--pr-accent-emerald)] hover:bg-emerald-500/25 disabled:opacity-50"
                    >
                      +{rewardItemQty}× Oggetto
                    </button>
                  </div>
                </div>

                {/* Mini-riepilogo Medaglie / Fiocchi / Uova & Promozione Rango */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span
                    title={pRankEval.reasonIt}
                    className="font-mono-num inline-flex flex-wrap items-center gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1 text-[var(--pr-text)]"
                  >
                    <span className="inline-flex items-center gap-1">
                      <GymBadgeIcon
                        size={12}
                        className="text-[var(--pr-accent-gold)]"
                      />
                      <span>{pRankEval.badgeCount} Medaglie</span>
                    </span>
                    <span className="text-[var(--pr-text-subtle)]">•</span>
                    <span className="inline-flex items-center gap-1">
                      <ContestRibbonIcon
                        size={12}
                        className="text-[var(--pr-accent-violet)]"
                      />
                      <span>{pRankEval.ribbonCount} Fiocchi</span>
                    </span>
                    <span className="text-[var(--pr-text-subtle)]">•</span>
                    <span className="inline-flex items-center gap-1">
                      <Egg
                        className="h-3 w-3 text-[var(--pr-accent-emerald)]"
                        aria-hidden="true"
                      />
                      <span>{pEggCount} Uova</span>
                    </span>
                  </span>
                  {pRankEval.canPromote && pRankEval.nextRank && (
                    <span
                      title={pRankEval.reasonIt}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/65 bg-amber-500/15 px-2 py-1 font-bold text-[var(--pr-accent-gold)]"
                    >
                      <RankIcon rank={pRankEval.nextRank} size={13} />
                      <span>
                        Promozione pronta →{' '}
                        {RANK_CONFIGS[pRankEval.nextRank]?.nameIt ??
                          pRankEval.nextRank}
                      </span>
                    </span>
                  )}
                </div>

                {/* Azioni Ispezione / Modifica Master (Blocco 3.1-D) */}
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() =>
                      setInspectorTarget({
                        playerId: p.playerId,
                        initialTab: 'team',
                      })
                    }
                    className="pr-btn-secondary px-2.5 py-1 text-xs"
                  >
                    <PokeballIcon
                      size={13}
                      className="text-[var(--pr-accent-sky)]"
                    />
                    <span>
                      Squadra &amp; Box PC (
                      <span className="font-mono-num">
                        {(p.team ?? []).length}/6 • {(p.pcBox ?? []).length} Box
                      </span>
                      )
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setInspectorTarget({
                        playerId: p.playerId,
                        initialTab: 'trainer',
                      })
                    }
                    className="pr-btn-secondary px-2.5 py-1 text-xs"
                  >
                    <ClipboardList
                      className="h-3.5 w-3.5 text-[var(--pr-accent-gold)]"
                      aria-hidden="true"
                    />
                    <span>Scheda &amp; Zaino</span>
                  </button>
                </div>

                {(p.team ?? []).length === 0 ? (
                  <p className="text-xs text-[var(--pr-text-subtle)]">
                    Nessun Pokémon attivo.
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {(p.team ?? []).map((pkmn) => {
                      const sp = data.speciesMap[pkmn.speciesId];
                      const stats = sp
                        ? calculateDerivedStats(pkmn, sp, activeDefenseMode)
                        : null;
                      const maxHp = stats?.maxHp ?? pkmn.currentHp;
                      const refId = makeCombatantRef(
                        p.playerId,
                        pkmn.instanceId,
                      );
                      return (
                        <li
                          key={pkmn.instanceId}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex min-w-0 flex-wrap items-center gap-2">
                            <PokemonSprite
                              species={sp}
                              speciesId={pkmn.speciesId}
                              name={sp?.name ?? pkmn.nickname}
                              typeChart={data.typeChart}
                              size="xs"
                            />
                            <span className="truncate font-semibold text-[var(--pr-text)]">
                              {pkmn.nickname}
                            </span>
                            <RankBadge rank={pkmn.rank} />
                            <span className="font-mono-num inline-flex items-center gap-1 text-[var(--pr-text-muted)]">
                              <HpHeartIcon
                                size={11}
                                className="text-[var(--pr-accent-crimson)]"
                              />
                              <span>
                                {pkmn.currentHp}/{maxHp}
                              </span>
                              <span className="text-[var(--pr-text-subtle)]">
                                •
                              </span>
                              <WillShieldIcon
                                size={11}
                                className="text-[var(--pr-accent-violet)]"
                              />
                              <span>
                                {pkmn.currentWill}/{stats?.maxWill ?? pkmn.currentWill}
                              </span>
                              <span className="text-[var(--pr-text-subtle)]">
                                •
                              </span>
                              <span>PA {pkmn.trainingPoints}</span>
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              disabled={isActionBusy(`pkmn-pa:${refId}`)}
                              onClick={() => {
                                void runBusyAction(`pkmn-pa:${refId}`, async () => {
                                  const ok = await updateRoomPokemon(
                                    refId,
                                    (prev) => ({
                                      ...prev,
                                      trainingPoints: prev.trainingPoints + 1,
                                    }),
                                  );
                                  if (!ok) {
                                    showMasterToast(
                                      getLiveError('Impossibile aggiungere PA.'),
                                      'error',
                                    );
                                  }
                                });
                              }}
                              className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-gold)] hover:bg-amber-500/20 disabled:opacity-50"
                            >
                              +1 PA
                            </button>
                            <button
                              type="button"
                              disabled={isActionBusy(`pkmn-hp:${refId}`)}
                              onClick={() => {
                                void runBusyAction(`pkmn-hp:${refId}`, async () => {
                                  const ok = await updateRoomPokemon(
                                    refId,
                                    (prev) => ({
                                      ...prev,
                                      currentHp: Math.max(0, prev.currentHp - 1),
                                    }),
                                  );
                                  if (!ok) {
                                    showMasterToast(
                                      getLiveError('Impossibile aggiornare i PS.'),
                                      'error',
                                    );
                                  }
                                });
                              }}
                              className="rounded border border-red-500/35 bg-red-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-crimson)] hover:bg-red-500/20 disabled:opacity-50"
                            >
                              −1 PS
                            </button>
                            <button
                              type="button"
                              disabled={
                                !stats || isActionBusy(`pkmn-heal:${refId}`)
                              }
                              title={
                                !stats
                                  ? 'Specie mancante nel Pokédex: impossibile calcolare i PS massimi.'
                                  : 'Ripristina i PS al massimo e rimuove gli stati alterati'
                              }
                              onClick={() => {
                                if (!stats) return;
                                void runBusyAction(
                                  `pkmn-heal:${refId}`,
                                  async () => {
                                    const ok = await updateRoomPokemon(
                                      refId,
                                      (prev) => ({
                                        ...prev,
                                        currentHp: maxHp,
                                        statuses: [],
                                      }),
                                    );
                                    if (!ok) {
                                      showMasterToast(
                                        getLiveError(
                                          'Impossibile curare il Pokémon.',
                                        ),
                                        'error',
                                      );
                                    }
                                  },
                                );
                              }}
                              className="rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--pr-accent-emerald)] hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Cura
                            </button>
                            <button
                              type="button"
                              disabled={isActionBusy(`pkmn-att:${refId}`)}
                              onClick={() => {
                                void runBusyAction(
                                  `pkmn-att:${refId}`,
                                  async () => {
                                    const ok = await setRoomAttacker(refId);
                                    if (!ok) {
                                      showMasterToast(
                                        getLiveError(
                                          'Impossibile impostare l’Attaccante.',
                                        ),
                                        'error',
                                      );
                                      return;
                                    }
                                    setActiveTab('arena');
                                  },
                                );
                              }}
                              className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-50"
                            >
                              Att.
                            </button>
                            <button
                              type="button"
                              disabled={isActionBusy(`pkmn-def:${refId}`)}
                              onClick={() => {
                                void runBusyAction(
                                  `pkmn-def:${refId}`,
                                  async () => {
                                    const ok = await setRoomDefender(refId);
                                    if (!ok) {
                                      showMasterToast(
                                        getLiveError(
                                          'Impossibile impostare il Difensore.',
                                        ),
                                        'error',
                                      );
                                      return;
                                    }
                                    setActiveTab('arena');
                                  },
                                );
                              }}
                              className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)] disabled:opacity-50"
                            >
                              Dif.
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              );
            })}
          </div>
        </section>
      )}
                  </>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-4 text-xs text-[var(--pr-text-muted)]">
                    <div>
                      <p className="font-bold text-[var(--pr-text)]">
                        Modalità Offline (Sessione Locale)
                      </p>
                      <p className="mt-0.5 text-[var(--pr-text-muted)]">
                        Crea o entra in una Stanza Live per ispezionare e
                        modificare in tempo reale Squadre, Box PC, Schede e
                        Zaini dei tuoi Giocatori.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRoomDialogOpen(true)}
                      className="rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-2 text-xs font-bold text-[var(--pr-accent-gold)] hover:bg-amber-500/25"
                    >
                      Crea Stanza Live
                    </button>
                  </div>
                )}
              </div>
            )}

            {playersSubTab === 'gift' && (
              <section
                role="tabpanel"
                id={`${tabIdPrefix}-players-panel-gift`}
                aria-labelledby={`${tabIdPrefix}-players-tab-gift`}
                aria-label="Regala Pokémon a un Giocatore"
                className="pr-card space-y-4 border-[var(--pr-accent-emerald)]/40 p-4 sm:p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
                      <PokeballIcon
                        size={17}
                        className="text-[var(--pr-accent-emerald)]"
                      />
                      <span>Regala Pokémon (Starter, Premio o Evento)</span>
                    </h2>
                    <p className="text-xs text-[var(--pr-text-muted)]">
                      Genera un Pokémon pulito dal Pokédex e invialo direttamente
                      al giocatore scelto (registra automaticamente la cattura
                      nel suo Pokédex).
                    </p>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                      giftWillGoToPc
                        ? 'border-[var(--pr-accent-sky)]/50 bg-sky-500/15 text-[var(--pr-accent-sky)]'
                        : 'border-[var(--pr-accent-emerald)]/50 bg-emerald-500/15 text-[var(--pr-accent-emerald)]'
                    }`}
                  >
                    <PokeballIcon size={13} />
                    <span>
                      {giftWillGoToPc
                        ? `Destinazione: Box PC (Squadra piena ${giftTargetTeamLength}/6)`
                        : `Destinazione: In Squadra (${giftTargetTeamLength}/6)`}
                    </span>
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                  <div className="space-y-3 lg:col-span-7">
                    <SpeciesPicker
                      pokedex={data.pokedex}
                      typeChart={data.typeChart}
                      selectedSpeciesId={giftSpeciesId}
                      onSelect={(sp) => setGiftSpeciesId(sp.id)}
                      idPrefix="master-gift-species"
                      label="Specie da Regalare"
                    />
                  </div>

                  <div className="space-y-3 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-4 lg:col-span-5">
                    <div>
                      <label
                        htmlFor="gift-target-player"
                        className="mb-1 block text-xs font-bold text-[var(--pr-text)]"
                      >
                        Destinatario
                      </label>
                      {isLive ? (
                        <select
                          id="gift-target-player"
                          value={resolvedGiftTargetPlayer?.playerId ?? ''}
                          onChange={(e) => setGiftTargetPlayerId(e.target.value)}
                          className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-2 text-xs text-[var(--pr-text)]"
                        >
                          {liveGiftCandidates.map((p) => (
                            <option key={p.playerId} value={p.playerId}>
                              {p.trainerName} ({p.role === 'master' ? 'Master' : 'Giocatore'} • Squadra {(p.team ?? []).length}/6)
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-2 text-xs font-semibold text-[var(--pr-text)]">
                          Sessione Locale ({localTrainer.name} • Squadra 
                          {team.length}/6)
                        </div>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="gift-rank"
                        className="mb-1 block text-xs font-bold text-[var(--pr-text)]"
                      >
                        Rango Iniziale
                      </label>
                      <select
                        id="gift-rank"
                        value={giftRank}
                        onChange={(e) => setGiftRank(e.target.value as RankId)}
                        className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-2 text-xs text-[var(--pr-text)]"
                      >
                        {RANK_ORDER.map((r) => (
                          <option key={r} value={r}>
                            {(RANK_CONFIGS[r] ?? RANK_CONFIGS.starter).nameIt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="gift-nickname"
                        className="mb-1 block text-xs font-bold text-[var(--pr-text)]"
                      >
                        Soprannome (opzionale)
                      </label>
                      <input
                        id="gift-nickname"
                        type="text"
                        value={giftNickname}
                        onChange={(e) => setGiftNickname(e.target.value)}
                        placeholder={`Lascia vuoto per "${data.speciesMap[giftSpeciesId]?.name ?? 'nome specie'}"`}
                        className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-2 text-xs text-[var(--pr-text)]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="gift-source-label"
                        className="mb-1 block text-xs font-bold text-[var(--pr-text)]"
                      >
                        Origine / Motivazione (opzionale)
                      </label>
                      <input
                        id="gift-source-label"
                        type="text"
                        value={giftSourceLabel}
                        onChange={(e) => setGiftSourceLabel(e.target.value)}
                        placeholder="Es. Regalo del Prof. Oak"
                        className="w-full rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-3 py-2 text-xs text-[var(--pr-text)]"
                      />
                    </div>

                    {data.speciesMap[giftSpeciesId] && (
                      <div className="flex items-center gap-3 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface)] p-2.5">
                        <PokemonSprite
                          species={data.speciesMap[giftSpeciesId]}
                          speciesId={giftSpeciesId}
                          name={data.speciesMap[giftSpeciesId].name}
                          typeChart={data.typeChart}
                          size="sm"
                        />
                        <div className="min-w-0 text-xs">
                          <div className="font-bold text-[var(--pr-text)]">
                            {giftNickname.trim() ||
                              data.speciesMap[giftSpeciesId].name}
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1">
                            <RankBadge rank={giftRank} />
                            {data.speciesMap[giftSpeciesId].types.map((t) => (
                              <TypeBadge
                                key={t}
                                type={t}
                                typeChart={data.typeChart}
                              />
                            ))}
                          </div>
                        </div>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={
                        giftBusy ||
                        !data.speciesMap[giftSpeciesId] ||
                        (isLive && !resolvedGiftTargetPlayer)
                      }
                      onClick={() => void handleGiftPokemon()}
                      className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition-colors hover:bg-emerald-400 disabled:opacity-40"
                    >
                      <Gift className="h-4 w-4" aria-hidden="true" />
                      <span>
                        {giftBusy
                          ? 'Invio in corso...'
                          : '🎁 Genera e Invia Pokémon'}
                      </span>
                    </button>
                  </div>
                </div>
              </section>
            )}

            {playersSubTab === 'rewards' && (
              <div
                role="tabpanel"
                id={`${tabIdPrefix}-players-panel-rewards`}
                aria-labelledby={`${tabIdPrefix}-players-tab-rewards`}
                className="space-y-4"
              >
      {/* Blocco 2 (alpha-1.1.S): Ricompense / Spese di Gruppo (Live & Locale) */}
      <section
        aria-label="Ricompense e Spese di Gruppo"
        className="pr-card space-y-3 p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display flex items-center gap-2 text-base font-bold text-[var(--pr-text)]">
              <Gift
                className="h-4 w-4 text-[var(--pr-accent-gold)]"
                aria-hidden="true"
              />
              <span>Ricompense / Spese di Gruppo</span>
            </h2>
            <p className="text-xs text-[var(--pr-text-muted)]">
              Assegna o scala Pokédollari (₽), +PA alla squadra attiva e quantità
              N di oggetti in un clic{isLive ? ' ai giocatori selezionati' : ' in sessione locale'}.
            </p>
          </div>
          {!isLive && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono-num inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/45 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-gold)]">
                <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {localTrainer.name}: ₽
                  {localTrainer.money.toLocaleString('it-IT')} • {team.length}{' '}
                  Pokémon
                </span>
              </span>
              <span className="font-mono-num inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-2 py-1 text-[11px] font-semibold text-[var(--pr-text)]">
                <span className="inline-flex items-center gap-1">
                  <GymBadgeIcon
                    size={12}
                    className="text-[var(--pr-accent-gold)]"
                  />
                  <span>{localRankEval.badgeCount}</span>
                </span>
                <span className="text-[var(--pr-text-subtle)]">•</span>
                <span className="inline-flex items-center gap-1">
                  <ContestRibbonIcon
                    size={12}
                    className="text-[var(--pr-accent-violet)]"
                  />
                  <span>{localRankEval.ribbonCount}</span>
                </span>
                <span className="text-[var(--pr-text-subtle)]">•</span>
                <span className="inline-flex items-center gap-1">
                  <Egg
                    className="h-3 w-3 text-[var(--pr-accent-emerald)]"
                    aria-hidden="true"
                  />
                  <span>{(localTrainer.eggs ?? []).length}</span>
                </span>
              </span>
              {localRankEval.canPromote && localRankEval.nextRank && (
                <span
                  title={localRankEval.reasonIt}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--pr-accent-gold)]/65 bg-amber-500/15 px-2 py-1 text-[11px] font-bold text-[var(--pr-accent-gold)]"
                >
                  <RankIcon rank={localRankEval.nextRank} size={13} />
                  <span>
                    Promozione pronta →{' '}
                    {RANK_CONFIGS[localRankEval.nextRank]?.nameIt ??
                      localRankEval.nextRank}
                  </span>
                </span>
              )}
            </div>
          )}
        </div>

        {isLive && roomParticipants.length > 0 && (
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[var(--pr-text-muted)]">
                Destinatari ({effectiveRewardTargetIds.length}/
                {roomParticipants.length}):
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setSelectedRewardPlayerIds(
                      roomParticipants
                        .filter((p) => p.role === 'player')
                        .map((p) => p.playerId),
                    )
                  }
                  className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  Solo Giocatori
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedRewardPlayerIds(
                      roomParticipants.map((p) => p.playerId),
                    )
                  }
                  className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-0.5 text-[11px] font-semibold text-[var(--pr-text)] hover:bg-[var(--pr-surface-hover)]"
                >
                  Tutta la Stanza
                </button>
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {roomParticipants.map((p) => {
                const checked = effectiveRewardTargetIds.includes(p.playerId);
                const pMoney = p.money ?? DEFAULT_ROOM_PLAYER_MONEY;
                return (
                  <button
                    key={p.playerId}
                    type="button"
                    aria-pressed={checked}
                    onClick={() => toggleRewardTarget(p.playerId)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                      checked
                        ? 'border-amber-400/60 bg-amber-500/20 text-[var(--pr-accent-gold)]'
                        : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:text-[var(--pr-text)]'
                    }`}
                  >
                    <span>{checked ? '✓' : '○'}</span>
                    <span>{p.trainerName}</span>
                    <span className="font-mono-num text-[11px] opacity-80">
                      (₽{pMoney.toLocaleString('it-IT')})
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {/* Pokédollari (+ premio / - spesa) */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex items-center justify-between font-semibold text-[var(--pr-text)]">
              <span>Pokédollari (+Premio / −Spesa)</span>
              <div className="flex gap-1">
                {[1000, 500, -200, -500].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setGroupMoneyDraft(String(preset))}
                    className="font-mono-num rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    {preset > 0 ? `+${preset}` : preset}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-1.5">
              <input
                type="number"
                step={50}
                value={groupMoneyDraft}
                onChange={(e) => setGroupMoneyDraft(e.target.value)}
                onBlur={() => setGroupMoneyDraft(String(parsedGroupMoneyDelta))}
                aria-label="Importo Pokédollari premio o spesa"
                className="font-mono-num min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
              />
              <button
                type="button"
                disabled={
                  parsedGroupMoneyDelta === 0 || isActionBusy('group-reward')
                }
                onClick={() =>
                  void handleExecuteGroupReward({
                    moneyDelta: parsedGroupMoneyDelta,
                  })
                }
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-40 ${
                  parsedGroupMoneyDelta < 0
                    ? 'bg-red-500/20 text-[var(--pr-accent-crimson)] hover:bg-red-500/30'
                    : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                }`}
              >
                {parsedGroupMoneyDelta < 0 ? 'Addebita ₽' : 'Assegna ₽'}
              </button>
            </div>
          </div>

          {/* +PA Squadra Attiva */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <div className="flex items-center justify-between font-semibold text-[var(--pr-text)]">
              <span>Punti Allenamento (+PA Squadra)</span>
              <div className="flex gap-1">
                {[1, 2, 3].map((tp) => (
                  <button
                    key={tp}
                    type="button"
                    onClick={() => setGroupTpDelta(tp)}
                    className="font-mono-num rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-1.5 py-0.5 text-[10px] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                  >
                    +{tp} PA
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-1.5">
              <input
                type="number"
                min={1}
                max={30}
                value={groupTpDelta}
                onChange={(e) =>
                  setGroupTpDelta(
                    Math.max(1, Math.min(30, Math.trunc(Number(e.target.value) || 1))),
                  )
                }
                aria-label="Punti Allenamento da assegnare alla squadra"
                className="font-mono-num w-20 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
              />
              <button
                type="button"
                disabled={isActionBusy('group-reward')}
                onClick={() =>
                  void handleExecuteGroupReward({ tpDelta: groupTpDelta })
                }
                className="flex-1 rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-sky-500/30 disabled:opacity-40"
              >
                +{groupTpDelta} PA Squadra
              </button>
              <button
                type="button"
                disabled={isActionBusy('group-reward')}
                title="Assegna sia i Pokédollari che i PA impostati in un solo clic"
                onClick={() =>
                  void handleExecuteGroupReward({
                    moneyDelta: parsedGroupMoneyDelta,
                    tpDelta: groupTpDelta,
                  })
                }
                className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-gold)] hover:bg-amber-500/25 disabled:opacity-40"
              >
                ₽ + PA
              </button>
            </div>
          </div>

          {/* Quantità N Oggetto */}
          <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3 text-xs">
            <label
              htmlFor="master-reward-item"
              className="block font-semibold text-[var(--pr-text)]"
            >
              Oggetto dallo Zaino / Catalogo (N×)
            </label>
            <div className="flex gap-1.5">
              <select
                id="master-reward-item"
                value={rewardItemId}
                onChange={(e) => setRewardItemId(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1.5 text-xs text-[var(--pr-text)]"
              >
                {data.items.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.nameIt}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={1}
                max={99}
                value={rewardItemQty}
                onChange={(e) =>
                  setRewardItemQty(
                    Math.max(1, Math.min(99, Math.trunc(Number(e.target.value) || 1))),
                  )
                }
                aria-label="Quantità oggetto da assegnare"
                className="font-mono-num w-14 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1.5 text-xs text-[var(--pr-text)]"
              />
              <button
                type="button"
                disabled={isActionBusy('group-reward')}
                onClick={() =>
                  void handleExecuteGroupReward({
                    itemId: rewardItemId,
                    itemQty: rewardItemQty,
                  })
                }
                className="rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-xs font-bold text-[var(--pr-accent-emerald)] hover:bg-emerald-500/30 disabled:opacity-40"
              >
                +{rewardItemQty}×
              </button>
            </div>
          </div>
        </div>

        {/* Blocco 3.0-J (B): Consegna 1-clic Medaglie, Fiocchi & Uova */}
        <div className="pr-panel-inset space-y-3 border-[var(--pr-accent-gold)]/35 p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-display inline-flex items-center gap-1.5 font-bold text-[var(--pr-text)]">
              <GymBadgeIcon
                size={15}
                className="text-[var(--pr-accent-gold)]"
              />
              <ContestRibbonIcon
                size={15}
                className="text-[var(--pr-accent-violet)]"
              />
              <span>Medaglie, Fiocchi &amp; Uova (1-clic)</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {isLive ? (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]">
                  <span>Destinatario:</span>
                  <select
                    aria-label="Destinatario Medaglie, Fiocchi e Uova"
                    value={effectiveAwardTargetId}
                    onChange={(e) => setAwardTargetId(e.target.value)}
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                  >
                    <option value="all">Tutti i giocatori</option>
                    {roomParticipants.map((p) => (
                      <option key={`award-tgt-${p.playerId}`} value={p.playerId}>
                        {p.trainerName}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <span className="text-[11px] text-[var(--pr-text-muted)]">
                  Destinatario: <strong className="text-[var(--pr-text)]">{localTrainer.name}</strong>
                </span>
              )}
              <button
                type="button"
                aria-expanded={eggPanelOpen}
                onClick={() => setEggPanelOpen((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                  eggPanelOpen
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-[var(--pr-accent-emerald)]'
                    : 'border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]'
                }`}
              >
                <Egg className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{eggPanelOpen ? 'Chiudi Uovo' : '🥚 Consegna Uovo'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {/* Medaglia di Palestra */}
            <div className="flex gap-1.5">
              <input
                type="text"
                value={badgeNameInput}
                onChange={(e) => setBadgeNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAwardBadge();
                  }
                }}
                placeholder="Medaglia Palestra (es. Medaglia Sasso)"
                aria-label="Nome Medaglia di Palestra"
                className="min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
              />
              <button
                type="button"
                disabled={isActionBusy('award-badge')}
                onClick={() => void handleAwardBadge()}
                className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                + Consegna Medaglia
              </button>
            </div>

            {/* Fiocco Gara */}
            <div className="flex gap-1.5">
              <input
                type="text"
                value={ribbonNameInput}
                onChange={(e) => setRibbonNameInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAwardRibbon();
                  }
                }}
                placeholder="Fiocco Gara (es. Fiocco Bellezza)"
                aria-label="Nome Fiocco Gara"
                className="min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
              />
              <button
                type="button"
                disabled={isActionBusy('award-ribbon')}
                onClick={() => void handleAwardRibbon()}
                className="shrink-0 rounded-lg bg-pink-500/25 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-crimson)] hover:bg-pink-500/35 disabled:opacity-50"
              >
                + Consegna Fiocco
              </button>
            </div>
          </div>

          {/* Uovo Pokémon (opzionale, collassabile) */}
          {eggPanelOpen && (
            <div className="space-y-2.5 rounded-xl border border-emerald-500/30 bg-[var(--pr-surface)] p-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto]">
                <input
                  type="text"
                  value={eggLabelInput}
                  onChange={(e) => setEggLabelInput(e.target.value)}
                  placeholder="Etichetta Uovo (es. Uovo Misterioso)"
                  aria-label="Etichetta Uovo Pokémon"
                  className="min-w-0 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs text-[var(--pr-text)] placeholder:text-[var(--pr-text-subtle)]"
                />
                <label className="inline-flex items-center gap-1.5 text-[11px] text-[var(--pr-text-muted)]">
                  <span>Giorni schiusa:</span>
                  <input
                    type="number"
                    min={1}
                    max={99}
                    value={eggDaysInput}
                    onChange={(e) =>
                      setEggDaysInput(
                        Math.max(1, Math.min(99, Math.trunc(Number(e.target.value) || 5))),
                      )
                    }
                    aria-label="Giorni alla schiusa dell'Uovo"
                    className="font-mono-num w-16 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-1.5 text-xs text-[var(--pr-text)]"
                  />
                </label>
                <button
                  type="button"
                  disabled={isActionBusy('award-egg')}
                  onClick={() => void handleAwardEgg()}
                  className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
                >
                  + Consegna Uovo
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--pr-text-muted)]">
                  <span>
                    Specie opzionale:{' '}
                    <strong className="text-[var(--pr-text)]">
                      {eggSpeciesId
                        ? (data.speciesMap[eggSpeciesId]?.name ?? eggSpeciesId)
                        : 'Specie segreta (nessuna selezionata)'}
                    </strong>
                  </span>
                  {eggSpeciesId && (
                    <button
                      type="button"
                      onClick={() => setEggSpeciesId('')}
                      className="rounded border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2 py-0.5 text-[10px] font-semibold text-[var(--pr-text-muted)] hover:bg-[var(--pr-surface-hover)]"
                    >
                      Imposta specie segreta
                    </button>
                  )}
                </div>
                <SpeciesPicker
                  pokedex={data.pokedex}
                  typeChart={data.typeChart}
                  selectedSpeciesId={eggSpeciesId}
                  onSelect={(sp) => setEggSpeciesId(sp.id)}
                  idPrefix="master-egg-species"
                  label="Specie Uovo (opzionale — lascia vuoto per specie segreta)"
                />
              </div>
            </div>
          )}
        </div>
      </section>
      {/* Scambio Pokédollari, Oggetti & Pokémon nella Stanza Live */}
      {isLive && roomDoc && Object.keys(roomDoc.players ?? {}).length >= 2 && (
        <section className="space-y-3 rounded-2xl border border-[var(--pr-border)] bg-[var(--pr-surface)] p-4">
          <h2 className="font-display flex items-center gap-2 text-sm font-bold text-[var(--pr-text)]">
            <RefreshCw className="h-4 w-4 text-[var(--pr-accent-sky)]" aria-hidden="true" />
            Trasferimenti Rapidi (₽ &amp; Oggetti) e Scambio Pokémon nella Stanza Live
          </h2>

          {(() => {
            const players = Object.values(roomDoc.players);
            const pA =
              players.find((p) => p.playerId === tradeFromId) ?? players[0];
            const pB =
              players.find((p) => p.playerId === tradeToId) ??
              players.find((p) => p.playerId !== pA?.playerId) ??
              players[1];
            if (!pA || !pB) return null;
            const pATeam = pA.team ?? [];
            const pBTeam = pB.team ?? [];
            const pkmnA =
              pATeam.find((x) => x.instanceId === tradePkmnAId) ?? pATeam[0];
            const pkmnB =
              pBTeam.find((x) => x.instanceId === tradePkmnBId) ?? pBTeam[0];
            const pAMoney = pA.money ?? DEFAULT_ROOM_PLAYER_MONEY;
            const pBMoney = pB.money ?? DEFAULT_ROOM_PLAYER_MONEY;
            const isSameTradePlayer = pA.playerId === pB.playerId;

            return (
              <div className="space-y-3">
                {/* Selettore condiviso Da -> A */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    aria-label="Da Giocatore"
                    value={pA.playerId}
                    onChange={(e) => setTradeFromId(e.target.value)}
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
                  >
                    {players.map((p) => (
                      <option key={p.playerId} value={p.playerId}>
                        Da: {p.trainerName} (₽
                        {(p.money ?? DEFAULT_ROOM_PLAYER_MONEY).toLocaleString(
                          'it-IT',
                        )}
                        )
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="A Giocatore"
                    value={pB.playerId}
                    onChange={(e) => setTradeToId(e.target.value)}
                    className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface-inset)] px-2.5 py-1.5 text-xs text-[var(--pr-text)]"
                  >
                    {players.map((p) => (
                      <option key={p.playerId} value={p.playerId}>
                        A: {p.trainerName} (₽
                        {(p.money ?? DEFAULT_ROOM_PLAYER_MONEY).toLocaleString(
                          'it-IT',
                        )}
                        )
                      </option>
                    ))}
                  </select>
                </div>

                {isSameTradePlayer && (
                  <p
                    role="alert"
                    className="rounded-lg border border-[var(--pr-accent-gold)]/45 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-[var(--pr-accent-gold)]"
                  >
                    Seleziona due giocatori diversi per effettuare un trasferimento o uno scambio.
                  </p>
                )}

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {/* Trasferisci Pokédollari */}
                  <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      <span>Trasferisci ₽</span>
                      <span className="font-mono-num text-[var(--pr-accent-gold)]">
                        ₽{pAMoney} → ₽{pBMoney}
                      </span>
                    </div>
                    <div className="flex gap-1.5">
                      <input
                        type="number"
                        min={1}
                        step={50}
                        value={tradeMoneyAmount}
                        onChange={(e) =>
                          setTradeMoneyAmount(
                            Math.max(1, Math.trunc(Number(e.target.value) || 1)),
                          )
                        }
                        aria-label="Importo Pokédollari da trasferire"
                        className="font-mono-num min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                      />
                      <button
                        type="button"
                        disabled={
                          isSameTradePlayer || isActionBusy('trade-money')
                        }
                        onClick={() => {
                          if (isSameTradePlayer) return;
                          void runBusyAction('trade-money', async () => {
                            const res = await tradeRoomMoney(
                              pA.playerId,
                              pB.playerId,
                              tradeMoneyAmount,
                            );
                            if (res.ok) {
                              const msg = `💸 Trasferimento: ${pA.trainerName} invia ₽${tradeMoneyAmount.toLocaleString('it-IT')} a ${pB.trainerName}.`;
                              showMasterToast(msg);
                              void appendRoomLog('info', msg);
                            } else {
                              showMasterToast(
                                res.errorIt ??
                                  'Trasferimento Pokédollari fallito.',
                                'error',
                              );
                            }
                          });
                        }}
                        className="rounded-lg bg-amber-500/20 px-3 py-1 text-xs font-bold text-[var(--pr-accent-gold)] hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Invia ₽
                      </button>
                    </div>
                  </div>

                  {/* Trasferisci Oggetti con quantità */}
                  <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      Trasferisci Oggetti (qty)
                    </div>
                    <div className="flex gap-1.5">
                      <select
                        aria-label="Oggetto da scambiare"
                        value={tradeItemId}
                        onChange={(e) => setTradeItemId(e.target.value)}
                        className="min-w-0 flex-1 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                      >
                        {data.items.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.nameIt} (disp.: {pA.inventory?.[it.id] ?? 0})
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={tradeItemQty}
                        onChange={(e) =>
                          setTradeItemQty(
                            Math.max(
                              1,
                              Math.min(99, Math.trunc(Number(e.target.value) || 1)),
                            ),
                          )
                        }
                        aria-label="Quantità oggetto da trasferire"
                        className="font-mono-num w-14 rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                      />
                      <button
                        type="button"
                        disabled={
                          isSameTradePlayer || isActionBusy('trade-item')
                        }
                        onClick={() => {
                          if (isSameTradePlayer) return;
                          void runBusyAction('trade-item', async () => {
                            const res = await tradeRoomItem(
                              pA.playerId,
                              pB.playerId,
                              tradeItemId,
                              tradeItemQty,
                            );
                            if (res.ok) {
                              const itemName =
                                data.itemsMap[tradeItemId]?.nameIt ??
                                tradeItemId;
                              const msg = `🎒 Scambio: ${pA.trainerName} passa ${tradeItemQty}× ${itemName} a ${pB.trainerName}.`;
                              showMasterToast(msg);
                              void appendRoomLog('info', msg);
                            } else {
                              showMasterToast(
                                res.errorIt ?? 'Scambio fallito.',
                                'error',
                              );
                            }
                          });
                        }}
                        className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-bold text-[var(--pr-accent-emerald)] hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        ×{tradeItemQty}
                      </button>
                    </div>
                  </div>

                  {/* Scambio Pokémon */}
                  <div className="space-y-2 rounded-xl border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pr-text-muted)]">
                      Scambia Pokémon (con check Evoluzione da Scambio)
                    </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Pokémon Giocatore A"
                      value={pkmnA?.instanceId ?? ''}
                      onChange={(e) => setTradePkmnAId(e.target.value)}
                      className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                    >
                      {pATeam.length === 0 ? (
                        <option value="" disabled>
                          — Nessun Pokémon in squadra —
                        </option>
                      ) : (
                        pATeam.map((pk) => (
                          <option key={pk.instanceId} value={pk.instanceId}>
                            {pA.trainerName}: {pk.nickname}
                          </option>
                        ))
                      )}
                    </select>
                    <select
                      aria-label="Pokémon Giocatore B"
                      value={pkmnB?.instanceId ?? ''}
                      onChange={(e) => setTradePkmnBId(e.target.value)}
                      className="rounded-lg border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] px-2 py-1 text-xs text-[var(--pr-text)]"
                    >
                      {pBTeam.length === 0 ? (
                        <option value="" disabled>
                          — Nessun Pokémon in squadra —
                        </option>
                      ) : (
                        pBTeam.map((pk) => (
                          <option key={pk.instanceId} value={pk.instanceId}>
                            {pB.trainerName}: {pk.nickname}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={
                      isSameTradePlayer ||
                      !pkmnA ||
                      !pkmnB ||
                      isActionBusy('trade-pokemon')
                    }
                    onClick={() => {
                      if (isSameTradePlayer || !pkmnA || !pkmnB) return;
                      void runBusyAction('trade-pokemon', async () => {
                        const res = await tradeRoomPokemon(
                          pA.playerId,
                          pkmnA.instanceId,
                          pB.playerId,
                          pkmnB.instanceId,
                          data.speciesMap,
                        );
                        if (res.ok) {
                          const evoNote =
                            res.tradeEvoNames && res.tradeEvoNames.length > 0
                              ? ` ✨ EVOLUZIONE DA SCAMBIO SBLOCCATA per: ${res.tradeEvoNames.join(', ')}!`
                              : '';
                          const msg = `🔄 Scambio Pokémon: ${pA.trainerName} (${pkmnA.nickname}) ⇄ ${pB.trainerName} (${pkmnB.nickname}).${evoNote}`;
                          showMasterToast(msg);
                          void appendRoomLog('info', msg);
                        } else {
                          showMasterToast(
                            res.errorIt ?? 'Scambio Pokémon fallito.',
                            'error',
                          );
                        }
                      });
                    }}
                    className="w-full rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-bold text-[var(--pr-accent-sky)] hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Esegui Scambio Pokémon
                  </button>
                  </div>
                </div>
              </div>
            );
          })()}
        </section>
      )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modale Ispezione / Modifica Master di Giocatore Live */}
      <MasterPlayerInspectorDialog
        open={Boolean(inspectorTarget && inspectedPlayer)}
        onClose={() => setInspectorTarget(null)}
        player={inspectedPlayer}
        initialTab={inspectorTarget?.initialTab ?? 'team'}
        data={data}
        defenseMode={activeDefenseMode}
      />
    </div>
  );
}
