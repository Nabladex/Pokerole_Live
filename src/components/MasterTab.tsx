import { useState } from 'react';
import {
  BellRing,
  BookmarkPlus,
  CheckCircle2,
  Coins,
  Crown,
  Dices,
  Eye,
  EyeOff,
  Gift,
  Heart,
  Moon,
  Play,
  Radio,
  RefreshCw,
  Sparkles,
  Sun,
  Swords,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  HABITAT_CONFIGS,
  MASTER_CHEAT_SHEET,
  NEUTRAL_MANEUVERS,
  RANK_CONFIGS,
  RANK_ORDER,
  SCENE_ENVIRONMENT_LABELS_IT,
  TIME_OF_DAY_LABELS_IT,
  advanceSceneClock,
  calculateDerivedStats,
  createSecretMasterRoll,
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
  type NeutralManeuverId,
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
  type BattleFormationPayload,
} from '../services/roomHelpers';
import { updateRoomFields } from '../services/roomService';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  ArenaReactionKind,
  AttributeOrTraitKey,
  BattleFormat,
  BattlefieldState,
  GroupRestMode,
  MasterActionRequest,
  MasterActionRequestInput,
  MasterItemOrRestKind,
  MasterRequestSubject,
  MasterRequestTargets,
  MasterSwitchKind,
  NpcTrainer,
  PhysicalAttributeKey,
  PokemonInstance,
  PokemonSkillKey,
  RankId,
  SceneClock,
  SceneEnvironmentId,
  SkillKey,
  TimeOfDayId,
  TurnTrackerState,
  WildArchetype,
} from '../types';
import { DotTrack } from './DotTrack';
import { PokemonSprite } from './PokemonSprite';
import { RankBadge } from './RankBadge';
import { SpeciesPicker } from './SpeciesPicker';
import { TypeBadge } from './TypeBadge';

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
  const localActiveMasterRequest = useGameStore((s) => s.activeMasterRequest);
  const sendMasterRequest = useGameStore((s) => s.sendMasterRequest);
  const clearMasterRequest = useGameStore((s) => s.clearMasterRequest);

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
  const localTrainer = normalizeTrainer(rawTrainer);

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

  // Toolkit Rapido Master (alpha-1.1.S Blocco 4): Cheat-Sheet & 3 micro-generatori
  const [cheatSheetOpen, setCheatSheetOpen] = useState<boolean>(false);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-100">
            Pannello Master — Generatore Incontri
          </h1>
          <p className="text-sm text-slate-400">
            Genera rapidamente Pokémon selvatici con attributi, abilità e mosse
            coerenti al Rango scelto e inviali direttamente nell&apos;Arena.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-expanded={cheatSheetOpen}
            aria-pressed={cheatSheetOpen}
            onClick={() => setCheatSheetOpen((v) => !v)}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold transition-colors ${
              cheatSheetOpen
                ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                : 'border-[#303a4f] bg-[#151922] text-slate-200 hover:bg-[#1c222e]'
            }`}
          >
            <Sparkles className="h-4 w-4 text-sky-300" aria-hidden="true" />
            <span>{cheatSheetOpen ? 'Chiudi Cheat-Sheet' : 'Cheat-Sheet Rapido'}</span>
          </button>
          {!isLive && (
            <button
              type="button"
              onClick={() => setRoomDialogOpen(true)}
              className="min-h-10 rounded-lg border border-amber-400/50 px-3 text-sm font-semibold text-amber-200 hover:bg-amber-400/10"
            >
              Crea Stanza Live
            </button>
          )}
        </div>
      </div>

      {isLive && roomCode && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-100">
          <div className="flex items-center gap-2">
            <Radio
              className="h-4 w-4 text-emerald-400 animate-pulse"
              aria-hidden="true"
            />
            <span>
              <strong>Modalità Master Live ({roomCode}):</strong> i selvatici
              inviati in Arena appaiono istantaneamente a tutti i partecipanti.
            </span>
          </div>
          <span className="inline-flex items-center gap-1 rounded bg-[#10141c]/70 px-2 py-0.5 text-[11px]">
            <Users className="h-3 w-3" aria-hidden="true" />
            <span>{roomParticipants.length} partecipanti</span>
          </span>
        </div>
      )}

      {/* Blocco 4 (alpha-1.1.S): Cheat-Sheet Rapido Corebook 3.0 (1 clic) */}
      {cheatSheetOpen && (
        <section
          aria-label="Cheat-Sheet Rapido Regole Corebook 3.0"
          className="space-y-3 rounded-2xl border border-sky-500/35 bg-[#151922] p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-base font-bold text-sky-100">
              <Sparkles className="h-4 w-4 text-sky-300" aria-hidden="true" />
              <span>Cheat-Sheet Rapido — Tabelle Essenziali (Corebook 3.0)</span>
            </h2>
            <button
              type="button"
              onClick={() => setCheatSheetOpen(false)}
              className="rounded-lg border border-[#303a4f] bg-[#10141c] px-2.5 py-1 text-xs font-semibold text-slate-300 hover:bg-[#1c222e]"
            >
              Chiudi
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {/* 1. Difficoltà Prove */}
            <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
              <h3 className="font-bold text-amber-300">
                1. Difficoltà Prove Fuori Lotta
              </h3>
              <ul className="space-y-1.5">
                {MASTER_CHEAT_SHEET.difficulties.map((row) => (
                  <li
                    key={row.labelIt}
                    className="border-b border-[#1c222e] pb-1 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-100">
                        {row.labelIt}
                      </span>
                      <span className="font-mono-num rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-bold text-amber-200">
                        {row.valueIt}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">{row.noteIt}</p>
                  </li>
                ))}
              </ul>
            </div>

            {/* 2. Penalità Dolore */}
            <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
              <h3 className="font-bold text-red-300">
                2. Penalità da Dolore &amp; PV
              </h3>
              <ul className="space-y-1.5">
                {MASTER_CHEAT_SHEET.painPenalties.map((row) => (
                  <li
                    key={row.labelIt}
                    className="border-b border-[#1c222e] pb-1 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-100">
                        {row.labelIt}
                      </span>
                      <span className="font-mono-num rounded bg-red-500/15 px-1.5 py-0.5 text-[11px] font-bold text-red-200">
                        {row.valueIt}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">{row.noteIt}</p>
                  </li>
                ))}
              </ul>
            </div>

            {/* 3. Stati Alterati */}
            <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
              <h3 className="font-bold text-violet-300">
                3. Stati Alterati Principali
              </h3>
              <ul className="space-y-1.5">
                {MASTER_CHEAT_SHEET.statusEffects.map((row) => (
                  <li
                    key={row.labelIt}
                    className="border-b border-[#1c222e] pb-1 last:border-b-0 last:pb-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-100">
                        {row.labelIt}
                      </span>
                      <span className="font-mono-num rounded bg-violet-500/15 px-1.5 py-0.5 text-[11px] font-bold text-violet-200">
                        {row.valueIt}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">{row.noteIt}</p>
                  </li>
                ))}
              </ul>
            </div>

            {/* 4. Manovre Neutrali */}
            <div className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3 text-xs">
              <h3 className="font-bold text-emerald-300">
                4. Manovre Neutrali in Lotta
              </h3>
              <ul className="space-y-1.5">
                {(Object.keys(NEUTRAL_MANEUVERS) as NeutralManeuverId[]).map(
                  (mid) => {
                    const m = NEUTRAL_MANEUVERS[mid];
                    return (
                      <li
                        key={mid}
                        className="border-b border-[#1c222e] pb-1 last:border-b-0 last:pb-0"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-100">
                            {m.nameIt}
                          </span>
                          <span className="font-mono-num rounded bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-bold text-emerald-200">
                            Diff. {m.requiredSuccesses}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400">
                          {m.effectIt}
                        </p>
                      </li>
                    );
                  },
                )}
              </ul>
            </div>
          </div>
        </section>
      )}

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
      </section>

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
            <span className="font-mono-num inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-xs font-semibold text-amber-200">
              <Coins className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {localTrainer.name}: ₽{localTrainer.money.toLocaleString('it-IT')} •{' '}
                {team.length} Pokémon
              </span>
            </span>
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
      </section>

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
            {roomParticipants.map((p) => (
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
            ))}
          </div>
        </section>
      )}

      {/* Blocco 4 (alpha-1.0.S): 8 Habitat, Orde (2-5), Roster PNG / Capipalestra, Tiri Segreti & Scambi Live */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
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

      {/* Roster Allenatori PNG / Capipalestra */}
      <section className="space-y-3 rounded-2xl border border-[#283142] bg-[#151922] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display flex items-center gap-2 text-sm font-bold text-slate-100">
            <Crown className="h-4 w-4 text-amber-400" aria-hidden="true" />
            Roster Allenatori PNG / Capipalestra ({activeNpcRoster.length})
          </h2>
          <span className="text-[11px] text-slate-400">
            Crea PNG con squadre fino a 6 Pokémon e caricali negli Incontri/Arena
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-4">
          <input
            type="text"
            value={npcName}
            onChange={(e) => setNpcName(e.target.value)}
            placeholder="Nome PNG (es. Brock)"
            className="rounded-lg border border-[#303a4f] bg-[#10141c] px-2.5 py-1.5 text-xs text-slate-100"
          />
          <input
            type="text"
            value={npcTitle}
            onChange={(e) => setNpcTitle(e.target.value)}
            placeholder="Titolo (es. Capopalestra)"
            className="rounded-lg border border-[#303a4f] bg-[#10141c] px-2.5 py-1.5 text-xs text-slate-100"
          />
          <select
            aria-label="Rango PNG"
            value={npcRank}
            onChange={(e) => setNpcRank(e.target.value as RankId)}
            className="rounded-lg border border-[#303a4f] bg-[#10141c] px-2 py-1.5 text-xs text-slate-100"
          >
            {RANK_ORDER.map((r) => (
              <option key={r} value={r}>
                {RANK_CONFIGS[r].nameIt}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => {
              const name = npcName.trim() || 'Allenatore PNG';
              const newNpc: NpcTrainer = {
                id: `npc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                name,
                title: npcTitle.trim() || 'PNG',
                rank: npcRank,
                team: [
                  {
                    ...preview,
                    instanceId: `npc-pkmn-${Date.now()}`,
                    nickname: `${preview.nickname} (${name})`,
                    specialWildTag: 'uncatchable',
                  },
                ],
              };
              if (isLive) void saveRoomNpcTrainer(newNpc);
              else saveNpcTrainer(newNpc);
              setNpcName('');
              setMasterToast(`👑 PNG ${name} creato con ${preview.nickname}!`);
            }}
            className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-500/30"
          >
            + Crea PNG con Anteprima
          </button>
        </div>

        {activeNpcRoster.length > 0 && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {activeNpcRoster.map((npc) => (
              <div
                key={npc.id}
                className="space-y-2 rounded-xl border border-[#283142] bg-[#10141c] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-sm font-bold text-slate-100">
                      {npc.title} {npc.name}
                    </span>{' '}
                    <RankBadge rank={npc.rank} />
                  </div>
                  <div className="flex items-center gap-1.5">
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
                          npc.team.find((p) => p.currentHp > 0) ?? npc.team[0];
                        if (lead) {
                          handleSendWildToArena(lead, npc.id);
                        }
                        setMasterToast(
                          `⚔️ Squadra di ${npc.name} (${npc.team.length}) caricata in Arena!`,
                        );
                      }}
                      className="rounded bg-[#e5484d] px-2 py-0.5 text-[10px] font-bold text-white hover:bg-[#d63d42]"
                    >
                      Carica in Arena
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
                        ⚔️ Schiera Coppia 2v2
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Elimina PNG ${npc.name}`}
                      onClick={() => {
                        if (isLive) void removeRoomNpcTrainer(npc.id);
                        else removeNpcTrainer(npc.id);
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
  );
}
