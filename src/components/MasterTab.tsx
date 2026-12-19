import { useEffect, useRef, useState } from 'react';
import {
  Award,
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
  Flag,
  Gift,
  HardDrive,
  Heart,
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
import { updateRoomFields } from '../services/roomService';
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
import { PokemonSprite } from './PokemonSprite';
import { RankBadge } from './RankBadge';
import { SpeciesPicker } from './SpeciesPicker';
import { TypeBadge } from './TypeBadge';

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
  const roomDoc = useRoomStore((s) => s.roomDoc);
  const addRoomWild = useRoomStore((s) => s.addRoomWild);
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
      (roomStatus === 'connected' || roomStatus === 'reconnecting'),
  );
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
  const activeWildRoster = isLive && roomDoc ? roomDoc.wildRoster : wildRoster;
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
  const [pokeCenterIncludePcBox, setPokeCenterIncludePcBox] =
    useState<boolean>(false);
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
  const [pinnedDraft, setPinnedDraft] = useState<string | null>(null);
  const [newObjectiveText, setNewObjectiveText] = useState<string>('');
  const [newEntryTitle, setNewEntryTitle] = useState<string>('');
  const [newEntryCategory, setNewEntryCategory] =
    useState<CampaignJournalEntry['category']>('note');
  const [newEntryBody, setNewEntryBody] = useState<string>('');

  // Blocco 3.0-J: Snapshot JSON Stanza Live
  const [snapshotStatusMsg, setSnapshotStatusMsg] = useState<{
    kind: 'ok' | 'error';
    text: string;
  } | null>(null);
  const [pendingSnapshot, setPendingSnapshot] = useState<{
    rawJson: string;
    snapshot: LiveRoomCampaignSnapshot;
  } | null>(null);
  const [snapshotRestoring, setSnapshotRestoring] = useState<boolean>(false);

  const [rewardItemId, setRewardItemId] = useState<string>(
    data.items[0]?.id ?? 'poke-ball',
  );
  const [rewardItemQty, setRewardItemQty] = useState<number>(1);
  const [groupMoneyDelta, setGroupMoneyDelta] = useState<number>(500);
  const [groupTpDelta, setGroupTpDelta] = useState<number>(1);
  const [selectedRewardPlayerIds, setSelectedRewardPlayerIds] = useState<
    string[] | null
  >(null);
  const [consumeRestFood, setConsumeRestFood] = useState<boolean>(true);
  const [sceneReminders, setSceneReminders] = useState<
    NarrativeAbilityReminder[]
  >([]);
  const [masterToast, setMasterToast] = useState<string | null>(null);

  // Blocco 2A (alpha-1.2.S): Richiedi Azione / Tiro ai giocatori
  const [reqTargetMode, setReqTargetMode] = useState<'all' | 'custom'>('all');
  const [reqTargetIds, setReqTargetIds] = useState<string[]>([]);
  const [reqSubject, setReqSubject] = useState<MasterRequestSubject>('pokemon');
  const [reqReason, setReqReason] = useState<string>('');
  const [reqAttr, setReqAttr] = useState<AttributeOrTraitKey>('insight');
  const [reqSkill, setReqSkill] = useState<SkillKey | ''>('alert');
  const [reqModifier, setReqModifier] = useState<number>(0);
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
  const accordionRefs = useRef<
    Record<MasterAccordionId, HTMLDivElement | null>
  >({
    scene: null,
    wild: null,
    npc: null,
    toolkit: null,
    players: null,
  });

  // Blocco 3.1-D: Modale Ispezione/Modifica Giocatori Master
  const [inspectorTarget, setInspectorTarget] = useState<{
    playerId: string;
    initialTab: MasterInspectorTab;
  } | null>(null);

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

  const initialSpecies = data.speciesMap.pidgey ?? data.pokedex[0];
  const [speciesId, setSpeciesId] = useState<string>(initialSpecies.id);
  const [rank, setRank] = useState<RankId>(initialSpecies.suggestedRank);
  const [archetype, setArchetype] = useState<WildArchetype>('balanced');
  const [nickname, setNickname] = useState('');
  const [isAlpha, setIsAlpha] = useState(false);
  const [specialWildTag, setSpecialWildTag] = useState<
    'none' | 'boss' | 'shadow' | 'uncatchable'
  >('none');

  // Blocco 3.1-D: Regala Pokémon
  const [giftTargetPlayerId, setGiftTargetPlayerId] = useState<string>('');
  const [giftSpeciesId, setGiftSpeciesId] = useState<string>(
    data.speciesMap.bulbasaur?.id ?? initialSpecies.id,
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

  useEffect(() => {
    const handleMasterSection = (ev: Event) => {
      const detail = (ev as CustomEvent<MasterSectionEventDetail>).detail;
      const section = detail?.section;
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
      window.requestAnimationFrame(() => {
        accordionRefs.current[accId]?.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      });
    };

    window.addEventListener(MASTER_SECTION_EVENT, handleMasterSection);
    return () => {
      window.removeEventListener(MASTER_SECTION_EVENT, handleMasterSection);
    };
  }, []);

  const [preview, setPreview] = useState<PokemonInstance>(() =>
    generateWildPokemon(
      initialSpecies,
      initialSpecies.suggestedRank,
      data.movesMap,
      { defenseMode: activeDefenseMode },
    ),
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  const handleGenerate = (e?: React.FormEvent) => {
    e?.preventDefault();
    const sp = data.speciesMap[speciesId];
    if (!sp) return;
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

  const handleSaveWild = (pokemon: PokemonInstance) => {
    if (isLive) {
      void addRoomWild(pokemon);
    } else {
      addWildPokemon(pokemon);
    }
    setSavedNotice(
      isLive
        ? `${pokemon.nickname} salvato negli Incontri della Stanza ${roomCode}.`
        : `${pokemon.nickname} salvato negli Incontri.`,
    );
  };

  const handleSendWildToArena = (
    pokemon: PokemonInstance,
    explicitNpcTrainerId?: string | null,
  ) => {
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
      void (async () => {
        await sendRoomWildToArena(pokemon);
        if (resolvedNpc) {
          await deployRoomNpcReplacement({
            npcTrainerId: resolvedNpc.id,
            nextPokemonId: pokemon.instanceId,
            slot: 'defender',
            updatedNextPokemon: pokemon,
          });
        }
      })();
      setActiveTab('arena');
    } else {
      sendWildToArenaAsDefender(pokemon);
      if (resolvedNpc) {
        deployNpcReplacement({
          npcTrainerId: resolvedNpc.id,
          nextPokemonId: pokemon.instanceId,
          slot: 'defender',
          updatedNextPokemon: pokemon,
        });
      }
    }
  };

  const handleDeleteWild = (instanceId: string) => {
    if (isLive) {
      void removeRoomWild(instanceId);
    } else {
      removeWildPokemon(instanceId);
    }
  };

  const previewSpecies = data.speciesMap[preview.speciesId];
  const previewDerived = previewSpecies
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
        (sum, p) => sum + p.team.filter((pkmn) => pkmn.currentHp > 0).length,
        0,
      )
    : team.filter((pkmn) => pkmn.currentHp > 0).length;

  const saveWildBatch = async (pokemons: PokemonInstance[]): Promise<void> => {
    const existingIds = new Set(activeWildRoster.map((w) => w.instanceId));
    for (const pkmn of pokemons) {
      if (existingIds.has(pkmn.instanceId)) continue;
      existingIds.add(pkmn.instanceId);
      if (isLive) {
        await addRoomWild(pkmn);
      } else {
        addWildPokemon(pkmn);
      }
    }
  };

  const buildMasterCombatantsMap = (
    extraById?: Record<string, PokemonInstance>,
  ): Record<string, PokemonInstance> => {
    const map: Record<string, PokemonInstance> = {};
    if (isLive) {
      for (const p of roomParticipants) {
        for (const pkmn of p.team) {
          map[makeCombatantRef(p.playerId, pkmn.instanceId)] = pkmn;
        }
      }
      for (const w of activeWildRoster) {
        map[makeCombatantRef('wild', w.instanceId)] = w;
      }
      for (const npc of activeNpcRoster) {
        for (const pkmn of npc.team) {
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
        for (const pkmn of npc.team) {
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
          const firstAlive = p.team.find(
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
            for (const pkmn of p.team) {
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
  }): Promise<void> => {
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
    if (dedupedFoes.length === 0) return;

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
      if (npcTrainerId) {
        await updateRoomFields(roomCode, {
          'arena.activeNpcTrainerId': npcTrainerId,
        });
      }
      await setRoomBattleFormation(payload);
    } else {
      setArenaBattleFormation(payload);
      if (npcTrainerId !== undefined) {
        useGameStore.setState((prev) => ({
          arena: {
            ...prev.arena,
            activeNpcTrainerId: npcTrainerId ?? null,
          },
        }));
      }
    }

    setMasterToast(toastText ?? logText ?? defaultLog);
    setActiveTab('arena');
  };

  const deployTwoAlliesToArena = async (): Promise<void> => {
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
      await setRoomBattleFormation(payload);
    } else {
      setArenaBattleFormation(payload);
    }
    setMasterToast(`🤝 Alleati 2v2 schierati: ${names}!`);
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
      setMasterToast(
        'Seleziona almeno un giocatore destinatario oppure imposta "Tutti".',
      );
      return null;
    }
    return validReqTargetIds;
  };

  const handleSendMasterRequest = async (input: MasterActionRequestInput) => {
    if (isLive) {
      await sendRoomMasterRequest(input);
    } else {
      sendMasterRequest(input);
    }
    const targetLabel =
      input.targetPlayerIds === 'all'
        ? isLive
          ? 'tutti i giocatori'
          : localTrainer.name
        : `${input.targetPlayerIds.length} giocator${input.targetPlayerIds.length === 1 ? 'e' : 'i'}`;
    setMasterToast(`📣 Richiesta inviata a ${targetLabel}.`);
  };

  const handleClearMasterRequest = async () => {
    if (isLive) {
      await clearRoomMasterRequest();
    } else {
      clearMasterRequest();
    }
    setMasterToast('Richiesta Master chiusa.');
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
      setMasterToast('Imposta un valore diverso da 0 prima di applicare.');
      return;
    }

    if (isLive) {
      if (effectiveRewardTargetIds.length === 0) {
        setMasterToast('Seleziona almeno un partecipante destinatario.');
        return;
      }
      const res = await grantRoomGroupReward(effectiveRewardTargetIds, reward);
      if (res.affectedCount > 0) {
        const msg = `💰 [Master] ${parts.join(', ')} → ${res.affectedNames.join(', ')}.`;
        setMasterToast(msg);
        void appendRoomLog('info', msg);
      } else {
        setMasterToast('Nessun partecipante aggiornato.');
      }
    } else {
      applyLocalGroupReward(reward);
      const msg = `💰 [Master Locale] ${parts.join(', ')} → ${localTrainer.name}.`;
      setMasterToast(msg);
      appendCombatLog('info', msg);
    }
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
    if (isLive) {
      await setRoomSceneClock(nextClock);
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
      setMasterToast(msg);
      if (isLive) void appendRoomLog('info', msg);
      else appendCombatLog('info', msg);
    }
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

  const handleExecuteGroupRest = async (mode: GroupRestMode) => {
    const consumeFood = mode === 'camp' ? consumeRestFood : false;
    if (isLive) {
      if (effectiveRewardTargetIds.length === 0) {
        setMasterToast('Seleziona almeno un partecipante destinatario.');
        return;
      }
      const res = await runRoomGroupRest(
        effectiveRewardTargetIds,
        data.speciesMap,
        { mode, consumeFood },
      );
      if (res.affectedCount > 0) {
        const msg =
          mode === 'pokecenter'
            ? `🏥 [Master] Centro Pokémon di Gruppo: cura completa (PS, PV, Stati, Danni Letali 0, Cariche Mega 10/10) → ${res.affectedNames.join(', ')}.`
            : `⛺ [Master] Accampamento di Gruppo: riposo applicato${
                consumeFood
                  ? ` (${res.totalFoodConsumed} razioni Cibo Pokémon consumate)`
                  : ' (senza consumo razioni)'
              } → ${res.affectedNames.join(', ')}.`;
        setMasterToast(msg);
        void appendRoomLog('info', msg);
      } else {
        setMasterToast('Nessun partecipante aggiornato.');
      }
    } else {
      const res = applyLocalPartyRest(data.speciesMap, { mode, consumeFood });
      setMasterToast(res.summaryText);
      appendCombatLog('info', res.summaryText);
    }
  };

  // --- Blocco 3.0-J: Handlers Campagna Master ---
  const allRoomPlayerIds = roomParticipants.map((p) => p.playerId);
  const effectiveTickTargetIds = (
    tickSelectedPlayerIds ?? allRoomPlayerIds
  ).filter((id) => roomParticipants.some((p) => p.playerId === id));

  const toggleTickTarget = (playerId: string) => {
    const cur = effectiveTickTargetIds;
    const next = cur.includes(playerId)
      ? cur.filter((id) => id !== playerId)
      : [...cur, playerId];
    setTickSelectedPlayerIds(next);
  };

  const handleRunManualNewDayTick = async () => {
    if (tickBusy) return;
    const safeDays = Math.max(1, Math.min(365, Math.trunc(tickOptions.days) || 1));
    const opts: ManualNewDayOptions = { ...tickOptions, days: safeDays };
    setTickBusy(true);
    try {
      if (isLive) {
        if (effectiveTickTargetIds.length === 0) {
          setMasterToast(
            'Seleziona almeno un giocatore bersaglio per il Tick Nuovo Giorno.',
          );
          return;
        }
        const report = await runRoomManualNewDayTick({
          targetPlayerIds: effectiveTickTargetIds,
          options: opts,
          speciesMap: data.speciesMap,
          itemsMap: data.itemsMap,
        });
        if (report) {
          const msg = `☀️ [Master] Tick Nuovo Giorno (+${report.daysAdvanced}g) completato per ${effectiveTickTargetIds.length} giocator${effectiveTickTargetIds.length === 1 ? 'e' : 'i'}.`;
          setMasterToast(msg);
          void appendRoomLog('info', msg);
        } else {
          setMasterToast('Impossibile eseguire il Tick Nuovo Giorno nella stanza.');
        }
      } else {
        const report = runLocalManualNewDayTick({
          options: opts,
          speciesMap: data.speciesMap,
          itemsMap: data.itemsMap,
        });
        const msg = `☀️ [Master Locale] Tick Nuovo Giorno (+${report.daysAdvanced}g) completato.`;
        setMasterToast(msg);
        appendCombatLog('info', msg);
      }
    } finally {
      setTickBusy(false);
    }
  };

  const handleRunPokemonCenterGroupHeal = async () => {
    if (tickBusy) return;
    setTickBusy(true);
    try {
      if (isLive) {
        if (effectiveTickTargetIds.length === 0) {
          setMasterToast(
            'Seleziona almeno un giocatore bersaglio per il Centro Pokémon.',
          );
          return;
        }
        const res = await applyRoomPokemonCenterHeal(effectiveTickTargetIds, {
          speciesMap: data.speciesMap,
          includePcBox: pokeCenterIncludePcBox,
          rechargeKeyStone: pokeCenterRechargeKeyStone,
        });
        if (res) {
          const msg = `🏥 [Master] Centro Pokémon (Gruppo): curati ${res.totalHealedCount} Pokémon su ${res.healedPlayerIds.length} giocator${res.healedPlayerIds.length === 1 ? 'e' : 'i'}${pokeCenterIncludePcBox ? ' (Box PC incluso)' : ''}${pokeCenterRechargeKeyStone ? ' + Pietrachiave 10/10' : ''}.`;
          setMasterToast(msg);
          void appendRoomLog('info', msg);
        } else {
          setMasterToast('Nessun giocatore aggiornato dal Centro Pokémon.');
        }
      } else {
        const res = applyLocalPokemonCenterHeal({
          speciesMap: data.speciesMap,
          includePcBox: pokeCenterIncludePcBox,
          rechargeKeyStone: pokeCenterRechargeKeyStone,
        });
        const msg = `🏥 [Master Locale] ${res.summaryIt}`;
        setMasterToast(msg);
        appendCombatLog('info', msg);
      }
    } finally {
      setTickBusy(false);
    }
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
      setMasterToast('Inserisci il nome della Medaglia da consegnare.');
      return;
    }
    if (isLive) {
      const targets = resolveAwardTargetIds();
      if (targets.length === 0) {
        setMasterToast('Nessun giocatore destinatario disponibile.');
        return;
      }
      let addedCount = 0;
      for (const pid of targets) {
        const res = await awardRoomPlayerBadge(pid, trimmed);
        if (res.ok && res.added) addedCount += 1;
      }
      const msg =
        addedCount > 0
          ? `🏅 [Master] Medaglia "${trimmed}" consegnata a ${addedCount} giocator${addedCount === 1 ? 'e' : 'i'}.`
          : `🏅 Medaglia "${trimmed}" già presente sui destinatari selezionati.`;
      setMasterToast(msg);
      if (addedCount > 0) void appendRoomLog('info', msg);
    } else {
      const res = awardLocalBadge(trimmed);
      const msg = res.added
        ? `🏅 [Master Locale] Medaglia "${trimmed}" consegnata a ${localTrainer.name} (totale: ${res.totalBadges}).`
        : `🏅 ${localTrainer.name} possiede già la Medaglia "${trimmed}".`;
      setMasterToast(msg);
      if (res.added) appendCombatLog('info', msg);
    }
    setBadgeNameInput('');
  };

  const handleAwardRibbon = async () => {
    const trimmed = ribbonNameInput.trim();
    if (!trimmed) {
      setMasterToast('Inserisci il nome del Fiocco Gara da consegnare.');
      return;
    }
    if (isLive) {
      const targets = resolveAwardTargetIds();
      if (targets.length === 0) {
        setMasterToast('Nessun giocatore destinatario disponibile.');
        return;
      }
      let addedCount = 0;
      for (const pid of targets) {
        const res = await awardRoomPlayerRibbon(pid, trimmed);
        if (res.ok && res.added) addedCount += 1;
      }
      const msg =
        addedCount > 0
          ? `🎀 [Master] Fiocco "${trimmed}" consegnato a ${addedCount} giocator${addedCount === 1 ? 'e' : 'i'}.`
          : `🎀 Fiocco "${trimmed}" già presente sui destinatari selezionati.`;
      setMasterToast(msg);
      if (addedCount > 0) void appendRoomLog('info', msg);
    } else {
      const res = awardLocalRibbon(trimmed);
      const msg = res.added
        ? `🎀 [Master Locale] Fiocco "${trimmed}" consegnato a ${localTrainer.name} (totale: ${res.totalRibbons}).`
        : `🎀 ${localTrainer.name} possiede già il Fiocco "${trimmed}".`;
      setMasterToast(msg);
      if (res.added) appendCombatLog('info', msg);
    }
    setRibbonNameInput('');
  };

  const handleAwardEgg = async () => {
    const label = eggLabelInput.trim() || 'Uovo Misterioso';
    const totalDays = Math.max(1, Math.min(99, Math.trunc(eggDaysInput) || 5));
    const speciesId = eggSpeciesId.trim() || undefined;
    const eggInput = { label, totalDays, ...(speciesId ? { speciesId } : {}) };
    if (isLive) {
      const targets = resolveAwardTargetIds();
      if (targets.length === 0) {
        setMasterToast('Nessun giocatore destinatario disponibile.');
        return;
      }
      let addedCount = 0;
      for (const pid of targets) {
        const res = await addRoomEgg(pid, eggInput);
        if (res) addedCount += 1;
      }
      const msg = `🥚 [Master] "${label}" (${totalDays}g alla schiusa) consegnato a ${addedCount} giocator${addedCount === 1 ? 'e' : 'i'}.`;
      setMasterToast(msg);
      if (addedCount > 0) void appendRoomLog('info', msg);
    } else {
      addLocalEgg(eggInput);
      const msg = `🥚 [Master Locale] "${label}" (${totalDays}g alla schiusa) consegnato a ${localTrainer.name}.`;
      setMasterToast(msg);
      appendCombatLog('info', msg);
    }
    setEggLabelInput('Uovo Misterioso');
    setEggSpeciesId('');
    setEggDaysInput(5);
  };

  const handleStartExtendedCheck = async () => {
    const title = extTitle.trim();
    if (!title) {
      setMasterToast('Inserisci un titolo per la Prova Estesa.');
      return;
    }
    const targetSuccesses = Math.max(
      1,
      Math.min(99, Math.trunc(extTargetSuccesses) || 6),
    );
    const parsedMaxRounds = Number.parseInt(extMaxRounds.trim(), 10);
    const maxRounds =
      Number.isFinite(parsedMaxRounds) && parsedMaxRounds > 0
        ? parsedMaxRounds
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
    if (isLive) {
      const created = await startRoomExtendedCheck(payload);
      if (created) {
        const msg = `🏁 [Master] Prova Estesa avviata: "${created.title}" (0/${created.targetSuccesses} successi).`;
        setMasterToast(msg);
        void appendRoomLog('info', msg);
      }
    } else {
      const created = startLocalExtendedCheck(payload);
      const msg = `🏁 [Master Locale] Prova Estesa avviata: "${created.title}" (0/${created.targetSuccesses} successi).`;
      setMasterToast(msg);
      appendCombatLog('info', msg);
    }
    setExtTitle('');
    setExtDescription('');
    setExtMaxRounds('');
    setExtSuggestedAttr('');
    setExtSuggestedSkill('');
  };

  const handleAdvanceExtendedCheckRound = async () => {
    if (isLive) {
      const next = await advanceRoomExtendedCheckRound();
      if (next) {
        setMasterToast(
          `🏁 Prova Estesa "${next.title}": Round ${next.currentRound}${next.maxRounds ? `/${next.maxRounds}` : ''}.`,
        );
      }
    } else {
      const next = advanceLocalExtendedCheckRound();
      if (next) {
        setMasterToast(
          `🏁 Prova Estesa "${next.title}": Round ${next.currentRound}${next.maxRounds ? `/${next.maxRounds}` : ''}.`,
        );
      }
    }
  };

  const handleCloseExtendedCheck = async (status: 'succeeded' | 'failed') => {
    const label = status === 'succeeded' ? 'RIUSCITA ✅' : 'FALLITA ❌';
    if (isLive) {
      const next = await closeRoomExtendedCheck(status);
      if (next) {
        const msg = `🏁 [Master] Prova Estesa "${next.title}" chiusa come ${label} (${next.currentSuccesses}/${next.targetSuccesses}).`;
        setMasterToast(msg);
        void appendRoomLog('info', msg);
      }
    } else {
      const next = closeLocalExtendedCheck(status);
      if (next) {
        const msg = `🏁 [Master Locale] Prova Estesa "${next.title}" chiusa come ${label} (${next.currentSuccesses}/${next.targetSuccesses}).`;
        setMasterToast(msg);
        appendCombatLog('info', msg);
      }
    }
  };

  const handleClearExtendedCheck = async () => {
    if (isLive) {
      await clearRoomExtendedCheck();
    } else {
      clearLocalExtendedCheck();
    }
    setMasterToast('🏁 Prova Estesa rimossa.');
  };

  const effectivePinnedSummary =
    pinnedDraft ?? activeCampaignJournal.pinnedSummary;

  const persistCampaignJournal = async (
    nextJournal: CampaignJournalState,
    toastLabel?: string,
  ) => {
    const payload: CampaignJournalState = {
      ...nextJournal,
      updatedAt: Date.now(),
    };
    if (isLive) {
      await saveRoomCampaignJournal(payload);
    } else {
      saveLocalCampaignJournal(payload);
    }
    if (toastLabel) {
      setMasterToast(toastLabel);
    }
  };

  const handleSavePinnedSummary = async () => {
    await persistCampaignJournal(
      {
        ...activeCampaignJournal,
        pinnedSummary: effectivePinnedSummary.trim(),
      },
      '📖 Bacheca di sessione salvata e sincronizzata.',
    );
    setPinnedDraft(null);
  };

  const handleAddObjective = async () => {
    const text = newObjectiveText.trim();
    if (!text) return;
    const obj: CampaignObjective = {
      id: `obj-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      completed: false,
    };
    await persistCampaignJournal(
      {
        ...activeCampaignJournal,
        objectives: [...activeCampaignJournal.objectives, obj],
      },
      `📌 Obiettivo aggiunto: "${text}".`,
    );
    setNewObjectiveText('');
  };

  const handleToggleObjective = async (objectiveId: string) => {
    const nextObjectives = activeCampaignJournal.objectives.map((o) =>
      o.id === objectiveId ? { ...o, completed: !o.completed } : o,
    );
    await persistCampaignJournal({
      ...activeCampaignJournal,
      objectives: nextObjectives,
    });
  };

  const handleRemoveObjective = async (objectiveId: string) => {
    const nextObjectives = activeCampaignJournal.objectives.filter(
      (o) => o.id !== objectiveId,
    );
    await persistCampaignJournal({
      ...activeCampaignJournal,
      objectives: nextObjectives,
    });
  };

  const handleAddJournalEntry = async () => {
    const title = newEntryTitle.trim();
    const body = newEntryBody.trim();
    if (!title && !body) {
      setMasterToast('Inserisci almeno un titolo o un testo per la voce.');
      return;
    }
    const entry: CampaignJournalEntry = {
      id: `jrn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: title || 'Nota di sessione',
      body,
      category: newEntryCategory,
      updatedAt: Date.now(),
    };
    await persistCampaignJournal(
      {
        ...activeCampaignJournal,
        entries: [entry, ...activeCampaignJournal.entries],
      },
      `📖 Voce "${entry.title}" salvata nel Diario.`,
    );
    setNewEntryTitle('');
    setNewEntryBody('');
  };

  const handleRemoveJournalEntry = async (entryId: string) => {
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
    URL.revokeObjectURL(url);
    const playersCount = Object.keys(roomDoc.players ?? {}).length;
    const wildCount = roomDoc.wildRoster?.length ?? 0;
    const npcCount = roomDoc.npcRoster?.length ?? 0;
    const msg = `💾 Snapshot scaricato (${filename}): ${playersCount} giocator${playersCount === 1 ? 'e' : 'i'}, ${wildCount} selvatici, ${npcCount} PNG.`;
    setSnapshotStatusMsg({ kind: 'ok', text: msg });
    setMasterToast(msg);
  };

  const handleSelectSnapshotFile = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const rawJson = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseLiveRoomSnapshotJson(rawJson);
      if (!parsed.ok) {
        setPendingSnapshot(null);
        setSnapshotStatusMsg({ kind: 'error', text: parsed.error });
        return;
      }
      setSnapshotStatusMsg(null);
      setPendingSnapshot({ rawJson, snapshot: parsed.snapshot });
    };
    reader.onerror = () => {
      setPendingSnapshot(null);
      setSnapshotStatusMsg({
        kind: 'error',
        text: 'Errore nella lettura del file selezionato.',
      });
    };
    reader.readAsText(file);
  };

  const handleConfirmRestoreSnapshot = async () => {
    if (!pendingSnapshot || snapshotRestoring) return;
    setSnapshotRestoring(true);
    try {
      const res = await restoreRoomFromSnapshot(pendingSnapshot.rawJson);
      if (res.ok) {
        const msg = `✅ Ripristinati ${res.playersRestoredCount} giocatori e tutti i dati di campagna!`;
        setSnapshotStatusMsg({ kind: 'ok', text: msg });
        setMasterToast(msg);
        setPendingSnapshot(null);
      } else {
        setSnapshotStatusMsg({
          kind: 'error',
          text: res.error ?? 'Ripristino snapshot fallito.',
        });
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
    const nextLocked = !lockManualPokedexAdd;
    if (isLive) {
      await patchRoomMasterBattleOptions({ lockManualPokedexAdd: nextLocked });
    } else {
      patchMasterBattleOptions({ lockManualPokedexAdd: nextLocked });
    }
    setMasterToast(
      nextLocked
        ? '🔒 Aggiunta manuale dal Pokédex bloccata per i Giocatori.'
        : '🔓 Aggiunta manuale dal Pokédex nuovamente consentita ai Giocatori.',
    );
  };

  const liveGiftCandidates = isLive
    ? roomParticipants.filter((p) => p.role !== 'master').length > 0
      ? roomParticipants
      : roomParticipants
    : [];

  const resolvedGiftTargetPlayer = isLive
    ? (liveGiftCandidates.find((p) => p.playerId === giftTargetPlayerId) ??
      liveGiftCandidates.find((p) => p.role !== 'master') ??
      liveGiftCandidates[0] ??
      null)
    : null;

  const giftTargetTeamLength = isLive
    ? (resolvedGiftTargetPlayer?.team.length ?? 0)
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

      if (isLive) {
        if (!resolvedGiftTargetPlayer) {
          setMasterToast('Nessun giocatore disponibile nella Stanza Live.');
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
          setMasterToast(
            `🎁 ${pkmn.nickname} (${RANK_CONFIGS[giftRank].nameIt}) consegnato a ${resolvedGiftTargetPlayer.trainerName} (${destText})!`,
          );
          setGiftNickname('');
        } else {
          setMasterToast(res.reason ?? 'Consegna Pokémon non riuscita.');
        }
      } else {
        const res = giftLocalPokemon(pkmn, source);
        const destText =
          res.destination === 'sent_to_pc' ? 'nel Box PC' : 'in Squadra';
        setMasterToast(
          `🎁 ${pkmn.nickname} (${RANK_CONFIGS[giftRank].nameIt}) aggiunto alla Sessione Locale (${destText})!`,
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
    setNpcDraftTeam(npc.team);
    setNpcSubTab('editor');
  };

  const handleResetNpcEditor = () => {
    setEditingNpcId(null);
    setNpcName('');
    setNpcTitle('Capopalestra');
    setNpcRank('standard');
    setNpcDraftTeam([]);
  };

  const handleSaveNpcEditor = () => {
    const name = npcName.trim() || 'Allenatore PNG';
    const title = npcTitle.trim() || 'PNG';
    const teamToSave: PokemonInstance[] =
      npcDraftTeam.length > 0
        ? npcDraftTeam
        : [
            {
              ...preview,
              instanceId: `npc-pkmn-${Date.now()}`,
              nickname: `${preview.nickname} (${name})`,
              specialWildTag: 'uncatchable',
            },
          ];
    const npcPayload: NpcTrainer = {
      id:
        editingNpcId ??
        `npc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name,
      title,
      rank: npcRank,
      team: teamToSave,
    };
    if (isLive) void saveRoomNpcTrainer(npcPayload);
    else saveNpcTrainer(npcPayload);
    setMasterToast(
      editingNpcId
        ? `👑 PNG ${title} ${name} aggiornato (${teamToSave.length} Pokémon)!`
        : `👑 PNG ${title} ${name} creato con ${teamToSave.length} Pokémon!`,
    );
    handleResetNpcEditor();
    setNpcSubTab('roster');
  };

  const inspectedPlayer =
    inspectorTarget && isLive && roomDoc
      ? (roomDoc.players[inspectorTarget.playerId] ?? null)
      : null;

  return (
    <div className="space-y-4">
      {/* A. Barra Fissa in Cima al Pannello Master */}
      <div className="sticky top-0 z-20 space-y-2.5 rounded-2xl border border-[#283142] bg-[#10141c]/95 p-3.5 shadow-lg backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl font-bold tracking-tight text-slate-100 sm:text-2xl">
              Pannello Master
            </h1>
            <p className="text-xs text-slate-400">
              5 tendine tematiche ordinate per dirigere campagna, incontri, PNG,
              toolkit e giocatori.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openHelpDialog('cheatsheet')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-sky-400/60 bg-sky-500/20 px-3 text-xs font-bold text-sky-100 transition-colors hover:bg-sky-500/30"
            >
              <BookOpen className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
              <span>📖 Cheat-Sheet Corebook</span>
            </button>
            <button
              type="button"
              onClick={() => openHelpDialog('guide')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-amber-400/60 bg-amber-500/20 px-3 text-xs font-bold text-amber-100 transition-colors hover:bg-amber-500/30"
            >
              <Compass className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              <span>🧭 Guida Master</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#222a3a] pt-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {isLive && roomCode ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-100">
                <Radio
                  className="h-3.5 w-3.5 animate-pulse text-emerald-400"
                  aria-hidden="true"
                />
                <span>Live: {roomCode}</span>
                <span className="text-amber-300/70">•</span>
                <Users className="h-3 w-3" aria-hidden="true" />
                <span>{roomParticipants.length}</span>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => setRoomDialogOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-200 hover:bg-amber-400/20"
              >
                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Crea Stanza Live</span>
              </button>
            )}

            {isLive && roomDoc && (
              <button
                type="button"
                aria-pressed={roomDoc.hideEnemyDetails}
                onClick={() =>
                  void setRoomHideEnemyDetails(!roomDoc.hideEnemyDetails)
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  roomDoc.hideEnemyDetails
                    ? 'border-purple-400 bg-purple-500/20 text-purple-100'
                    : 'border-[#303a4f] bg-[#151922] text-slate-300 hover:bg-[#1c222e]'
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
              className="rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1 text-xs font-semibold text-slate-200 hover:border-amber-400/40 hover:bg-[#1c222e]"
            >
              Espandi tutto
            </button>
            <button
              type="button"
              onClick={collapseAllAccordions}
              className="rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1 text-xs font-semibold text-slate-300 hover:border-slate-500 hover:bg-[#1c222e]"
            >
              Comprimi tutto
            </button>
          </div>
        </div>
      </div>

      {masterToast && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-100"
        >
          <span>{masterToast}</span>
          <button
            type="button"
            aria-label="Chiudi notifica Master"
            onClick={() => setMasterToast(null)}
            className="rounded p-0.5 text-emerald-200 hover:bg-emerald-500/25"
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
        className="overflow-hidden rounded-2xl border border-[#283142] bg-[#131720] transition-colors hover:border-amber-400/45"
      >
        <button
          type="button"
          aria-expanded={openAccordions.scene}
          onClick={() => toggleAccordion('scene')}
          className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#181e2b]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/15 text-base">
              🗺️
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-100 sm:text-base">
                Campagna, Scena &amp; Diario
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                <span className="rounded-md border border-[#2a3347] bg-[#0f131b] px-2 py-0.5 font-medium text-slate-200">
                  Giorno {activeSceneClock.day} • 
                  {TIME_OF_DAY_LABELS_IT[activeSceneClock.timeOfDay]} • 
                  {SCENE_ENVIRONMENT_LABELS_IT[activeSceneClock.environment]}
                </span>
                {activeExtendedCheck && activeExtendedCheck.status === 'active' && (
                  <span className="rounded-md border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 font-bold text-amber-100">
                    🎯 Prova Estesa: {activeExtendedCheck.currentSuccesses}/
                    {activeExtendedCheck.targetSuccesses}
                  </span>
                )}
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#303a4f] bg-[#0f131b] px-3 py-1 text-xs font-semibold text-slate-200">
            <span>{openAccordions.scene ? 'Chiudi' : 'Apri'}</span>
            <ChevronDown
              className={`h-4 w-4 text-amber-300 transition-transform duration-200 ${
                openAccordions.scene ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {openAccordions.scene && (
          <div className="space-y-4 border-t border-[#283142] bg-[#0f131b]/60 p-4">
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
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={sceneSubTab === tabId}
                  onClick={() => setSceneSubTab(tabId)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    sceneSubTab === tabId
                      ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                      : 'border-[#2c364b] bg-[#151922] text-slate-300 hover:bg-[#1c222e]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {sceneSubTab === 'clock' && (
              <div className="space-y-4">
      {/* Blocco 3 (alpha-1.1.S): Stato Scena, Ambiente Condiviso & Riposo di Gruppo */}
      <section
        aria-label="Stato Scena, Ambiente Condiviso e Riposo di Gruppo"
        className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-100">
              {activeSceneClock.timeOfDay === 'night' ? (
                <Moon className="h-4 w-4 text-indigo-300" aria-hidden="true" />
              ) : (
                <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              )}
              <span>Stato Scena, Ambiente &amp; Riposo di Gruppo</span>
            </h2>
            <p className="text-xs text-slate-400">
              Sincronizza Giorno/Notte e Ambiente (alimenta in automatico{' '}
              <strong>Scuro Ball</strong> e <strong>Sub Ball</strong>) e applica
              Accampamento o Centro Pokémon in 1 clic.
            </p>
          </div>
          <span className="font-mono-num inline-flex items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#10141c] px-2.5 py-1 text-xs font-semibold text-slate-200">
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
            className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-100"
          >
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 font-bold text-amber-300">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Promemoria Abilità di Scena / Giornaliere</span>
              </div>
              <ul className="space-y-0.5 text-[11px] text-amber-100/95">
                {sceneReminders.map((rem) => (
                  <li key={`${rem.pokemonId}-${rem.abilityId}`}>
                    <strong>{rem.pokemonNickname}</strong>
                    {rem.ownerName ? ` (${rem.ownerName})` : ''} —{' '}
                    <span className="font-semibold text-amber-200">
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
              className="rounded border border-amber-400/35 px-2 py-0.5 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/20"
            >
              Chiudi
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* Orologio di Scena & Ambiente Condiviso */}
          <div className="space-y-3 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-200">
                Tempo &amp; Avanzamento Scena
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={activeSceneClock.day <= 1}
                  onClick={() =>
                    void handleUpdateSceneClock({
                      ...activeSceneClock,
                      day: Math.max(1, activeSceneClock.day - 1),
                    })
                  }
                  className="font-mono-num rounded border border-[#303a4f] bg-[#151922] px-2 py-0.5 text-[11px] font-bold text-slate-300 hover:bg-[#1c222e] disabled:opacity-40"
                >
                  −1g
                </button>
                <span className="font-mono-num px-1.5 font-bold text-amber-200">
                  G{activeSceneClock.day}
                </span>
                <button
                  type="button"
                  onClick={() => handleAdvanceSceneAction('next-day')}
                  className="font-mono-num rounded border border-[#303a4f] bg-[#151922] px-2 py-0.5 text-[11px] font-bold text-slate-300 hover:bg-[#1c222e]"
                >
                  +1g
                </button>
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => handleAdvanceSceneAction('next-scene')}
                className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
              >
                Avanza Scena (+1)
              </button>
              <button
                type="button"
                onClick={() => handleAdvanceSceneAction('toggle-time')}
                className="rounded-lg border border-indigo-400/40 bg-indigo-500/15 px-2.5 py-1.5 text-xs font-bold text-indigo-200 hover:bg-indigo-500/25"
              >
                {activeSceneClock.timeOfDay === 'day'
                  ? 'Passa a Notte'
                  : 'Alba (Nuovo Giorno)'}
              </button>
              <button
                type="button"
                onClick={() => handleAdvanceSceneAction('next-day')}
                className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
              >
                Nuovo Giorno
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="space-y-1">
                <span className="block text-[11px] font-semibold text-slate-400">
                  Fascia Oraria (Scuro Ball)
                </span>
                <div className="grid grid-cols-2 gap-1">
                  {(['day', 'night'] as TimeOfDayId[]).map((tod) => {
                    const active = activeSceneClock.timeOfDay === tod;
                    return (
                      <button
                        key={tod}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          void handleUpdateSceneClock(
                            { ...activeSceneClock, timeOfDay: tod },
                            'scene',
                            `Fascia oraria → ${TIME_OF_DAY_LABELS_IT[tod]}`,
                          )
                        }
                        className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                            : 'border-[#303a4f] bg-[#151922] text-slate-300 hover:bg-[#1c222e]'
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
                <span className="block text-[11px] font-semibold text-slate-400">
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
                          aria-pressed={active}
                          onClick={() =>
                            void handleUpdateSceneClock({
                              ...activeSceneClock,
                              environment: env,
                            })
                          }
                          className={`rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors ${
                            active
                              ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                              : 'border-[#303a4f] bg-[#151922] text-slate-300 hover:bg-[#1c222e]'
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
          <div className="space-y-3 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200">
                <Heart className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span>Riposo / Centro Pokémon di Gruppo</span>
              </span>
              <span className="text-[11px] text-slate-400">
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
                          ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                          : 'border-[#303a4f] bg-[#151922] text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      <span>{checked ? '✓' : '○'}</span>
                      <span>{p.trainerName}</span>
                    </button>
                  );
                })}
              </div>
            )}

            <label className="inline-flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={consumeRestFood}
                onChange={(e) => setConsumeRestFood(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-400"
              />
              <span>
                Consuma razioni <strong>Cibo Pokémon</strong> in Accampamento
                (+1 Felicità, −2 Danni Letali)
              </span>
            </label>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleExecuteGroupRest('camp')}
                className="flex-1 rounded-lg border border-amber-500/45 bg-amber-500/20 px-3 py-2 text-xs font-bold text-amber-100 hover:bg-amber-500/30"
              >
                ⛺ Accampamento di Gruppo
              </button>
              <button
                type="button"
                onClick={() => void handleExecuteGroupRest('pokecenter')}
                className="flex-1 rounded-lg bg-emerald-500 px-3 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                🏥 Centro Pokémon (Cura Totale)
              </button>
            </div>
          </div>
        </div>

        {/* Blocco 3.0-J (A): Checklist Manuale Tick Nuovo Giorno + Centro Pokémon di Gruppo */}
        <div className="space-y-3 rounded-xl border border-amber-500/35 bg-[#10141c] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Sun className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span className="font-bold text-amber-100">
                Tick Manuale Nuovo Giorno (+1 / +N giorni) &amp; Centro Pokémon
              </span>
              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                100% manuale — nessuno scatto automatico dall&apos;Orologio
              </span>
            </div>
            <button
              type="button"
              aria-expanded={newDayPanelOpen}
              onClick={() => setNewDayPanelOpen((v) => !v)}
              className="rounded border border-[#303a4f] bg-[#151922] px-2 py-0.5 text-[11px] font-semibold text-slate-300 hover:bg-[#1c222e]"
            >
              {newDayPanelOpen ? 'Nascondi' : 'Espandi'}
            </button>
          </div>

          {newDayPanelOpen && (
            <div className="space-y-3">
              {/* Giorni + Giocatori bersaglio */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#242c3c] bg-[#151922] p-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-slate-300">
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
                            ? 'border-amber-400/70 bg-amber-500/25 text-amber-100'
                            : 'border-[#303a4f] bg-[#10141c] text-slate-300 hover:bg-[#1c222e]'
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
                    className="font-mono-num w-16 rounded border border-[#303a4f] bg-[#10141c] px-2 py-0.5 text-xs text-slate-100"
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
                    className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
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
                    className="rounded border border-[#303a4f] bg-[#10141c] px-2 py-0.5 text-[11px] font-semibold text-slate-300 hover:bg-[#1c222e]"
                  >
                    Solo riposo
                  </button>
                </div>
              </div>

              {isLive && roomParticipants.length > 0 && (
                <div className="space-y-1.5 rounded-lg border border-[#242c3c] bg-[#151922] p-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-300">
                      Giocatori bersaglio ({effectiveTickTargetIds.length}/
                      {roomParticipants.length}):
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setTickSelectedPlayerIds(allRoomPlayerIds)}
                        className="rounded border border-[#303a4f] bg-[#10141c] px-1.5 py-0.5 text-[10px] font-semibold text-slate-300 hover:bg-[#1c222e]"
                      >
                        Tutti
                      </button>
                      <button
                        type="button"
                        onClick={() => setTickSelectedPlayerIds([])}
                        className="rounded border border-[#303a4f] bg-[#10141c] px-1.5 py-0.5 text-[10px] font-semibold text-slate-300 hover:bg-[#1c222e]"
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
                              ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                              : 'border-[#303a4f] bg-[#10141c] text-slate-400 hover:text-slate-200'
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
                    className="flex cursor-pointer items-start gap-2 rounded-lg border border-[#242c3c] bg-[#151922] px-2.5 py-1.5 text-[11px] text-slate-200 hover:border-[#303a4f]"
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

              {/* Azioni primarie: Tick Nuovo Giorno + Centro Pokémon 1-clic */}
              <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                <button
                  type="button"
                  disabled={tickBusy}
                  onClick={() => void handleRunManualNewDayTick()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-xs font-extrabold text-slate-950 transition-colors hover:bg-amber-400 disabled:opacity-50"
                >
                  <Sun className="h-4 w-4" aria-hidden="true" />
                  <span>
                    ☀️ Esegui Tick Nuovo Giorno (+{tickOptions.days}g)
                  </span>
                </button>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-3 py-2">
                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-emerald-100">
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
                    disabled={tickBusy}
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
                      <span className="font-bold text-sky-100">
                        📋 Riepilogo Ultimo Tick (+
                        {activeLastNewDayReport.daysAdvanced}g)
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        {activeLastNewDayReport.readyToHatchEggIds.length > 0 && (
                          <span className="rounded bg-amber-500/25 px-2 py-0.5 font-bold text-amber-100">
                            🐣 {activeLastNewDayReport.readyToHatchEggIds.length}{' '}
                            Uova pronte alla schiusa!
                          </span>
                        )}
                        {activeLastNewDayReport.honeyGatherPokedollars > 0 && (
                          <span className="font-mono-num rounded bg-amber-500/15 px-2 py-0.5 font-semibold text-amber-200">
                            🍯 Mielincetta: +₽
                            {activeLastNewDayReport.honeyGatherPokedollars.toLocaleString(
                              'it-IT',
                            )}
                          </span>
                        )}
                        {daycareTotalPa > 0 && (
                          <span className="font-mono-num rounded bg-sky-500/20 px-2 py-0.5 font-semibold text-sky-200">
                            🏫 Pensione: +{daycareTotalPa} PA
                          </span>
                        )}
                      </div>
                    </div>

                    {activeLastNewDayReport.summaryLinesIt.length > 0 && (
                      <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-slate-200">
                        {activeLastNewDayReport.summaryLinesIt.map((line, idx) => (
                          <li key={`tick-sum-${idx}`}>{line}</li>
                        ))}
                      </ul>
                    )}

                    {activeLastNewDayReport.pickupFinds.length > 0 && (
                      <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-100">
                        <strong>🎒 Raccolta:</strong>{' '}
                        {activeLastNewDayReport.pickupFinds
                          .map(
                            (f) =>
                              `${f.pokemonName} → +${f.quantity}× ${data.itemsMap[f.itemId]?.nameIt ?? f.itemId}`,
                          )
                          .join(' • ')}
                      </div>
                    )}

                    {activeLastNewDayReport.warningsIt.length > 0 && (
                      <div className="space-y-0.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-[11px] text-amber-100">
                        {activeLastNewDayReport.warningsIt.map((w, idx) => (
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
              <div className="space-y-4">
      {/* Blocco 3.0-J (C): Controllo Prove Estese di Gruppo Live */}
      <section
        aria-label="Prove Estese di Gruppo"
        className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Flag className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-100">
              🏁 Prove Estese di Gruppo {isLive ? 'Live' : '(Locale)'}
            </h2>
            {activeExtendedCheck && (
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                  activeExtendedCheck.status === 'succeeded'
                    ? 'bg-emerald-500/20 text-emerald-200'
                    : activeExtendedCheck.status === 'failed'
                      ? 'bg-red-500/20 text-red-200'
                      : 'bg-sky-500/20 text-sky-200'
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
            className="rounded border border-[#303a4f] bg-[#10141c] px-2.5 py-1 text-xs font-semibold text-slate-300 hover:bg-[#1c222e]"
          >
            {extCheckPanelOpen ? 'Nascondi' : 'Espandi'}
          </button>
        </div>

        {extCheckPanelOpen && (
          !activeExtendedCheck ? (
            <div className="space-y-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3.5 text-xs">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <input
                  type="text"
                  value={extTitle}
                  onChange={(e) => setExtTitle(e.target.value)}
                  placeholder="Titolo prova (es. Attraversare la Bufera)"
                  aria-label="Titolo Prova Estesa"
                  className="sm:col-span-2 rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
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
                    className="font-mono-num w-16 rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1.5 text-xs text-slate-100"
                  />
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
                  <span className="shrink-0">Limite round:</span>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={extMaxRounds}
                    onChange={(e) => setExtMaxRounds(e.target.value)}
                    placeholder="Opz."
                    aria-label="Limite round Prova Estesa"
                    className="font-mono-num w-16 rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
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
                  className="rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <input
                  type="text"
                  value={extSuggestedAttr}
                  onChange={(e) => setExtSuggestedAttr(e.target.value)}
                  placeholder="Attributo suggerito (opz. es. Intuito)"
                  aria-label="Attributo suggerito Prova Estesa"
                  className="rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <input
                  type="text"
                  value={extSuggestedSkill}
                  onChange={(e) => setExtSuggestedSkill(e.target.value)}
                  placeholder="Abilità suggerita (opz. es. Sopravvivenza)"
                  aria-label="Abilità suggerita Prova Estesa"
                  className="rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleStartExtendedCheck()}
                  className="rounded-lg bg-sky-500 px-3.5 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-sky-400"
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
              <div className="space-y-3 rounded-xl border border-sky-500/35 bg-[#10141c] p-3.5 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-100">
                      {activeExtendedCheck.title}
                    </div>
                    {activeExtendedCheck.description && (
                      <p className="text-xs text-slate-400">
                        {activeExtendedCheck.description}
                      </p>
                    )}
                    {(activeExtendedCheck.suggestedAttribute ||
                      activeExtendedCheck.suggestedSkill) && (
                      <div className="mt-1 flex flex-wrap gap-1.5 text-[11px] text-sky-200">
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
                    <span className="rounded bg-[#151922] px-2 py-1 font-bold text-amber-200">
                      Round {activeExtendedCheck.currentRound}
                      {activeExtendedCheck.maxRounds
                        ? ` / ${activeExtendedCheck.maxRounds}`
                        : ''}
                    </span>
                    <span className="rounded bg-sky-500/20 px-2 py-1 font-extrabold text-sky-100">
                      {activeExtendedCheck.currentSuccesses} /{' '}
                      {activeExtendedCheck.targetSuccesses} successi
                    </span>
                  </div>
                </div>

                {/* Barra progressi */}
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#1b2230]">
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
                    disabled={activeExtendedCheck.status !== 'active'}
                    onClick={() => void handleAdvanceExtendedCheckRound()}
                    className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25 disabled:opacity-40"
                  >
                    +1 Round
                  </button>
                  <button
                    type="button"
                    disabled={activeExtendedCheck.status === 'succeeded'}
                    onClick={() => void handleCloseExtendedCheck('succeeded')}
                    className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-40"
                  >
                    Segna Riuscita
                  </button>
                  <button
                    type="button"
                    disabled={activeExtendedCheck.status === 'failed'}
                    onClick={() => void handleCloseExtendedCheck('failed')}
                    className="rounded-lg border border-red-500/40 bg-red-500/15 px-3 py-1.5 text-xs font-bold text-red-200 hover:bg-red-500/25 disabled:opacity-40"
                  >
                    Segna Fallita
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleClearExtendedCheck()}
                    className="ml-auto rounded-lg border border-[#303a4f] bg-[#151922] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-[#1c222e]"
                  >
                    Rimuovi Prova
                  </button>
                </div>

                {/* Elenco contributi ricevuti */}
                {activeExtendedCheck.contributions.length > 0 ? (
                  <div className="space-y-1 border-t border-[#242c3c] pt-2">
                    <div className="text-[11px] font-semibold text-slate-400">
                      Contributi ricevuti ({activeExtendedCheck.contributions.length}):
                    </div>
                    <ul className="max-h-40 space-y-1 overflow-y-auto pr-1">
                      {activeExtendedCheck.contributions.map((c) => (
                        <li
                          key={c.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#242c3c] bg-[#151922] px-2.5 py-1 text-[11px]"
                        >
                          <span className="text-slate-200">
                            <strong>{c.actorName}</strong>{' '}
                            <span className="text-slate-400">({c.playerName})</span>
                            {c.note ? ` — ${c.note}` : ''}
                          </span>
                          <span className="font-mono-num font-bold text-emerald-300">
                            +{c.successes} succ. ({c.diceRolled}d6 • R{c.round})
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">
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
              <div className="space-y-4">
      {/* Blocco 3.0-J (D): Diario & Bacheca di Sessione Condivisa */}
      <section
        aria-label="Diario e Bacheca di Sessione"
        className="space-y-4 rounded-2xl border border-[#283142] bg-[#151922] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-100">
              <BookOpen className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>📖 Diario &amp; Bacheca di Sessione</span>
            </h2>
            <p className="text-xs text-slate-400">
              Luogo attuale, obiettivi attivi e note di campagna condivise con il tavolo.
            </p>
          </div>
          <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-200">
            {isLive
              ? '👁️ Visibile a tutti i giocatori in Stanza Live'
              : '💾 Salvato nella sessione locale'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* 1. Riepilogo / Luogo Attuale Fissato */}
          <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="master-journal-pinned"
                className="font-bold text-slate-200"
              >
                Riepilogo / Luogo Attuale Fissato
              </label>
              {pinnedDraft !== null &&
                pinnedDraft !== activeCampaignJournal.pinnedSummary && (
                  <span className="text-[10px] font-semibold text-amber-300">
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
              className="w-full rounded-lg border border-[#303a4f] bg-[#151922] p-2.5 text-xs text-slate-100 placeholder:text-slate-500"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handleSavePinnedSummary()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Salva Bacheca</span>
              </button>
            </div>
          </div>

          {/* 2. Obiettivi Attivi */}
          <div className="space-y-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3.5 text-xs">
            <div className="font-bold text-slate-200">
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
                className="min-w-0 flex-1 rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => void handleAddObjective()}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-500/20 px-2.5 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/30"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Aggiungi obiettivo</span>
              </button>
            </div>
            {activeCampaignJournal.objectives.length === 0 ? (
              <p className="text-[11px] text-slate-500">
                Nessun obiettivo attivo al momento.
              </p>
            ) : (
              <ul className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
                {activeCampaignJournal.objectives.map((obj) => (
                  <li
                    key={obj.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#242c3c] bg-[#151922] px-2.5 py-1.5"
                  >
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={obj.completed}
                        onChange={() => void handleToggleObjective(obj.id)}
                        className="h-3.5 w-3.5 rounded accent-emerald-400"
                      />
                      <span
                        className={`truncate ${
                          obj.completed
                            ? 'text-slate-500 line-through'
                            : 'text-slate-200'
                        }`}
                      >
                        {obj.text}
                      </span>
                    </label>
                    <button
                      type="button"
                      aria-label={`Rimuovi obiettivo ${obj.text}`}
                      onClick={() => void handleRemoveObjective(obj.id)}
                      className="rounded p-0.5 text-slate-400 hover:bg-red-500/20 hover:text-red-200"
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
        <div className="space-y-3 rounded-xl border border-[#283142] bg-[#10141c] p-3.5 text-xs">
          <div className="font-bold text-slate-200">
            Voci del Diario ({activeCampaignJournal.entries.length})
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
            <input
              type="text"
              value={newEntryTitle}
              onChange={(e) => setNewEntryTitle(e.target.value)}
              placeholder="Titolo nuova voce (es. Incontro col Prof. Oak)"
              aria-label="Titolo voce diario"
              className="rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
            />
            <select
              aria-label="Categoria voce diario"
              value={newEntryCategory}
              onChange={(e) =>
                setNewEntryCategory(
                  e.target.value as CampaignJournalEntry['category'],
                )
              }
              className="rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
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
              className="min-w-0 flex-1 rounded-lg border border-[#303a4f] bg-[#151922] p-2 text-xs text-slate-100 placeholder:text-slate-500"
            />
            <button
              type="button"
              onClick={() => void handleAddJournalEntry()}
              className="inline-flex shrink-0 items-center justify-center gap-1 self-end rounded-lg bg-amber-500 px-3 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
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
                    className="space-y-1 rounded-lg border border-[#242c3c] bg-[#151922] p-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-200">
                          {catLabel[entry.category] ?? entry.category}
                        </span>
                        <span className="font-bold text-slate-100">
                          {entry.title}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-[10px] text-slate-500">
                          {new Date(entry.updatedAt).toLocaleDateString('it-IT')}
                        </span>
                        <button
                          type="button"
                          aria-label={`Elimina voce ${entry.title}`}
                          onClick={() => void handleRemoveJournalEntry(entry.id)}
                          className="rounded p-1 text-slate-400 hover:bg-red-500/20 hover:text-red-200"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    {entry.body && (
                      <p className="whitespace-pre-wrap text-[11px] text-slate-300">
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
        className="overflow-hidden rounded-2xl border border-[#283142] bg-[#131720] transition-colors hover:border-emerald-400/45"
      >
        <button
          type="button"
          aria-expanded={openAccordions.wild}
          onClick={() => toggleAccordion('wild')}
          className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#181e2b]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-emerald-500/35 bg-emerald-500/15 text-base">
              🌿
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-100 sm:text-base">
                Pokémon Selvatici &amp; Habitat
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                <span className="rounded-md border border-[#2a3347] bg-[#0f131b] px-2 py-0.5 font-medium text-emerald-200">
                  {activeWildRoster.length} salvati • 8 habitat
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#303a4f] bg-[#0f131b] px-3 py-1 text-xs font-semibold text-slate-200">
            <span>{openAccordions.wild ? 'Chiudi' : 'Apri'}</span>
            <ChevronDown
              className={`h-4 w-4 text-emerald-300 transition-transform duration-200 ${
                openAccordions.wild ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {openAccordions.wild && (
          <div className="space-y-4 border-t border-[#283142] bg-[#0f131b]/60 p-4">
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
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={wildSubTab === tabId}
                  onClick={() => setWildSubTab(tabId)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    wildSubTab === tabId
                      ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100'
                      : 'border-[#2c364b] bg-[#151922] text-slate-300 hover:bg-[#1c222e]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {wildSubTab === 'manual' && (
              <div className="space-y-4">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Generator Form */}
        <form
          onSubmit={handleGenerate}
          className="space-y-4 rounded-2xl border border-[#283142] bg-[#151922] p-5 lg:col-span-5"
        >
          <div className="flex items-center gap-2 border-b border-[#283142] pb-3">
            <Crown className="h-5 w-5 text-amber-400" aria-hidden="true" />
            <h2 className="text-base font-bold text-slate-100">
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
              className="mb-1 block text-xs font-medium text-slate-300"
            >
              Rango
            </label>
            <select
              id="master-rank"
              value={rank}
              onChange={(e) => setRank(e.target.value as RankId)}
              className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
            >
              {RANK_ORDER.map((r) => (
                <option key={r} value={r}>
                  {RANK_CONFIGS[r].nameIt} (+{RANK_CONFIGS[r].attributePoints}{' '}
                  Attr, +{RANK_CONFIGS[r].skillPoints} Abilità • Cattura:{' '}
                  {RANK_CONFIGS[r].catchRequired} succ.)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="master-archetype"
              className="mb-1 block text-xs font-medium text-slate-300"
            >
              Distribuzione Punti (Archetipo)
            </label>
            <select
              id="master-archetype"
              value={archetype}
              onChange={(e) => setArchetype(e.target.value as WildArchetype)}
              className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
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
              className="mb-1 block text-xs font-medium text-slate-300"
            >
              Nome Incontro (opzionale)
            </label>
            <input
              id="master-nickname"
              type="text"
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              placeholder={`${data.speciesMap[speciesId]?.name ?? 'Pokémon'} Selvatico`}
              className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-sm text-slate-100"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-200">
            <input
              type="checkbox"
              checked={isAlpha}
              onChange={(e) => setIsAlpha(e.target.checked)}
              className="h-4 w-4 rounded accent-amber-400"
            />
            <span>Pokémon Alfa (+2 PS Base, pag. 101)</span>
          </label>

          <div>
            <label
              htmlFor="wild-special-tag"
              className="mb-1 block text-xs font-medium text-slate-400"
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
                setPreview((prev) => ({ ...prev, specialWildTag: tag }));
              }}
              className="w-full rounded-lg border border-[#303a4f] bg-[#10141c] px-3 py-2 text-xs text-slate-100"
            >
              <option value="none">Selvatico Standard</option>
              <option value="boss">Boss (+2 Difficoltà Cattura)</option>
              <option value="shadow">Ombra / Shadow (+2 Difficoltà Cattura)</option>
              <option value="uncatchable">Non Catturabile (Bloccato)</option>
            </select>
          </div>

          <button
            type="submit"
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#e5484d] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#f2555a]"
          >
            <Dices className="h-4 w-4" aria-hidden="true" />
            <span>Genera Pokémon Selvatico</span>
          </button>
        </form>

        {/* Preview Panel */}
        {previewSpecies && previewDerived && (
          <section
            aria-label="Anteprima Pokémon generato"
            className="space-y-4 rounded-2xl border border-[#283142] bg-[#151922] p-5 lg:col-span-7"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#283142] pb-4">
              <div className="flex min-w-0 items-center gap-3">
                <PokemonSprite
                  species={previewSpecies}
                  typeChart={data.typeChart}
                  size="lg"
                />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display truncate text-xl font-bold text-slate-100">
                      {preview.nickname}
                    </h2>
                    {preview.isAlpha && (
                      <span className="rounded bg-amber-500/20 px-2 py-0.5 text-xs font-bold text-amber-200">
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
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-[#262f40]"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Rigenera</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSaveWild(preview)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#1c222e] px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-[#262f40]"
                >
                  <BookmarkPlus className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                  <span>Salva</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSendWildToArena(preview)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
                >
                  <Swords className="h-4 w-4" aria-hidden="true" />
                  <span>Invia nell&apos;Arena come Nemico</span>
                </button>
              </div>
            </div>

            {savedNotice && (
              <p className="text-xs font-medium text-emerald-300">
                {savedNotice}
              </p>
            )}

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-lg border border-[#283142] bg-[#10141c] px-3 py-2">
                <div className="text-[11px] text-slate-400">PS Max</div>
                <div className="font-mono-num text-base font-bold text-slate-100">
                  {previewDerived.maxHp}
                </div>
              </div>
              <div className="rounded-lg border border-[#283142] bg-[#10141c] px-3 py-2">
                <div className="text-[11px] text-slate-400">Dif / D.Sp</div>
                <div className="font-mono-num text-base font-bold text-slate-100">
                  {previewDerived.baseDefense} / {previewDerived.baseSpDefense}
                </div>
              </div>
              <div className="rounded-lg border border-[#283142] bg-[#10141c] px-3 py-2">
                <div className="text-[11px] text-slate-400">Iniz / Schivata</div>
                <div className="font-mono-num text-base font-bold text-slate-100">
                  {previewDerived.baseInitiative} / {previewDerived.evasionPool}d6
                </div>
              </div>
              <div className="rounded-lg border border-[#283142] bg-[#10141c] px-3 py-2">
                <div className="text-[11px] text-slate-400">Cattura Richiesta</div>
                <div className="font-mono-num text-base font-bold text-amber-300">
                  {RANK_CONFIGS[preview.rank].catchRequired} succ.
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-xl border border-[#283142] bg-[#10141c] p-2.5 text-xs">
                <label
                  htmlFor="master-preview-ability"
                  className="mb-1 block font-semibold text-slate-400"
                >
                  Abilità (modificabile)
                </label>
                <select
                  id="master-preview-ability"
                  value={preview.abilityId}
                  onChange={(e) =>
                    setPreview((p) => ({ ...p, abilityId: e.target.value }))
                  }
                  className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100"
                >
                  {previewSpecies.abilities.map((abId) => (
                    <option key={abId} value={abId}>
                      {data.abilitiesMap[abId]?.nameIt ?? abId}
                    </option>
                  ))}
                </select>
              </div>
              <div className="rounded-xl border border-[#283142] bg-[#10141c] p-2.5 text-xs">
                <label
                  htmlFor="master-preview-held"
                  className="mb-1 block font-semibold text-slate-400"
                >
                  Strumento Tenuto (opzionale)
                </label>
                <select
                  id="master-preview-held"
                  value={preview.heldItem ?? ''}
                  onChange={(e) =>
                    setPreview((p) => ({
                      ...p,
                      heldItem: e.target.value || undefined,
                    }))
                  }
                  className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100"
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
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Attributi (modificabili a mano)
                </h3>
                {PHYSICAL_ATTRS.map(({ key, label }) => {
                  const cap = getEffectiveAttributeMax(
                    previewSpecies,
                    preview.rank,
                    key,
                  );
                  const minVal = previewSpecies.attributes[key].min;
                  return (
                    <DotTrack
                      key={key}
                      label={label}
                      value={preview.attributes[key]}
                      min={minVal}
                      max={cap}
                      onDecrement={() =>
                        setPreview((p) => ({
                          ...p,
                          attributes: {
                            ...p.attributes,
                            [key]: Math.max(minVal, p.attributes[key] - 1),
                          },
                        }))
                      }
                      onIncrement={() =>
                        setPreview((p) => ({
                          ...p,
                          attributes: {
                            ...p.attributes,
                            [key]: Math.min(cap, p.attributes[key] + 1),
                          },
                        }))
                      }
                    />
                  );
                })}
              </div>

              <div className="space-y-3">
                <div>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Abilità Principali
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {(Object.entries(preview.skills) as Array<[PokemonSkillKey, number]>)
                      .filter(([, val]) => val > 0)
                      .map(([k, val]) => (
                        <span
                          key={k}
                          className="font-mono-num rounded-md border border-[#283142] bg-[#10141c] px-2.5 py-1 text-xs text-slate-200"
                        >
                          {SKILL_LABELS[k]}: <strong>{val}</strong>
                        </span>
                      ))}
                  </div>
                </div>

                <div>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Mosse ({preview.knownMoveIds.length})
                  </h3>
                  <div className="space-y-1.5">
                    {preview.knownMoveIds.map((mId) => {
                      const m = data.movesMap[mId];
                      if (!m) return null;
                      return (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#283142] bg-[#10141c] px-3 py-1.5 text-xs"
                        >
                          <span className="font-semibold text-slate-100">
                            {m.nameIt}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <TypeBadge
                              type={m.type}
                              typeChart={data.typeChart}
                              size="sm"
                            />
                            {m.power > 0 && (
                              <span className="font-mono-num text-slate-300">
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
              <div className="space-y-4">
        {/* Generatore 8 Habitat & Orde */}
        <section className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-4">
          <h2 className="font-display flex items-center gap-2 text-sm font-bold text-slate-100">
            <Dices className="h-4 w-4 text-emerald-400" aria-hidden="true" />
            Incontri per 8 Habitat (p. 610) &amp; Orde (2–5)
          </h2>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <select
              aria-label="Habitat Incontro"
              value={selectedHabitat}
              onChange={(e) => setSelectedHabitat(e.target.value as HabitatId)}
              className="rounded-lg border border-[#303a4f] bg-[#10141c] px-2.5 py-2 text-xs text-slate-100"
            >
              {(Object.keys(HABITAT_CONFIGS) as HabitatId[]).map((hid) => (
                <option key={hid} value={hid}>
                  {HABITAT_CONFIGS[hid].nameIt}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                const enc = generateHabitatEncounter(
                  selectedHabitat,
                  rank,
                  data.pokedex,
                  data.movesMap,
                  activeDefenseMode,
                );
                setSpeciesId(enc.species.id);
                setPreview(enc.pokemon);
                setMasterToast(
                  `🌿 Incontro in ${enc.habitat.nameIt}: apparso ${enc.species.name} (${RANK_CONFIGS[rank].nameIt})!`,
                );
              }}
              className="rounded-lg bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
            >
              Genera Incontro Habitat
            </button>
          </div>
          <p className="text-[11px] text-slate-400">
            {HABITAT_CONFIGS[selectedHabitat].descriptionIt}
          </p>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#283142] pt-3">
            <span className="text-xs font-semibold text-slate-300">
              Genera Orda di {data.speciesMap[speciesId]?.name ?? 'Pokémon'}:
            </span>
            <select
              aria-label="Numero Pokémon Orda"
              value={hordeCount}
              onChange={(e) => setHordeCount(Number(e.target.value))}
              className="rounded-lg border border-[#303a4f] bg-[#10141c] px-2 py-1 text-xs text-slate-100"
            >
              {[2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n} Pokémon
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => {
                const sp = data.speciesMap[speciesId];
                if (!sp) return;
                const horde = generateHordeEncounter(
                  sp,
                  rank,
                  hordeCount,
                  data.movesMap,
                  activeDefenseMode,
                );
                void saveWildBatch(horde);
                setMasterToast(
                  `🐾 Orda di ${horde.length}× ${sp.name} aggiunta agli Incontri!`,
                );
              }}
              className="rounded-lg bg-[#e5484d]/20 px-3 py-1.5 text-xs font-bold text-red-200 hover:bg-[#e5484d]/30"
            >
              Aggiungi Orda agli Incontri
            </button>
            <button
              type="button"
              onClick={() => {
                const sp = data.speciesMap[speciesId];
                if (!sp) return;
                const horde = generateHordeEncounter(
                  sp,
                  rank,
                  hordeCount,
                  data.movesMap,
                  activeDefenseMode,
                );
                void (async () => {
                  await saveWildBatch(horde);
                  await deployMultiFormationToArena({
                    foePokemons: horde,
                    battleFormat: horde.length >= 3 ? 'horde' : '2v2',
                  });
                })();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#e5484d] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#d63d42]"
            >
              <Swords className="h-3.5 w-3.5" aria-hidden="true" />
              <span>🐺 Salva &amp; Schiera Orda in Arena ({hordeCount})</span>
            </button>
          </div>
        </section>
              </div>
            )}

            {wildSubTab === 'saved' && (
              <div className="space-y-4">
      {/* Saved Wild Encounters */}
      <section
        aria-label="Incontri selvatici salvati"
        className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-100">
            {isLive
              ? `Selvatici nella Stanza (${activeWildRoster.length})`
              : `Incontri Selvatici in Sessione (${activeWildRoster.length})`}
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {!isLive && livingParticipantPokemonCount >= 2 && (
              <button
                type="button"
                onClick={() => void deployTwoAlliesToArena()}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
              >
                <span>🤝 Schiera 2 Alleati (2v2)</span>
              </button>
            )}
            {livingWildRoster.length >= 2 && (
              <button
                type="button"
                onClick={() => {
                  const batch = livingWildRoster.slice(0, 5);
                  void deployMultiFormationToArena({
                    foePokemons: batch,
                    battleFormat: batch.length >= 3 ? 'horde' : '2v2',
                  });
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-[#e5484d] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#d63d42]"
              >
                <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  🐺 Schiera Selvatici come Orda (
                  {Math.min(livingWildRoster.length, 5)})
                </span>
              </button>
            )}
          </div>
        </div>

        {activeWildRoster.length === 0 ? (
          <p className="text-xs text-slate-400">
            Nessun Pokémon selvatico salvato. Genera un Pokémon qui sopra e
            invialo in Arena o salvalo.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {activeWildRoster.map((wild) => {
              const sp = data.speciesMap[wild.speciesId];
              if (!sp) return null;
              const stats = calculateDerivedStats(wild, sp, activeDefenseMode);
              return (
                <div
                  key={wild.instanceId}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-[#283142] bg-[#10141c] p-3.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <PokemonSprite
                        species={sp}
                        typeChart={data.typeChart}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <div className="font-display truncate text-sm font-bold text-slate-100">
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

                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-mono-num">
                      PS {wild.currentHp}/{stats.maxHp}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleSendWildToArena(wild)}
                        className="inline-flex items-center gap-1 rounded-md bg-amber-500 px-2.5 py-1 text-xs font-bold text-slate-950 hover:bg-amber-400"
                      >
                        <Swords className="h-3 w-3" aria-hidden="true" />
                        <span>Arena</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteWild(wild.instanceId)}
                        aria-label={`Elimina ${wild.nickname}`}
                        className="rounded-md border border-[#303a4f] bg-[#1c222e] p-1 text-slate-300 hover:text-red-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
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
        className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-100">
              <Dices className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span>Tracker Iniziativa &amp; Ordine Turni</span>
              <span className="font-mono-num rounded-md border border-[#303a4f] bg-[#10141c] px-2 py-0.5 text-[11px] font-bold text-amber-300">
                Round {activeTurnTracker.active ? activeTurnTracker.round : activeArena.round}
              </span>
              {activeTurnTracker.freeplayPaused && (
                <span className="rounded-md border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                  Pausa Roleplay
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-400">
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
          <p className="text-xs text-slate-500">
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
                      ? 'border-emerald-400 bg-emerald-500/15 text-emerald-100'
                      : entry.turnCompleted
                        ? 'border-[#252e40] bg-[#10141c] text-slate-400'
                        : 'border-[#283142] bg-[#10141c] text-slate-200'
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono-num font-bold text-amber-300">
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
                        <span className="rounded bg-slate-700/80 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300">
                          Ha agito
                        </span>
                      )}
                      {!entry.turnCompleted && entry.delayed && (
                        <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200">
                          Ritardato
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400">
                      <span>
                        {entry.side === 'foes' ? 'Nemico / Selvatico' : 'Squadra'}
                      </span>
                      <span className="font-mono-num text-sky-300">
                        Azioni {entry.actionsUsed}/{SOFT_MAX_ACTIONS_PER_ROUND}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-mono-num rounded-md bg-[#151922] px-2 py-1 text-sm font-bold text-amber-200">
                      {entry.initiativeTotal}
                    </span>
                    <div className="font-mono-num mt-0.5 text-[10px] text-slate-500">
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
        className="overflow-hidden rounded-2xl border border-[#283142] bg-[#131720] transition-colors hover:border-amber-400/45"
      >
        <button
          type="button"
          aria-expanded={openAccordions.npc}
          onClick={() => toggleAccordion('npc')}
          className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#181e2b]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-amber-500/35 bg-amber-500/15 text-base">
              🧑‍🎤
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-100 sm:text-base">
                Allenatori PNG &amp; Squadre
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                <span className="rounded-md border border-[#2a3347] bg-[#0f131b] px-2 py-0.5 font-medium text-amber-200">
                  {activeNpcRoster.length} PNG pronti
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#303a4f] bg-[#0f131b] px-3 py-1 text-xs font-semibold text-slate-200">
            <span>{openAccordions.npc ? 'Chiudi' : 'Apri'}</span>
            <ChevronDown
              className={`h-4 w-4 text-amber-300 transition-transform duration-200 ${
                openAccordions.npc ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {openAccordions.npc && (
          <div className="space-y-4 border-t border-[#283142] bg-[#0f131b]/60 p-4">
            <div
              role="tablist"
              aria-label="Sotto-sezioni Allenatori PNG e Squadre"
              className="flex flex-wrap gap-2"
            >
              <button
                type="button"
                role="tab"
                aria-selected={npcSubTab === 'roster'}
                onClick={() => setNpcSubTab('roster')}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  npcSubTab === 'roster'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                    : 'border-[#2c364b] bg-[#151922] text-slate-300 hover:bg-[#1c222e]'
                }`}
              >
                Roster &amp; Schieramento ({activeNpcRoster.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={npcSubTab === 'editor'}
                onClick={() => setNpcSubTab('editor')}
                className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                  npcSubTab === 'editor'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-100'
                    : 'border-[#2c364b] bg-[#151922] text-slate-300 hover:bg-[#1c222e]'
                }`}
              >
                {editingNpcId ? 'Modifica PNG selezionato' : 'Crea / Modifica PNG'}
              </button>
            </div>

            {npcSubTab === 'roster' && (
              <section className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display flex items-center gap-2 text-sm font-bold text-slate-100">
                    <Crown className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    Roster Allenatori PNG / Capipalestra ({activeNpcRoster.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      handleResetNpcEditor();
                      setNpcSubTab('editor');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Nuovo PNG</span>
                  </button>
                </div>

                {activeNpcRoster.length === 0 ? (
                  <p className="rounded-xl border border-[#283142] bg-[#10141c] p-4 text-xs text-slate-400">
                    Nessun PNG salvato. Usa &quot;Crea / Modifica PNG&quot; per
                    preparare Capipalestra, Rivali o Allenatori con squadre fino
                    a 6 Pokémon.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {activeNpcRoster.map((npc) => (
                      <div
                        key={npc.id}
                        className="space-y-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-bold text-slate-100">
                              {npc.title} {npc.name}
                            </span>
                            <RankBadge rank={npc.rank} />
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleStartEditNpc(npc)}
                              className="inline-flex items-center gap-1 rounded border border-slate-500/40 bg-slate-500/15 px-2 py-0.5 text-[10px] font-bold text-slate-200 hover:bg-slate-500/25"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                              <span>Modifica</span>
                            </button>
                            {npc.team.length < 6 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const updated: NpcTrainer = {
                                    ...npc,
                                    team: [
                                      ...npc.team,
                                      {
                                        ...preview,
                                        instanceId: `npc-pkmn-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                                        nickname: `${preview.nickname} (${npc.name})`,
                                        specialWildTag: 'uncatchable',
                                      },
                                    ],
                                  };
                                  if (isLive) void saveRoomNpcTrainer(updated);
                                  else saveNpcTrainer(updated);
                                  setMasterToast(
                                    `+1 Pokémon (${preview.nickname}) aggiunto alla squadra di ${npc.name}.`,
                                  );
                                }}
                                className="rounded bg-sky-500/20 px-2 py-0.5 text-[10px] font-bold text-sky-200 hover:bg-sky-500/30"
                              >
                                + Anteprima ({npc.team.length}/6)
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                for (const p of npc.team) {
                                  handleSaveWild(p);
                                }
                                const lead =
                                  npc.team.find((p) => p.currentHp > 0) ??
                                  npc.team[0];
                                if (lead) {
                                  handleSendWildToArena(lead, npc.id);
                                }
                                setMasterToast(
                                  `⚔️ Squadra di ${npc.name} (${npc.team.length}) caricata in Arena!`,
                                );
                              }}
                              className="rounded bg-[#e5484d] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#d63d42]"
                            >
                              Schiera in Arena (1v1)
                            </button>
                            {npc.team.filter((p) => p.currentHp > 0).length >= 2 && (
                              <button
                                type="button"
                                onClick={() => {
                                  const pair = npc.team
                                    .filter((p) => p.currentHp > 0)
                                    .slice(0, 2);
                                  void (async () => {
                                    await saveWildBatch(npc.team);
                                    await deployMultiFormationToArena({
                                      foePokemons: pair,
                                      battleFormat: '2v2',
                                      npcTrainerId: npc.id,
                                      npcTrainerName: npc.name,
                                    });
                                  })();
                                }}
                                className="rounded border border-amber-500/40 bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/30"
                              >
                                ⚔️ Schiera Coppia (2v2)
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`Elimina PNG ${npc.name}`}
                              onClick={() => {
                                if (isLive) void removeRoomNpcTrainer(npc.id);
                                else removeNpcTrainer(npc.id);
                                if (editingNpcId === npc.id) {
                                  handleResetNpcEditor();
                                }
                              }}
                              className="rounded border border-red-500/30 p-1 text-red-300 hover:bg-red-500/15"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {npc.team.map((p) => (
                            <span
                              key={p.instanceId}
                              className="rounded-lg border border-[#283142] bg-[#151922] px-2 py-0.5 text-[11px] text-slate-300"
                            >
                              {p.nickname} ({p.currentHp} PS)
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {npcSubTab === 'editor' && (
              <section className="space-y-4 rounded-2xl border border-[#283142] bg-[#151922] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display flex items-center gap-2 text-sm font-bold text-slate-100">
                    <Crown className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    {editingNpcId
                      ? 'Modifica Allenatore PNG'
                      : 'Crea Nuovo Allenatore PNG / Capipalestra'}
                  </h2>
                  {editingNpcId && (
                    <button
                      type="button"
                      onClick={handleResetNpcEditor}
                      className="rounded-lg border border-[#303a4f] bg-[#10141c] px-2.5 py-1 text-xs font-semibold text-slate-300 hover:bg-[#1c222e]"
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
                    className="rounded-lg border border-[#303a4f] bg-[#10141c] px-2.5 py-2 text-xs text-slate-100"
                  />
                  <input
                    type="text"
                    value={npcTitle}
                    onChange={(e) => setNpcTitle(e.target.value)}
                    placeholder="Titolo (es. Capopalestra)"
                    className="rounded-lg border border-[#303a4f] bg-[#10141c] px-2.5 py-2 text-xs text-slate-100"
                  />
                  <select
                    aria-label="Rango PNG"
                    value={npcRank}
                    onChange={(e) => setNpcRank(e.target.value as RankId)}
                    className="rounded-lg border border-[#303a4f] bg-[#10141c] px-2.5 py-2 text-xs text-slate-100"
                  >
                    {RANK_ORDER.map((r) => (
                      <option key={r} value={r}>
                        {RANK_CONFIGS[r].nameIt}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-200">
                      Squadra PNG ({npcDraftTeam.length}/6)
                    </span>
                    <button
                      type="button"
                      disabled={npcDraftTeam.length >= 6}
                      onClick={() => {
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
                      className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-xs font-bold text-sky-200 hover:bg-sky-500/25 disabled:opacity-40"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        Aggiungi Anteprima Corrente ({preview.nickname})
                      </span>
                    </button>
                  </div>

                  {npcDraftTeam.length === 0 ? (
                    <p className="text-[11px] text-slate-400">
                      Se salvi con squadra vuota, verrà incluso automaticamente
                      il Pokémon in Anteprima ({preview.nickname}). Puoi
                      generare altri Pokémon dalla tendina &quot;Pokémon
                      Selvatici &amp; Habitat&quot; e aggiungerli qui.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {npcDraftTeam.map((p, idx) => (
                        <li
                          key={p.instanceId}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#242c3c] bg-[#151922] px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono-num text-slate-500">
                              #{idx + 1}
                            </span>
                            <span className="font-semibold text-slate-100">
                              {p.nickname}
                            </span>
                            <RankBadge rank={p.rank} />
                            <span className="font-mono-num text-slate-400">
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
                            className="rounded border border-red-500/30 p-1 text-red-300 hover:bg-red-500/15"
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
                    onClick={handleSaveNpcEditor}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-amber-400"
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
        className="overflow-hidden rounded-2xl border border-[#283142] bg-[#131720] transition-colors hover:border-purple-400/45"
      >
        <button
          type="button"
          aria-expanded={openAccordions.toolkit}
          onClick={() => toggleAccordion('toolkit')}
          className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#181e2b]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-purple-500/35 bg-purple-500/15 text-base">
              🧰
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-100 sm:text-base">
                Toolkit Rapido &amp; Backup
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                <span
                  className={`rounded-md border px-2 py-0.5 font-medium ${
                    activeMasterRequest
                      ? 'border-amber-400/60 bg-amber-500/20 font-bold text-amber-100'
                      : 'border-[#2a3347] bg-[#0f131b] text-slate-300'
                  }`}
                >
                  {activeMasterRequest ? '🔔 Richiesta attiva' : 'Strumenti & Backup'}
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#303a4f] bg-[#0f131b] px-3 py-1 text-xs font-semibold text-slate-200">
            <span>{openAccordions.toolkit ? 'Chiudi' : 'Apri'}</span>
            <ChevronDown
              className={`h-4 w-4 text-purple-300 transition-transform duration-200 ${
                openAccordions.toolkit ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {openAccordions.toolkit && (
          <div className="space-y-4 border-t border-[#283142] bg-[#0f131b]/60 p-4">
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
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={toolkitSubTab === tabId}
                  onClick={() => setToolkitSubTab(tabId)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    toolkitSubTab === tabId
                      ? 'border-purple-400 bg-purple-500/20 text-purple-100'
                      : 'border-[#2c364b] bg-[#151922] text-slate-300 hover:bg-[#1c222e]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {toolkitSubTab === 'requests' && (
              <div className="space-y-4">
      {/* Blocco 2A (alpha-1.2.S): Richiedi Azione / Tiro (1-clic con preset rapidi) */}
      <section
        aria-label="Richiedi Azione o Tiro ai Giocatori"
        className="space-y-3 rounded-2xl border border-amber-500/35 bg-[#151922] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-100">
              <BellRing className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span>Richiedi Azione / Tiro</span>
            </h2>
            <p className="text-xs text-slate-400">
              Invia in 1 clic una richiesta di tiro, reazione in Arena, cura o
              cambio Pokémon{isLive ? ' ai giocatori in stanza' : ' in locale'}.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-[11px] font-semibold text-slate-400">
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
                      ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                      : 'border-[#303a4f] bg-[#10141c] text-slate-300 hover:bg-[#1c222e]'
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
              <div className="flex flex-wrap items-center gap-2 font-bold text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{formatMasterRequestSummary(activeMasterRequest)}</span>
                <span className="font-mono-num rounded bg-[#10141c]/80 px-2 py-0.5 text-[11px] font-bold text-amber-200">
                  {activeMasterRequest.completedBy.length}/
                  {activeRequestTargetCount} completati
                </span>
              </div>
              {activeMasterRequest.reason && (
                <p className="truncate text-[11px] text-emerald-100/85">
                  Nota: {activeMasterRequest.reason}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleClearMasterRequest()}
              className="inline-flex items-center gap-1 rounded-lg border border-red-400/45 bg-red-500/15 px-2.5 py-1 text-xs font-bold text-red-200 hover:bg-red-500/25"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chiudi Richiesta</span>
            </button>
          </div>
        )}

        {/* Destinatari & Nota opzionale */}
        <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs lg:grid-cols-12">
          <div className="space-y-1.5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-slate-300">Destinatari:</span>
              <button
                type="button"
                aria-pressed={reqTargetMode === 'all'}
                onClick={() => setReqTargetMode('all')}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  reqTargetMode === 'all'
                    ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                    : 'border-[#303a4f] bg-[#151922] text-slate-300 hover:bg-[#1c222e]'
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
                          ? 'border-sky-400/60 bg-sky-500/20 text-sky-100'
                          : 'border-[#303a4f] bg-[#151922] text-slate-400 hover:text-slate-200'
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
              className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
            />
          </div>
        </div>

        {/* 1. Tiro / Prova (skill_check) */}
        <div className="space-y-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-amber-200">
              1. Tiro / Prova (1-clic Preset o Personalizzata)
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {SKILL_CHECK_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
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
                    ...(reqModifier !== 0 ? { modifier: reqModifier } : {}),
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
                className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-bold text-amber-100 hover:bg-amber-500/25"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-[#202736] pt-2.5">
            <select
              aria-label="Attributo o Tratto per la prova"
              value={reqAttr}
              onChange={(e) =>
                setReqAttr(e.target.value as AttributeOrTraitKey)
              }
              className="rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1.5 text-xs text-slate-100"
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
              className="rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1.5 text-xs text-slate-100"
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

            <label className="inline-flex items-center gap-1 text-[11px] text-slate-300">
              <span>Mod:</span>
              <input
                type="number"
                min={-6}
                max={6}
                value={reqModifier}
                onChange={(e) =>
                  setReqModifier(
                    Math.max(-6, Math.min(6, Math.trunc(Number(e.target.value) || 0))),
                  )
                }
                aria-label="Modificatore dadi prova"
                className="font-mono-num w-14 rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100"
              />
            </label>

            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-200">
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
                className="min-w-0 flex-1 rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100 placeholder:text-slate-500"
              />
            )}

            <button
              type="button"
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
                  ...(reqModifier !== 0 ? { modifier: reqModifier } : {}),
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
              className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-amber-400"
            >
              Invia Prova
            </button>
          </div>
        </div>

        {/* 2. Arena, 3. Oggetto/Cura/Riposo, 4. Cambio/Schieramento */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {/* Reazione / Azione in Arena */}
          <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
            <div className="font-bold text-red-200">
              2. Reazione / Azione in Arena
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(ARENA_REACTION_LABELS) as ArenaReactionKind[]).map(
                (reaction) => (
                  <button
                    key={reaction}
                    type="button"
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
                    className="rounded-lg border border-red-500/40 bg-red-500/15 px-2.5 py-1.5 text-[11px] font-bold text-red-100 hover:bg-red-500/25"
                  >
                    {ARENA_REACTION_LABELS[reaction]}
                  </button>
                ),
              )}
            </div>
          </div>

          {/* Uso Oggetto / Cura / Riposo */}
          <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-bold text-emerald-200">
                3. Oggetto / Cura / Riposo
              </span>
              <select
                aria-label="Oggetto suggerito opzionale"
                value={reqItemId}
                onChange={(e) => setReqItemId(e.target.value)}
                className="max-w-[140px] rounded border border-[#303a4f] bg-[#151922] px-1.5 py-0.5 text-[11px] text-slate-200"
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
                    className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-1.5 text-[11px] font-bold text-emerald-100 hover:bg-emerald-500/25"
                  >
                    {ITEM_OR_REST_LABELS[action]}
                  </button>
                ),
              )}
            </div>
          </div>

          {/* Cambio / Schieramento Pokémon */}
          <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
            <div className="font-bold text-sky-200">
              4. Cambio / Schieramento Pokémon
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(SWITCH_POKEMON_LABELS) as MasterSwitchKind[]).map(
                (action) => (
                  <button
                    key={action}
                    type="button"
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
                    className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1.5 text-[11px] font-bold text-sky-100 hover:bg-sky-500/25"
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
              <div className="space-y-4">
      {/* Blocco 4 (alpha-1.1.S): Toolkit Rapido del Master — 3 Micro-Generatori al Volo */}
      <section
        aria-label="Toolkit Rapido del Master: Generatori al Volo"
        className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-5"
      >
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-100">
            <Dices className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <span>Toolkit Rapido del Master — Generatori al Volo</span>
          </h2>
          <p className="text-xs text-slate-400">
            Improvvisa in 1 clic PNG con tratto narrativo, imprevisti di viaggio
            calibrati sull&apos;ambiente e bottini bilanciati per Rango.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {/* 1. Nome & Spunto PNG */}
          <div className="space-y-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="quick-npc-cat"
                className="font-bold text-slate-100"
              >
                1. Nome &amp; Spunto PNG
              </label>
              <select
                id="quick-npc-cat"
                value={quickNpcCat}
                onChange={(e) =>
                  setQuickNpcCat(e.target.value as QuickNpcCategory)
                }
                className="rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-[11px] text-slate-200"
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
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Genera Nome PNG</span>
            </button>

            {quickNpcResult && (
              <div className="space-y-2 rounded-lg border border-[#283142] bg-[#151922] p-2.5">
                <div>
                  <div className="font-bold text-amber-200">
                    {quickNpcResult.fullName}
                  </div>
                  <div className="text-[11px] font-semibold text-slate-300">
                    {quickNpcResult.roleIt}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {quickNpcResult.traitIt}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setNpcName(quickNpcResult.fullName);
                      setNpcTitle(quickNpcResult.roleIt);
                      setMasterToast(
                        `👤 Modulo PNG compilato: ${quickNpcResult.fullName} (${quickNpcResult.roleIt}).`,
                      );
                    }}
                    className="rounded border border-[#303a4f] bg-[#10141c] px-2 py-1 text-[11px] font-semibold text-slate-200 hover:bg-[#1c222e]"
                  >
                    Usa in Nuovo PNG
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMasterToast(quickNpcResult.summaryIt);
                      if (isLive)
                        void appendRoomLog('info', quickNpcResult.summaryIt);
                      else appendCombatLog('info', quickNpcResult.summaryIt);
                    }}
                    className="rounded border border-amber-400/40 bg-amber-500/15 px-2 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                  >
                    Invia al Log
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 2. Imprevisto di Viaggio */}
          <div className="space-y-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="quick-travel-env"
                className="font-bold text-slate-100"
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
                className="rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-[11px] text-slate-200"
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
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/30"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Genera Imprevisto</span>
            </button>

            {travelResult && (
              <div className="space-y-2 rounded-lg border border-[#283142] bg-[#151922] p-2.5">
                <div>
                  <div className="font-bold text-sky-200">
                    {travelResult.titleIt}
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-300">
                    {travelResult.descriptionIt}
                  </p>
                  <p className="mt-1 text-[11px] font-semibold text-amber-200">
                    Prova: {travelResult.suggestedCheckIt} (Diff.{' '}
                    {travelResult.difficulty})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMasterToast(travelResult.summaryIt);
                    if (isLive)
                      void appendRoomLog('info', travelResult.summaryIt);
                    else appendCombatLog('info', travelResult.summaryIt);
                  }}
                  className="rounded border border-sky-400/40 bg-sky-500/15 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/25"
                >
                  Invia al Log
                </button>
              </div>
            )}
          </div>

          {/* 3. Bottino Rapido per Rango */}
          <div className="space-y-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="quick-loot-rank"
                className="font-bold text-slate-100"
              >
                3. Bottino Rapido per Rango
              </label>
              <select
                id="quick-loot-rank"
                value={lootRank}
                onChange={(e) => setLootRank(e.target.value as RankId)}
                className="rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-[11px] text-slate-200"
              >
                {RANK_ORDER.map((r) => (
                  <option key={r} value={r}>
                    {RANK_CONFIGS[r].nameIt}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() =>
                setLootResult(generateQuickLootForRank(lootRank, data.items))
              }
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Genera Bottino</span>
            </button>

            {lootResult && (
              <div className="space-y-2 rounded-lg border border-[#283142] bg-[#151922] p-2.5">
                <div className="font-bold text-emerald-200">
                  ₽{lootResult.money.toLocaleString('it-IT')} +{' '}
                  {lootResult.itemQty}× {lootResult.itemNameIt}
                </div>
                <div className="text-[11px] text-slate-400">
                  Fascia Rango: {lootResult.rankNameIt}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      void handleExecuteGroupReward({
                        moneyDelta: lootResult.money,
                        itemId: lootResult.itemId,
                        itemQty: lootResult.itemQty,
                      })
                    }
                    className="rounded bg-emerald-500 px-2.5 py-1 text-[11px] font-extrabold text-slate-950 hover:bg-emerald-400"
                  >
                    Assegna subito al Gruppo
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMasterToast(lootResult.summaryIt);
                      if (isLive)
                        void appendRoomLog('info', lootResult.summaryIt);
                      else appendCombatLog('info', lootResult.summaryIt);
                    }}
                    className="rounded border border-emerald-400/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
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
        <section className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-4">
          <h2 className="font-display flex items-center gap-2 text-sm font-bold text-slate-100">
            <EyeOff className="h-4 w-4 text-purple-400" aria-hidden="true" />
            Tiri Segreti del Master (Privati finché non rivelati)
          </h2>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={secretLabel}
              onChange={(e) => setSecretLabel(e.target.value)}
              placeholder="Es. Percezione PNG / Trappola..."
              className="min-w-0 flex-1 rounded-lg border border-[#303a4f] bg-[#10141c] px-2.5 py-1.5 text-xs text-slate-100"
            />
            <input
              type="number"
              min={1}
              max={20}
              value={secretPool}
              onChange={(e) =>
                setSecretPool(Math.max(1, Math.min(20, Number(e.target.value) || 1)))
              }
              aria-label="Numero dadi tiro segreto"
              className="w-16 rounded-lg border border-[#303a4f] bg-[#10141c] px-2 py-1.5 text-xs text-slate-100"
            />
            <button
              type="button"
              onClick={() => {
                const entry = createSecretMasterRoll(secretLabel, secretPool);
                setSecretRolls((prev) => [entry, ...prev.slice(0, 9)]);
                setSecretLabel('');
              }}
              className="rounded-lg bg-purple-500/25 px-3 py-1.5 text-xs font-bold text-purple-100 hover:bg-purple-500/35"
            >
              Tira Segreto
            </button>
          </div>

          {secretRolls.length > 0 && (
            <ul className="max-h-40 space-y-1.5 overflow-y-auto">
              {secretRolls.map((r) => (
                <li
                  key={r.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#283142] bg-[#10141c] px-2.5 py-1.5 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-200">{r.label}</span>{' '}
                    <span className="font-mono-num text-purple-300">
                      ({r.dicePool}d6 → {r.successes} succ. [{r.dice.join(', ')}])
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={r.revealed}
                    onClick={() => {
                      const msg = `🎲 [Tiro Master Rivelato] ${r.label}: ${r.dicePool}d6 → ${r.successes} successi [${r.dice.join(', ')}]`;
                      if (isLive) void appendRoomLog('info', msg);
                      else appendCombatLog('info', msg);
                      setSecretRolls((prev) =>
                        prev.map((x) =>
                          x.id === r.id ? { ...x, revealed: true } : x,
                        ),
                      );
                    }}
                    className="rounded bg-purple-500/20 px-2 py-0.5 text-[11px] font-bold text-purple-200 hover:bg-purple-500/30 disabled:opacity-40"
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
              <div className="space-y-4">
      {/* Blocco 3.0-J (E): Backup Campagna — Export / Import Snapshot JSON Stanza Live */}
      <section
        aria-label="Backup Campagna Snapshot Stanza Live"
        className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-100">
              <HardDrive className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <span>💾 Backup Campagna — Snapshot Stanza Live</span>
            </h2>
            <p className="text-xs text-slate-400">
              Salva o ripristina l&apos;intero stato della Stanza Live (giocatori, squadre, selvatici, PNG, diario, prove estese e gara).
            </p>
          </div>
          {isLive && roomCode && (
            <span className="font-mono-num rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-xs font-bold text-sky-200">
              Stanza: {roomCode}
            </span>
          )}
        </div>

        {!isLive ? (
          <div className="rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs text-slate-300">
            ℹ️ Sei in modalità <strong>Locale</strong>: il backup completo della tua sessione locale è già disponibile nella barra di navigazione in alto con <strong>Esporta / Importa JSON</strong>. Connettiti a una Stanza Live come Master per esportare o ripristinare uno Snapshot di gruppo.
          </div>
        ) : (
          <div className="space-y-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleExportRoomSnapshot}
                className="inline-flex items-center gap-1.5 rounded-xl bg-sky-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 hover:bg-sky-400"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Esporta Snapshot Stanza Live (.json)</span>
              </button>

              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-500/45 bg-amber-500/15 px-3.5 py-2 text-xs font-bold text-amber-100 hover:bg-amber-500/25">
                <Upload className="h-4 w-4" aria-hidden="true" />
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
                className={`rounded-lg border px-3 py-2 text-xs ${
                  snapshotStatusMsg.kind === 'ok'
                    ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                    : 'border-red-500/40 bg-red-500/10 text-red-200'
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
                  <div className="font-bold text-amber-100">
                    ⚠️ Anteprima Snapshot pronto per il ripristino
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 text-[11px] text-slate-200 sm:grid-cols-2 lg:grid-cols-3">
                    <div>
                      Stanza origine:{' '}
                      <strong className="font-mono-num text-amber-200">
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
                  <p className="text-[11px] text-amber-200">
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
                      className="rounded-lg border border-[#303a4f] bg-[#151922] px-3 py-1.5 text-xs font-semibold text-slate-300 hover:bg-[#1c222e]"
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
        className="overflow-hidden rounded-2xl border border-[#283142] bg-[#131720] transition-colors hover:border-sky-400/45"
      >
        <button
          type="button"
          aria-expanded={openAccordions.players}
          onClick={() => toggleAccordion('players')}
          className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-[#181e2b]"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-500/35 bg-sky-500/15 text-base">
              🎁
            </span>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-100 sm:text-base">
                Giocatori, Schede &amp; Regali
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                <span className="rounded-md border border-[#2a3347] bg-[#0f131b] px-2 py-0.5 font-medium text-sky-200">
                  {isLive
                    ? `${roomParticipants.length} Giocatori`
                    : 'Sessione Locale'} 
                  • {lockManualPokedexAdd ? 'Pokédex bloccato' : 'Pokédex libero'}
                </span>
              </div>
            </div>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#303a4f] bg-[#0f131b] px-3 py-1 text-xs font-semibold text-slate-200">
            <span>{openAccordions.players ? 'Chiudi' : 'Apri'}</span>
            <ChevronDown
              className={`h-4 w-4 text-sky-300 transition-transform duration-200 ${
                openAccordions.players ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </span>
        </button>

        {openAccordions.players && (
          <div className="space-y-4 border-t border-[#283142] bg-[#0f131b]/60 p-4">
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
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  role="tab"
                  aria-selected={playersSubTab === tabId}
                  onClick={() => setPlayersSubTab(tabId)}
                  className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                    playersSubTab === tabId
                      ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                      : 'border-[#2c364b] bg-[#151922] text-slate-300 hover:bg-[#1c222e]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {playersSubTab === 'roster' && (
              <div className="space-y-4">
                {/* Toggle Blocco Pokédex Manuale */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-[#151922] p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-100">
                      {lockManualPokedexAdd ? (
                        <Lock
                          className="h-4 w-4 text-amber-400"
                          aria-hidden="true"
                        />
                      ) : (
                        <Unlock
                          className="h-4 w-4 text-emerald-400"
                          aria-hidden="true"
                        />
                      )}
                      <span>
                        🔒 Blocca &quot;Aggiungi dal Pokédex&quot; per i Giocatori
                      </span>
                    </div>
                    <p className="text-xs text-slate-400">
                      Quando attivo, i Giocatori non possono aggiungere Pokémon
                      liberamente dal Pokédex: potranno ottenerli solo tramite
                      Cattura in Arena o tramite &quot;Regala Pokémon&quot; del
                      Master.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={lockManualPokedexAdd}
                    onClick={() => void handleToggleLockPokedex()}
                    className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition-colors ${
                      lockManualPokedexAdd
                        ? 'border-amber-400 bg-amber-500/25 text-amber-100 hover:bg-amber-500/35'
                        : 'border-[#303a4f] bg-[#10141c] text-slate-200 hover:bg-[#1c222e]'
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
          className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-100">
              <Users className="h-4 w-4 text-sky-400" aria-hidden="true" />
              <span>Controlli Live Partecipanti ({roomParticipants.length})</span>
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              {livingParticipantPokemonCount >= 2 && (
                <button
                  type="button"
                  onClick={() => void deployTwoAlliesToArena()}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25"
                >
                  <span>🤝 Schiera 2 Alleati (2v2)</span>
                </button>
              )}
              <button
                type="button"
                onClick={() =>
                  void setRoomHideEnemyDetails(!roomDoc.hideEnemyDetails)
                }
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  roomDoc.hideEnemyDetails
                    ? 'border-purple-400 bg-purple-500/20 text-purple-100'
                    : 'border-[#303a4f] bg-[#10141c] text-slate-300 hover:bg-[#1c222e]'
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
                p.team,
                p.pcBox ?? [],
              );
              const pEggCount = (p.eggs ?? []).length;
              return (
              <div
                key={p.playerId}
                className="space-y-2.5 rounded-xl border border-[#283142] bg-[#10141c] p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-slate-100">
                      {p.trainerName}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        p.role === 'master'
                          ? 'bg-amber-500/20 text-amber-200'
                          : 'bg-[#1c222e] text-slate-300'
                      }`}
                    >
                      {p.role === 'master' ? 'Master' : 'Giocatore'}
                    </span>
                    <RankBadge rank={p.trainerRank} />
                    <span className="font-mono-num rounded bg-amber-500/10 px-1.5 py-0.5 text-[11px] font-semibold text-amber-200">
                      ₽{(p.money ?? DEFAULT_ROOM_PLAYER_MONEY).toLocaleString('it-IT')}
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        void grantRoomPlayerReward(p.playerId, {
                          moneyDelta: 500,
                        });
                        setMasterToast(
                          `+₽500 assegnati a ${p.trainerName}.`,
                        );
                      }}
                      className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-500/25"
                    >
                      +₽500
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void grantRoomPlayerReward(p.playerId, {
                          itemId: rewardItemId,
                          itemQty: rewardItemQty,
                        });
                        setMasterToast(
                          `+${rewardItemQty}× ${
                            data.itemsMap[rewardItemId]?.nameIt ?? rewardItemId
                          } assegnato a ${p.trainerName}.`,
                        );
                      }}
                      className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-200 hover:bg-emerald-500/25"
                    >
                      +{rewardItemQty}× Oggetto
                    </button>
                  </div>
                </div>

                {/* Mini-riepilogo Medaglie / Fiocchi / Uova & Promozione Rango */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <span
                    title={pRankEval.reasonIt}
                    className="font-mono-num inline-flex items-center gap-1.5 rounded border border-[#242c3c] bg-[#151922] px-2 py-0.5 text-slate-300"
                  >
                    <span>🏅 {pRankEval.badgeCount} Medaglie</span>
                    <span>•</span>
                    <span>🎀 {pRankEval.ribbonCount} Fiocchi</span>
                    <span>•</span>
                    <span>🥚 {pEggCount} Uova</span>
                  </span>
                  {pRankEval.canPromote && pRankEval.nextRank && (
                    <span
                      title={pRankEval.reasonIt}
                      className="inline-flex items-center gap-1 rounded border border-amber-400/70 bg-amber-500/20 px-2 py-0.5 font-bold text-amber-100"
                    >
                      ⭐ Promozione pronta →{' '}
                      {RANK_CONFIGS[pRankEval.nextRank]?.nameIt ??
                        pRankEval.nextRank}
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/45 bg-sky-500/15 px-2.5 py-1 text-xs font-bold text-sky-100 hover:bg-sky-500/25"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      👁️ Squadra &amp; Box PC ({p.team.length}/6 •{' '}
                      {(p.pcBox ?? []).length} Box)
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
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/45 bg-amber-500/15 px-2.5 py-1 text-xs font-bold text-amber-100 hover:bg-amber-500/25"
                  >
                    <ClipboardList className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>📋 Scheda &amp; Zaino</span>
                  </button>
                </div>

                {p.team.length === 0 ? (
                  <p className="text-xs text-slate-500">Nessun Pokémon attivo.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {p.team.map((pkmn) => {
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
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#202736] bg-[#151922] px-2.5 py-1.5 text-xs"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <PokemonSprite
                              species={sp}
                              speciesId={pkmn.speciesId}
                              name={sp?.name ?? pkmn.nickname}
                              typeChart={data.typeChart}
                              size="xs"
                            />
                            <span className="truncate font-semibold text-slate-100">
                              {pkmn.nickname}
                            </span>
                            <RankBadge rank={pkmn.rank} />
                            <span className="font-mono-num text-slate-400">
                              PS {pkmn.currentHp}/{maxHp} • PA {pkmn.trainingPoints}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                void updateRoomPokemon(refId, (prev) => ({
                                  ...prev,
                                  trainingPoints: prev.trainingPoints + 1,
                                }))
                              }
                              className="rounded border border-amber-500/35 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/20"
                            >
                              +1 PA
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void updateRoomPokemon(refId, (prev) => ({
                                  ...prev,
                                  currentHp: Math.max(0, prev.currentHp - 1),
                                }))
                              }
                              className="rounded border border-red-500/35 bg-red-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-red-200 hover:bg-red-500/20"
                            >
                              −1 PS
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                void updateRoomPokemon(refId, (prev) => ({
                                  ...prev,
                                  currentHp: maxHp,
                                  statuses: [],
                                }))
                              }
                              className="rounded border border-emerald-500/35 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-200 hover:bg-emerald-500/20"
                            >
                              Cura
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void setRoomAttacker(refId);
                                setActiveTab('arena');
                              }}
                              className="rounded border border-[#303a4f] bg-[#1c222e] px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:bg-[#262f40]"
                            >
                              Att.
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                void setRoomDefender(refId);
                                setActiveTab('arena');
                              }}
                              className="rounded border border-[#303a4f] bg-[#1c222e] px-2 py-0.5 text-[10px] font-semibold text-slate-200 hover:bg-[#262f40]"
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
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#283142] bg-[#151922] p-4 text-xs text-slate-300">
                    <div>
                      <p className="font-bold text-slate-100">
                        Modalità Offline (Sessione Locale)
                      </p>
                      <p className="mt-0.5 text-slate-400">
                        Crea o entra in una Stanza Live per ispezionare e
                        modificare in tempo reale Squadre, Box PC, Schede e
                        Zaini dei tuoi Giocatori.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRoomDialogOpen(true)}
                      className="rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-2 text-xs font-bold text-amber-100 hover:bg-amber-500/25"
                    >
                      Crea Stanza Live
                    </button>
                  </div>
                )}
              </div>
            )}

            {playersSubTab === 'gift' && (
              <section
                aria-label="Regala Pokémon a un Giocatore"
                className="space-y-4 rounded-2xl border border-emerald-500/35 bg-[#151922] p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-base font-bold text-slate-100">
                      <Gift
                        className="h-4 w-4 text-emerald-400"
                        aria-hidden="true"
                      />
                      <span>Regala Pokémon (Starter, Premio o Evento)</span>
                    </h2>
                    <p className="text-xs text-slate-400">
                      Genera un Pokémon pulito dal Pokédex e invialo direttamente
                      al giocatore scelto (registra automaticamente la cattura
                      nel suo Pokédex).
                    </p>
                  </div>
                  <span
                    className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${
                      giftWillGoToPc
                        ? 'border-sky-400/50 bg-sky-500/15 text-sky-200'
                        : 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                    }`}
                  >
                    {giftWillGoToPc
                      ? `📦 Destinazione: Nel Box PC (Squadra piena ${giftTargetTeamLength}/6)`
                      : `✅ Destinazione: In Squadra (${giftTargetTeamLength}/6)`}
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

                  <div className="space-y-3 rounded-xl border border-[#283142] bg-[#10141c] p-4 lg:col-span-5">
                    <div>
                      <label
                        htmlFor="gift-target-player"
                        className="mb-1 block text-xs font-bold text-slate-200"
                      >
                        Destinatario
                      </label>
                      {isLive ? (
                        <select
                          id="gift-target-player"
                          value={resolvedGiftTargetPlayer?.playerId ?? ''}
                          onChange={(e) => setGiftTargetPlayerId(e.target.value)}
                          className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-3 py-2 text-xs text-slate-100"
                        >
                          {liveGiftCandidates.map((p) => (
                            <option key={p.playerId} value={p.playerId}>
                              {p.trainerName} ({p.role === 'master' ? 'Master' : 'Giocatore'} • Squadra {p.team.length}/6)
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div className="rounded-lg border border-[#303a4f] bg-[#151922] px-3 py-2 text-xs font-semibold text-slate-200">
                          Sessione Locale ({localTrainer.name} • Squadra 
                          {team.length}/6)
                        </div>
                      )}
                    </div>

                    <div>
                      <label
                        htmlFor="gift-rank"
                        className="mb-1 block text-xs font-bold text-slate-200"
                      >
                        Rango Iniziale
                      </label>
                      <select
                        id="gift-rank"
                        value={giftRank}
                        onChange={(e) => setGiftRank(e.target.value as RankId)}
                        className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-3 py-2 text-xs text-slate-100"
                      >
                        {RANK_ORDER.map((r) => (
                          <option key={r} value={r}>
                            {RANK_CONFIGS[r].nameIt}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label
                        htmlFor="gift-nickname"
                        className="mb-1 block text-xs font-bold text-slate-200"
                      >
                        Soprannome (opzionale)
                      </label>
                      <input
                        id="gift-nickname"
                        type="text"
                        value={giftNickname}
                        onChange={(e) => setGiftNickname(e.target.value)}
                        placeholder={`Lascia vuoto per "${data.speciesMap[giftSpeciesId]?.name ?? 'nome specie'}"`}
                        className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-3 py-2 text-xs text-slate-100"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="gift-source-label"
                        className="mb-1 block text-xs font-bold text-slate-200"
                      >
                        Origine / Motivazione (opzionale)
                      </label>
                      <input
                        id="gift-source-label"
                        type="text"
                        value={giftSourceLabel}
                        onChange={(e) => setGiftSourceLabel(e.target.value)}
                        placeholder="Es. Regalo del Prof. Oak"
                        className="w-full rounded-lg border border-[#303a4f] bg-[#151922] px-3 py-2 text-xs text-slate-100"
                      />
                    </div>

                    {data.speciesMap[giftSpeciesId] && (
                      <div className="flex items-center gap-3 rounded-lg border border-[#242c3c] bg-[#151922] p-2.5">
                        <PokemonSprite
                          species={data.speciesMap[giftSpeciesId]}
                          speciesId={giftSpeciesId}
                          name={data.speciesMap[giftSpeciesId].name}
                          typeChart={data.typeChart}
                          size="sm"
                        />
                        <div className="min-w-0 text-xs">
                          <div className="font-bold text-slate-100">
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
              <div className="space-y-4">
      {/* Blocco 2 (alpha-1.1.S): Ricompense / Spese di Gruppo (Live & Locale) */}
      <section
        aria-label="Ricompense e Spese di Gruppo"
        className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-100">
              <Gift className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span>Ricompense / Spese di Gruppo</span>
            </h2>
            <p className="text-xs text-slate-400">
              Assegna o scala Pokédollari (₽), +PA alla squadra attiva e quantità
              N di oggetti in un clic{isLive ? ' ai giocatori selezionati' : ' in sessione locale'}.
            </p>
          </div>
          {!isLive && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-mono-num inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-200">
                <Coins className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {localTrainer.name}: ₽
                  {localTrainer.money.toLocaleString('it-IT')} • {team.length}{' '}
                  Pokémon
                </span>
              </span>
              <span className="font-mono-num inline-flex items-center gap-1.5 rounded-lg border border-[#303a4f] bg-[#10141c] px-2 py-1 text-[11px] font-semibold text-slate-200">
                <span>🏅 {localRankEval.badgeCount}</span>
                <span>•</span>
                <span>🎀 {localRankEval.ribbonCount}</span>
                <span>•</span>
                <span>🥚 {(localTrainer.eggs ?? []).length}</span>
              </span>
              {localRankEval.canPromote && localRankEval.nextRank && (
                <span
                  title={localRankEval.reasonIt}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-400/70 bg-amber-500/20 px-2 py-1 text-[11px] font-bold text-amber-100"
                >
                  ⭐ Promozione pronta →{' '}
                  {RANK_CONFIGS[localRankEval.nextRank]?.nameIt ??
                    localRankEval.nextRank}
                </span>
              )}
            </div>
          )}
        </div>

        {masterToast && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            {masterToast}
          </div>
        )}

        {isLive && roomParticipants.length > 0 && (
          <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-300">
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
                  className="rounded border border-[#303a4f] bg-[#151922] px-2 py-0.5 text-[11px] font-semibold text-slate-200 hover:bg-[#1c222e]"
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
                  className="rounded border border-[#303a4f] bg-[#151922] px-2 py-0.5 text-[11px] font-semibold text-slate-200 hover:bg-[#1c222e]"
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
                        ? 'border-amber-400/60 bg-amber-500/20 text-amber-100'
                        : 'border-[#303a4f] bg-[#151922] text-slate-400 hover:text-slate-200'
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
          <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
            <div className="flex items-center justify-between font-semibold text-slate-200">
              <span>Pokédollari (+Premio / −Spesa)</span>
              <div className="flex gap-1">
                {[1000, 500, -200, -500].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setGroupMoneyDelta(preset)}
                    className="font-mono-num rounded border border-[#303a4f] bg-[#151922] px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-[#1c222e]"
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
                value={groupMoneyDelta}
                onChange={(e) =>
                  setGroupMoneyDelta(Math.trunc(Number(e.target.value) || 0))
                }
                aria-label="Importo Pokédollari premio o spesa"
                className="font-mono-num min-w-0 flex-1 rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
              />
              <button
                type="button"
                disabled={groupMoneyDelta === 0}
                onClick={() =>
                  void handleExecuteGroupReward({ moneyDelta: groupMoneyDelta })
                }
                className={`rounded-lg px-3 py-1.5 text-xs font-bold transition-colors disabled:opacity-40 ${
                  groupMoneyDelta < 0
                    ? 'bg-red-500/20 text-red-200 hover:bg-red-500/30'
                    : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                }`}
              >
                {groupMoneyDelta < 0 ? 'Addebita ₽' : 'Assegna ₽'}
              </button>
            </div>
          </div>

          {/* +PA Squadra Attiva */}
          <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
            <div className="flex items-center justify-between font-semibold text-slate-200">
              <span>Punti Allenamento (+PA Squadra)</span>
              <div className="flex gap-1">
                {[1, 2, 3].map((tp) => (
                  <button
                    key={tp}
                    type="button"
                    onClick={() => setGroupTpDelta(tp)}
                    className="font-mono-num rounded border border-[#303a4f] bg-[#151922] px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-[#1c222e]"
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
                className="font-mono-num w-20 rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100"
              />
              <button
                type="button"
                onClick={() =>
                  void handleExecuteGroupReward({ tpDelta: groupTpDelta })
                }
                className="flex-1 rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/30"
              >
                +{groupTpDelta} PA Squadra
              </button>
              <button
                type="button"
                title="Assegna sia i Pokédollari che i PA impostati in un solo clic"
                onClick={() =>
                  void handleExecuteGroupReward({
                    moneyDelta: groupMoneyDelta,
                    tpDelta: groupTpDelta,
                  })
                }
                className="rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
              >
                ₽ + PA
              </button>
            </div>
          </div>

          {/* Quantità N Oggetto */}
          <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
            <label
              htmlFor="master-reward-item"
              className="block font-semibold text-slate-200"
            >
              Oggetto dallo Zaino / Catalogo (N×)
            </label>
            <div className="flex gap-1.5">
              <select
                id="master-reward-item"
                value={rewardItemId}
                onChange={(e) => setRewardItemId(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1.5 text-xs text-slate-100"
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
                className="font-mono-num w-14 rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1.5 text-xs text-slate-100"
              />
              <button
                type="button"
                onClick={() =>
                  void handleExecuteGroupReward({
                    itemId: rewardItemId,
                    itemQty: rewardItemQty,
                  })
                }
                className="rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
              >
                +{rewardItemQty}×
              </button>
            </div>
          </div>
        </div>

        {/* Blocco 3.0-J (B): Consegna 1-clic Medaglie, Fiocchi & Uova */}
        <div className="space-y-3 rounded-xl border border-amber-500/30 bg-[#10141c] p-3.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-bold text-amber-100">
              <Award className="h-4 w-4 text-amber-400" aria-hidden="true" />
              <span>🏅 Medaglie, Fiocchi &amp; Uova (1-clic)</span>
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {isLive ? (
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
                  <span>Destinatario:</span>
                  <select
                    aria-label="Destinatario Medaglie, Fiocchi e Uova"
                    value={effectiveAwardTargetId}
                    onChange={(e) => setAwardTargetId(e.target.value)}
                    className="rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100"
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
                <span className="text-[11px] text-slate-400">
                  Destinatario: <strong className="text-slate-200">{localTrainer.name}</strong>
                </span>
              )}
              <button
                type="button"
                aria-expanded={eggPanelOpen}
                onClick={() => setEggPanelOpen((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors ${
                  eggPanelOpen
                    ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                    : 'border-[#303a4f] bg-[#151922] text-slate-300 hover:bg-[#1c222e]'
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
                className="min-w-0 flex-1 rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => void handleAwardBadge()}
                className="shrink-0 rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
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
                className="min-w-0 flex-1 rounded-lg border border-[#303a4f] bg-[#151922] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => void handleAwardRibbon()}
                className="shrink-0 rounded-lg bg-pink-500/25 px-3 py-1.5 text-xs font-bold text-pink-100 hover:bg-pink-500/35"
              >
                + Consegna Fiocco
              </button>
            </div>
          </div>

          {/* Uovo Pokémon (opzionale, collassabile) */}
          {eggPanelOpen && (
            <div className="space-y-2.5 rounded-xl border border-emerald-500/30 bg-[#151922] p-3">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto_auto]">
                <input
                  type="text"
                  value={eggLabelInput}
                  onChange={(e) => setEggLabelInput(e.target.value)}
                  placeholder="Etichetta Uovo (es. Uovo Misterioso)"
                  aria-label="Etichetta Uovo Pokémon"
                  className="min-w-0 rounded-lg border border-[#303a4f] bg-[#10141c] px-2.5 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-300">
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
                    className="font-mono-num w-16 rounded-lg border border-[#303a4f] bg-[#10141c] px-2 py-1.5 text-xs text-slate-100"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void handleAwardEgg()}
                  className="rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
                >
                  + Consegna Uovo
                </button>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                  <span>
                    Specie opzionale:{' '}
                    <strong className="text-slate-200">
                      {eggSpeciesId
                        ? (data.speciesMap[eggSpeciesId]?.name ?? eggSpeciesId)
                        : 'Specie segreta (nessuna selezionata)'}
                    </strong>
                  </span>
                  {eggSpeciesId && (
                    <button
                      type="button"
                      onClick={() => setEggSpeciesId('')}
                      className="rounded border border-[#303a4f] bg-[#10141c] px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:bg-[#1c222e]"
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
        <section className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-4">
          <h2 className="font-display flex items-center gap-2 text-sm font-bold text-slate-100">
            <RefreshCw className="h-4 w-4 text-sky-400" aria-hidden="true" />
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
            const pkmnA =
              pA.team.find((x) => x.instanceId === tradePkmnAId) ?? pA.team[0];
            const pkmnB =
              pB.team.find((x) => x.instanceId === tradePkmnBId) ?? pB.team[0];
            const pAMoney = pA.money ?? DEFAULT_ROOM_PLAYER_MONEY;
            const pBMoney = pB.money ?? DEFAULT_ROOM_PLAYER_MONEY;

            return (
              <div className="space-y-3">
                {/* Selettore condiviso Da -> A */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <select
                    aria-label="Da Giocatore"
                    value={pA.playerId}
                    onChange={(e) => setTradeFromId(e.target.value)}
                    className="rounded-lg border border-[#303a4f] bg-[#10141c] px-2.5 py-1.5 text-xs text-slate-100"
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
                    className="rounded-lg border border-[#303a4f] bg-[#10141c] px-2.5 py-1.5 text-xs text-slate-100"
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

                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  {/* Trasferisci Pokédollari */}
                  <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3">
                    <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      <span>Trasferisci ₽</span>
                      <span className="font-mono-num text-amber-300">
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
                        className="font-mono-num min-w-0 flex-1 rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await tradeRoomMoney(
                            pA.playerId,
                            pB.playerId,
                            tradeMoneyAmount,
                          );
                          if (res.ok) {
                            const msg = `💸 Trasferimento: ${pA.trainerName} invia ₽${tradeMoneyAmount.toLocaleString('it-IT')} a ${pB.trainerName}.`;
                            setMasterToast(msg);
                            void appendRoomLog('info', msg);
                          } else {
                            setMasterToast(
                              res.errorIt ?? 'Trasferimento Pokédollari fallito.',
                            );
                          }
                        }}
                        className="rounded-lg bg-amber-500/20 px-3 py-1 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
                      >
                        Invia ₽
                      </button>
                    </div>
                  </div>

                  {/* Trasferisci Oggetti con quantità */}
                  <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Trasferisci Oggetti (qty)
                    </div>
                    <div className="flex gap-1.5">
                      <select
                        aria-label="Oggetto da scambiare"
                        value={tradeItemId}
                        onChange={(e) => setTradeItemId(e.target.value)}
                        className="min-w-0 flex-1 rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100"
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
                        className="font-mono-num w-14 rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await tradeRoomItem(
                            pA.playerId,
                            pB.playerId,
                            tradeItemId,
                            tradeItemQty,
                          );
                          if (res.ok) {
                            const itemName =
                              data.itemsMap[tradeItemId]?.nameIt ?? tradeItemId;
                            const msg = `🎒 Scambio: ${pA.trainerName} passa ${tradeItemQty}× ${itemName} a ${pB.trainerName}.`;
                            setMasterToast(msg);
                            void appendRoomLog('info', msg);
                          } else {
                            setMasterToast(res.errorIt ?? 'Scambio fallito.');
                          }
                        }}
                        className="rounded-lg bg-emerald-500/20 px-2.5 py-1 text-xs font-bold text-emerald-200 hover:bg-emerald-500/30"
                      >
                        ×{tradeItemQty}
                      </button>
                    </div>
                  </div>

                  {/* Scambio Pokémon */}
                  <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Scambia Pokémon (con check Evoluzione da Scambio)
                    </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="Pokémon Giocatore A"
                      value={pkmnA?.instanceId ?? ''}
                      onChange={(e) => setTradePkmnAId(e.target.value)}
                      className="rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100"
                    >
                      {pA.team.map((pk) => (
                        <option key={pk.instanceId} value={pk.instanceId}>
                          {pA.trainerName}: {pk.nickname}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Pokémon Giocatore B"
                      value={pkmnB?.instanceId ?? ''}
                      onChange={(e) => setTradePkmnBId(e.target.value)}
                      className="rounded-lg border border-[#303a4f] bg-[#151922] px-2 py-1 text-xs text-slate-100"
                    >
                      {pB.team.map((pk) => (
                        <option key={pk.instanceId} value={pk.instanceId}>
                          {pB.trainerName}: {pk.nickname}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={!pkmnA || !pkmnB}
                    onClick={async () => {
                      if (!pkmnA || !pkmnB) return;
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
                        setMasterToast(msg);
                        void appendRoomLog('info', msg);
                      } else {
                        setMasterToast(res.errorIt ?? 'Scambio Pokémon fallito.');
                      }
                    }}
                    className="w-full rounded-lg bg-sky-500/20 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/30 disabled:opacity-40"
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
