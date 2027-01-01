import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  appPersistedStorage,
  getAppPersistedStorage,
} from './persistedStorage';
import type {
  applyItemToPokemon,
  UseItemResult,
} from '../engine/items';
import type { checkEnvChallengeItemUseBlock } from '../engine/environment';
import {
  DEFAULT_SCENE_CLOCK,
  normalizeSceneClock,
} from '../engine/sceneClock';
import {
  awardTrainerBadge,
  awardTrainerRibbon,
  markSpeciesCaught,
  markSpeciesSeen,
  normalizePokedexTracker,
  normalizeTrainer,
  syncPokedexFromRoster,
} from '../engine/trainerNormalize';
import { formatLocalizedTime } from '../i18n/locale';
import type {
  AppSavePayload,
  ArenaState,
  CampaignJournalState,
  CombatLogEntry,
  ContestState,
  DefenseRuleMode,
  DetailedStatModifiers,
  ExtendedCheckState,
  ItemData,
  ManualNewDayReport,
  MasterActionRequest,
  MasterActionRequestInput,
  MasterBattleOptions,
  NpcTrainer,
  PendingEntryAbilityPrompt,
  PendingReactionPrompt,
  PhysicalAttributeKey,
  PokedexTracker,
  PokemonEgg,
  PokemonInstance,
  PokemonSpecies,
  RoomMapState,
  SceneClock,
  SocialAttributeKey,
  StatModifiers,
  Trainer,
  TrainerBadge,
  TurnTrackerState,
  WeatherId,
} from '../types';
import {
  createEmptyArenaState,
  createEmptyCampaignJournal,
  normalizeArenaState,
  normalizeBattlefieldState,
  normalizeCampaignJournalState,
  normalizeContestState,
  normalizeExtendedCheckState,
  normalizeManualNewDayReport,
  normalizeMasterBattleOptions,
  normalizeNpcRoster,
  normalizePcBox,
  normalizePendingEntryAbilities,
  normalizePendingReaction,
  normalizePendingReactions,
  normalizePokemonInstance,
  normalizeRoomPlayerTrainerSheet,
  normalizeTurnTracker,
} from '../services/roomHelpers/normalize';
import {
  completeMasterActionRequest,
  createMasterActionRequest,
  formatMasterRequestClosedLog,
  formatMasterRequestCompletionLog,
  formatMasterRequestLog,
} from '../services/roomHelpers/requests';
import {
  DEFAULT_ROOM_PLAYER_MONEY,
  PLAYER_BOUNDS,
  createClearedBattlefield,
  isPlaceholderTrainerName,
  type RoomPlayerTrainerSheet,
} from '../services/roomHelpers/shared';

export type AppTab = 'team' | 'arena' | 'map' | 'contest' | 'master';
export type UiRole = 'player' | 'master';
export type RoomDialogIntent = 'create' | 'join' | null;

/** Copia in memoria della sessione locale mentre si è dentro una Stanza Live. */
export interface LiveSessionBackup {
  team: PokemonInstance[];
  box: PokemonInstance[];
  selectedTeamId: string | null;
  trainer: Trainer;
  arena?: ArenaState;
  defenseMode?: DefenseRuleMode;
  weather?: WeatherId;
  sceneClock?: SceneClock;
  wildRoster?: PokemonInstance[];
  npcRoster?: NpcTrainer[];
  turnTracker?: TurnTrackerState;
  pendingReaction?: PendingReactionPrompt | null;
  pendingReactions?: PendingReactionPrompt[];
  battlefield?: ArenaState['battlefield'];
  activeNpcTrainerId?: string | null;
  pendingEntryAbilities?: PendingEntryAbilityPrompt[];
  extendedCheck?: ExtendedCheckState | null;
  campaignJournal?: CampaignJournalState;
  activeContest?: ContestState | null;
  lastNewDayReport?: ManualNewDayReport | null;
  mapState?: RoomMapState;
}

const VALID_WEATHER_IDS: ReadonlySet<WeatherId> = new Set([
  'none',
  'sunny',
  'rain',
  'sandstorm',
  'hail',
  'snow',
  'harsh-sunlight',
  'heavy-rain',
  'strong-winds',
]);

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stripUndefinedValues<T>(value: T): T {
  if (Array.isArray(value)) {
    let out: unknown[] | null = null;
    for (let i = 0; i < value.length; i += 1) {
      const entry = value[i];
      const cleaned = stripUndefinedValues(entry);
      if (out !== null) {
        out[i] = cleaned;
      } else if (!Object.is(cleaned, entry)) {
        out = value.slice(0, i);
        out[i] = cleaned;
      }
    }
    return (out ?? value) as T;
  }
  if (isPlainRecord(value)) {
    const keys = Object.keys(value);
    let out: Record<string, unknown> | null = null;
    for (let i = 0; i < keys.length; i += 1) {
      const key = keys[i]!;
      const entry = value[key];
      if (entry === undefined) {
        if (out === null) {
          out = {};
          for (let j = 0; j < i; j += 1) {
            const prevKey = keys[j]!;
            out[prevKey] = value[prevKey];
          }
        }
        continue;
      }
      const cleaned = stripUndefinedValues(entry);
      if (out !== null) {
        out[key] = cleaned;
      } else if (!Object.is(cleaned, entry)) {
        out = {};
        for (let j = 0; j < i; j += 1) {
          const prevKey = keys[j]!;
          out[prevKey] = value[prevKey];
        }
        out[key] = cleaned;
      }
    }
    return (out ?? value) as T;
  }
  return value;
}

function applyPokemonPatch(
  prev: PokemonInstance,
  patch: Partial<PokemonInstance>,
): PokemonInstance {
  const patchRecord = patch as Record<string, unknown>;
  const prevRecord = prev as unknown as Record<string, unknown>;
  const keys = Object.keys(patchRecord);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i]!;
    if (!Object.is(prevRecord[key], patchRecord[key])) {
      return { ...prev, ...patch };
    }
  }
  return prev;
}

function updatePokemonList(
  list: PokemonInstance[],
  instanceId: string,
  transform: (prev: PokemonInstance) => PokemonInstance,
): PokemonInstance[] {
  let nextList: PokemonInstance[] | null = null;
  for (let i = 0; i < list.length; i += 1) {
    const current = list[i]!;
    if (current.instanceId !== instanceId) continue;
    const updated = transform(current);
    if (!Object.is(updated, current)) {
      if (nextList === null) {
        nextList = list.slice();
      }
      nextList[i] = updated;
    }
  }
  return nextList ?? list;
}

function updateNpcRosterPokemon(
  npcRoster: NpcTrainer[],
  instanceId: string,
  transform: (prev: PokemonInstance) => PokemonInstance,
): NpcTrainer[] {
  let nextRoster: NpcTrainer[] | null = null;
  for (let i = 0; i < npcRoster.length; i += 1) {
    const npc = npcRoster[i]!;
    const nextTeam = updatePokemonList(npc.team, instanceId, transform);
    if (nextTeam !== npc.team) {
      if (nextRoster === null) {
        nextRoster = npcRoster.slice();
      }
      nextRoster[i] = {
        ...npc,
        team: nextTeam,
      };
    }
  }
  return nextRoster ?? npcRoster;
}

function applyPokemonMutationToState(
  state: GameStoreState,
  instanceId: string,
  transform: (prev: PokemonInstance) => PokemonInstance,
): GameStoreState | Partial<GameStoreState> {
  const nextTeam = updatePokemonList(state.team, instanceId, transform);
  const nextBox = updatePokemonList(state.box, instanceId, transform);
  const nextWildRoster = updatePokemonList(state.wildRoster, instanceId, transform);
  const nextNpcRoster = updateNpcRosterPokemon(state.npcRoster, instanceId, transform);

  const teamChanged = nextTeam !== state.team;
  const boxChanged = nextBox !== state.box;
  const wildChanged = nextWildRoster !== state.wildRoster;
  const npcChanged = nextNpcRoster !== state.npcRoster;

  if (!teamChanged && !boxChanged && !wildChanged && !npcChanged) {
    return state;
  }

  const patch: Partial<GameStoreState> = {};
  if (teamChanged) patch.team = nextTeam;
  if (boxChanged) {
    patch.box = nextBox;
    patch.trainer = { ...state.trainer, pcBox: nextBox };
  }
  if (wildChanged) patch.wildRoster = nextWildRoster;
  if (npcChanged) patch.npcRoster = nextNpcRoster;
  return patch;
}

function normalizeWeatherValue(raw: unknown): WeatherId {
  return typeof raw === 'string' && VALID_WEATHER_IDS.has(raw as WeatherId)
    ? (raw as WeatherId)
    : 'none';
}

function isValidPokemonRecord(raw: unknown): raw is PokemonInstance {
  if (!isPlainRecord(raw)) return false;
  return (
    typeof raw.instanceId === 'string' &&
    raw.instanceId.trim().length > 0 &&
    typeof raw.speciesId === 'string' &&
    raw.speciesId.trim().length > 0 &&
    isPlainRecord(raw.attributes) &&
    Array.isArray(raw.knownMoveIds)
  );
}

function sanitizePokemonArray(raw: unknown): PokemonInstance[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(isValidPokemonRecord)
    .map((mon) => normalizePokemonInstance(mon));
}

function sanitizeNpcRosterArray(raw: unknown): NpcTrainer[] {
  if (!Array.isArray(raw)) return [];
  const validNpcs: NpcTrainer[] = [];
  for (const item of raw) {
    if (!isPlainRecord(item)) continue;
    if (
      typeof item.id !== 'string' ||
      item.id.trim().length === 0 ||
      typeof item.name !== 'string'
    ) {
      continue;
    }
    validNpcs.push({
      id: item.id,
      name: item.name,
      title: typeof item.title === 'string' ? item.title : '',
      rank:
        typeof item.rank === 'string'
          ? (item.rank as NpcTrainer['rank'])
          : 'rookie',
      team: sanitizePokemonArray(item.team),
      ...(typeof item.avatarUrl === 'string' ? { avatarUrl: item.avatarUrl } : {}),
      ...(typeof item.notes === 'string' ? { notes: item.notes } : {}),
    });
  }
  return normalizeNpcRoster(validNpcs);
}

function restoreArenaFromBackup(
  backup: LiveSessionBackup,
  fallbackArena: ArenaState,
): ArenaState {
  if (backup.arena) {
    return normalizeArenaState(backup.arena);
  }
  const fallbackRound = backup.turnTracker?.round ?? fallbackArena.round;
  return normalizeArenaState({
    ...fallbackArena,
    round: fallbackRound,
    ...(backup.battlefield !== undefined
      ? { battlefield: normalizeBattlefieldState(backup.battlefield) }
      : {}),
    turnTracker: normalizeTurnTracker(backup.turnTracker, fallbackRound),
    pendingReaction: normalizePendingReaction(backup.pendingReaction),
    pendingReactions: normalizePendingReactions(
      backup.pendingReactions,
      backup.pendingReaction,
    ),
    activeNpcTrainerId: backup.activeNpcTrainerId ?? null,
    pendingEntryAbilities: normalizePendingEntryAbilities(
      backup.pendingEntryAbilities,
    ),
  });
}

function createInitialTrainer(): Trainer {
  return normalizeTrainer({
    name: 'Alex',
    ageGroup: 'teen',
    rank: 'rookie',
    nature: 'Audace',
    concept: 'Allenatore Esploratore',
    dexterity: 2,
    strength: 2,
    vitality: 2,
    insight: 2,
    throwSkill: 2,
    socialAttributes: {
      tough: 2,
      cool: 2,
      beauty: 1,
      cute: 2,
      clever: 2,
    },
    skills: {
      throw: 2,
      alert: 2,
      athletic: 2,
      nature: 2,
      empathy: 2,
    },
    money: 2000,
    badges: 0,
  });
}

function createInitialTeam(): PokemonInstance[] {
  return [
    {
      instanceId: 'starter-bulbasaur',
      speciesId: 'bulbasaur',
      nickname: 'Bulbasaur',
      rank: 'rookie',
      abilityId: 'overgrow',
      nature: 'Calma',
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 3,
        special: 3,
        insight: 2,
      },
      socialAttributes: {
        tough: 1,
        cool: 2,
        beauty: 1,
        cute: 1,
        clever: 2,
      },
      skills: {
        brawl: 2,
        channel: 2,
        nature: 2,
        athletic: 2,
        evasion: 2,
      },
      currentHp: 6,
      currentWill: 5,
      trainingPoints: 5,
      happiness: 2,
      loyalty: 2,
      knownMoveIds: ['tackle', 'growl', 'vine-whip', 'leech-seed'],
      statuses: [],
    },
    {
      instanceId: 'starter-pikachu',
      speciesId: 'pikachu',
      nickname: 'Sparky',
      rank: 'rookie',
      abilityId: 'static',
      nature: 'Allegra',
      attributes: {
        strength: 2,
        dexterity: 3,
        vitality: 1,
        special: 3,
        insight: 2,
      },
      socialAttributes: {
        tough: 1,
        cool: 2,
        beauty: 1,
        cute: 2,
        clever: 1,
      },
      skills: {
        channel: 2,
        brawl: 2,
        evasion: 2,
        alert: 2,
        athletic: 2,
      },
      currentHp: 5,
      currentWill: 5,
      trainingPoints: 3,
      happiness: 3,
      loyalty: 3,
      knownMoveIds: ['thunder-shock', 'quick-attack', 'thunder-wave', 'growl'],
      statuses: [],
    },
  ];
}

function createInitialWildRoster(): PokemonInstance[] {
  return [
    {
      instanceId: 'wild-pidgey-initial',
      speciesId: 'pidgey',
      nickname: 'Pidgey',
      rank: 'starter',
      abilityId: 'keen-eye',
      nature: 'Vivace',
      isWild: true,
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 1,
        special: 1,
        insight: 1,
      },
      socialAttributes: {
        tough: 1,
        cool: 1,
        beauty: 1,
        cute: 1,
        clever: 1,
      },
      skills: {
        athletic: 1,
        evasion: 1,
        stealth: 1,
        alert: 1,
        brawl: 1,
      },
      currentHp: 4,
      currentWill: 4,
      trainingPoints: 0,
      happiness: 2,
      loyalty: 2,
      knownMoveIds: ['tackle', 'sand-attack'],
      statuses: [],
    },
  ];
}

function createInitialArena(): ArenaState {
  return createEmptyArenaState();
}

interface GameStoreState {
  activeTab: AppTab;
  uiRole: UiRole | null;
  roomDialogOpen: boolean;
  /** Intento effimero di apertura LiveRoomDialog (non persistito). */
  roomDialogIntent: RoomDialogIntent;
  /** Codice stanza da link invito ?room= (effimero, non persistito). */
  pendingInviteRoomCode: string | null;
  trainerDialogOpen: boolean;
  /** Flag effimero per aprire AddPokemonModal al primo ingresso con squadra vuota (non persistito). */
  pendingOpenAddPokemon: boolean;
  /** Sotto-sezione Master in attesa di essere aperta dal link rapido Guida (non persistita). */
  pendingMasterSection: string | null;
  liveBackup: LiveSessionBackup | null;
  defenseMode: DefenseRuleMode;
  weather: WeatherId;
  sceneClock: SceneClock;
  /** Richiesta attiva del Master (non persistita; sincronizzata dalla stanza). */
  activeMasterRequest: MasterActionRequest | null;
  trainer: Trainer;
  team: PokemonInstance[];
  box: PokemonInstance[];
  selectedTeamId: string | null;
  wildRoster: PokemonInstance[];
  npcRoster: NpcTrainer[];
  arena: ArenaState;

  setActiveTab: (tab: AppTab) => void;
  setUiRole: (role: UiRole) => void;
  setRoomDialogOpen: (open: boolean) => void;
  setRoomDialogIntent: (intent: RoomDialogIntent) => void;
  setPendingInviteRoomCode: (code: string | null) => void;
  setTrainerDialogOpen: (open: boolean) => void;
  setPendingOpenAddPokemon: (pending: boolean) => void;
  setPendingMasterSection: (section: string | null) => void;
  enterLiveSession: (params: {
    team: PokemonInstance[];
    pcBox?: PokemonInstance[];
    trainerName: string;
    trainerRank: Trainer['rank'];
    money?: number;
    inventory?: Record<string, number>;
    openPotionUnits?: Record<string, number>;
    megaCharges?: number;
    pokedex?: PokedexTracker;
    eggs?: PokemonEgg[];
    ribbons?: string[];
    badges?: number;
    badgeList?: TrainerBadge[];
    trainerSheet?: RoomPlayerTrainerSheet;
  }) => void;
  exitLiveSession: () => void;
  loadDemoSession: (trainerName?: string) => void;
  resetLocalSession: (options?: {
    preserveTrainerName?: boolean;
  }) => { ok: true } | { ok: false; error: string };
  setDefenseMode: (mode: DefenseRuleMode) => void;
  setWeather: (weather: WeatherId) => void;
  updateSceneClock: (patch: Partial<SceneClock>) => void;
  updateTrainer: (patch: Partial<Trainer>) => void;

  setSelectedTeamId: (id: string | null) => void;
  addPokemonToTeam: (pokemon: PokemonInstance) => { ok: boolean; reason?: string };
  removePokemonFromTeam: (instanceId: string) => void;
  addPokemonToBox: (pokemon: PokemonInstance) => void;
  updatePokemon: (
    instanceId: string,
    updater:
      | Partial<PokemonInstance>
      | ((prev: PokemonInstance) => PokemonInstance),
  ) => void;
  replacePokemon: (
    instanceId: string,
    nextPokemon: PokemonInstance,
  ) => void;
  saveNpcTrainer: (npc: NpcTrainer) => void;
  removeNpcTrainer: (npcId: string) => void;

  addWildPokemon: (pokemon: PokemonInstance) => void;
  removeWildPokemon: (instanceId: string) => void;

  switchArenaActiveSlots: (params: {
    attackerId: string | null;
    defenderId?: string | null;
    attackerModifiers?: StatModifiers;
    attackerModifierChannels?: DetailedStatModifiers;
    defenderModifiers?: StatModifiers;
    defenderModifierChannels?: DetailedStatModifiers;
    modifiersByRefId?: Record<string, StatModifiers>;
    modifierChannelsByRefId?: Record<string, DetailedStatModifiers>;
    turnTracker?: TurnTrackerState;
  }) => void;
  swapArenaCombatants: () => void;
  sendPokemonToArenaAsAttacker: (instanceId: string) => void;
  sendWildToArenaAsDefender: (pokemon: PokemonInstance) => void;
  setArenaActionNumber: (side: 'attacker' | 'defender', actionNum: number) => void;
  setArenaModifier: (
    side: 'attacker' | 'defender',
    key: keyof StatModifiers,
    value: number,
  ) => void;
  resetArenaModifiers: (side: 'attacker' | 'defender') => void;
  updateArenaBattlefield: (patch: Partial<import('../types').BattlefieldState>) => void;
  patchMasterBattleOptions: (patch: Partial<MasterBattleOptions>) => void;
  advanceArenaRound: () => void;
  startArenaBattle: (format?: import('../types').BattleFormat) => void;
  resetArenaEncounter: () => void;
  setArenaTurnTracker: (tracker: TurnTrackerState) => void;
  patchArenaTurnTracker: (patch: Partial<TurnTrackerState>) => void;
  toggleArenaFreeplayPause: (paused?: boolean) => void;
  setArenaPendingReaction: (prompt: PendingReactionPrompt | null) => void;
  applyTurnSelectionToArena: (params: {
    tracker: TurnTrackerState;
    round?: number;
    attackerId?: string | null;
    defenderId?: string | null;
    attackerActionNumber?: number;
    defenderActionNumber?: number;
    clearPendingReaction?: boolean;
  }) => void;
  appendCombatLog: (
    kind: CombatLogEntry['kind'],
    text: string,
  ) => void;
  clearCombatLog: () => void;
  setActiveMasterRequest: (request: MasterActionRequest | null) => void;
  sendMasterRequest: (input: MasterActionRequestInput) => MasterActionRequest;
  completeMasterRequest: (
    playerId: string,
    playerName: string,
    outcome?: string,
  ) => void;
  clearMasterRequest: () => void;

  exportStateJson: () => string;
  importStateJson: (
    raw: string,
  ) => { ok: true; count: number } | { ok: false; error: string };
  resetToDefaults: () => void;
  // v3.0.0 Blocco 3.0-C: Stato e azioni locali
  extendedCheck: ExtendedCheckState | null;
  campaignJournal: CampaignJournalState;
  activeContest: ContestState | null;
  lastNewDayReport: ManualNewDayReport | null;
  mapState: RoomMapState;
  markLocalPokedexSeen: (speciesIds: string | readonly string[]) => void;
  markLocalPokedexCaught: (speciesIds: string | readonly string[]) => void;
  syncLocalPokedexFromRoster: () => void;
  awardLocalBadge: (badgeName: string) => { added: boolean; totalBadges: number };
  awardLocalRibbon: (ribbonName: string) => { added: boolean; totalRibbons: number };
  clearLocalExtendedCheck: () => void;
  removeLocalEgg: (eggId: string) => void;
  saveLocalCampaignJournal: (journal: CampaignJournalState) => CampaignJournalState;
  setLocalActiveContest: (contest: ContestState | null) => ContestState | null;
}

const GAME_STORE_STORAGE_KEY = 'pokerole-3-companion-v1';

function createUninitializedMapState(): RoomMapState {
  return {
    activeMapId: '',
    maps: [],
    round: 1,
    activeTurnTokenId: null,
    ping: null,
    updatedAt: 0,
  };
}

let registeredRoomMapStateNormalizer: ((raw: unknown) => RoomMapState) | null =
  null;

export function registerRoomMapStateNormalizer(
  normalizer: (raw: unknown) => RoomMapState,
): void {
  registeredRoomMapStateNormalizer = normalizer;
}

function sanitizeImportedMapStateFallback(raw: unknown): RoomMapState {
  if (!isPlainRecord(raw)) {
    return createUninitializedMapState();
  }
  const rawRound = raw.round;
  const round =
    typeof rawRound === 'number' && Number.isFinite(rawRound)
      ? Math.max(1, Math.trunc(rawRound))
      : 1;
  const rawUpdatedAt = raw.updatedAt;
  const updatedAt =
    typeof rawUpdatedAt === 'number' && Number.isFinite(rawUpdatedAt)
      ? Math.max(0, Math.trunc(rawUpdatedAt))
      : 0;
  return {
    activeMapId: typeof raw.activeMapId === 'string' ? raw.activeMapId : '',
    maps: Array.isArray(raw.maps) ? (raw.maps as RoomMapState['maps']) : [],
    round,
    activeTurnTokenId:
      typeof raw.activeTurnTokenId === 'string' ? raw.activeTurnTokenId : null,
    ping: isPlainRecord(raw.ping) ? (raw.ping as unknown as RoomMapState['ping']) : null,
    updatedAt,
  };
}

function areStringArraysEqual(
  a: readonly string[],
  b: readonly string[],
): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function areMasterRequestsEqual(
  a: MasterActionRequest | null,
  b: MasterActionRequest | null,
): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (
    a.kind !== b.kind ||
    a.id !== b.id ||
    a.createdAt !== b.createdAt ||
    a.subject !== b.subject ||
    a.reason !== b.reason
  ) {
    return false;
  }

  if (a.targetPlayerIds !== b.targetPlayerIds) {
    if (
      !Array.isArray(a.targetPlayerIds) ||
      !Array.isArray(b.targetPlayerIds) ||
      !areStringArraysEqual(a.targetPlayerIds, b.targetPlayerIds)
    ) {
      return false;
    }
  }

  if (!areStringArraysEqual(a.completedBy, b.completedBy)) {
    return false;
  }

  switch (a.kind) {
    case 'skill_check': {
      const other = b as Extract<MasterActionRequest, { kind: 'skill_check' }>;
      return (
        a.attribute === other.attribute &&
        a.skill === other.skill &&
        a.presetId === other.presetId &&
        a.modifier === other.modifier &&
        a.opposed === other.opposed &&
        a.opposedLabel === other.opposedLabel
      );
    }
    case 'arena_reaction': {
      const other = b as Extract<
        MasterActionRequest,
        { kind: 'arena_reaction' }
      >;
      return a.reaction === other.reaction;
    }
    case 'item_or_rest': {
      const other = b as Extract<MasterActionRequest, { kind: 'item_or_rest' }>;
      return a.action === other.action && a.itemId === other.itemId;
    }
    case 'switch_pokemon': {
      const other = b as Extract<
        MasterActionRequest,
        { kind: 'switch_pokemon' }
      >;
      return a.action === other.action;
    }
  }
}

interface MemoizedLiveBackupPersistedFields {
  sceneClock?: SceneClock;
  campaignJournal: CampaignJournalState;
  mapState?: RoomMapState;
  arenaFromBackup?: ArenaState;
  legacyFallbackArenaInput?: ArenaState;
  legacyArenaResult?: ArenaState;
}

const liveBackupPersistedCache = new WeakMap<
  LiveSessionBackup,
  MemoizedLiveBackupPersistedFields
>();

function getMemoizedLiveBackupFields(
  backup: LiveSessionBackup,
  fallbackArena: ArenaState,
): {
  sceneClock?: SceneClock;
  campaignJournal: CampaignJournalState;
  mapState?: RoomMapState;
  arena: ArenaState;
} {
  let cached = liveBackupPersistedCache.get(backup);
  if (!cached) {
    cached = {
      sceneClock: backup.sceneClock
        ? normalizeSceneClock(backup.sceneClock)
        : undefined,
      campaignJournal: normalizeCampaignJournalState(backup.campaignJournal),
      mapState: backup.mapState,
      arenaFromBackup: backup.arena
        ? restoreArenaFromBackup(backup, fallbackArena)
        : undefined,
    };
    liveBackupPersistedCache.set(backup, cached);
  }

  if (cached.arenaFromBackup !== undefined) {
    return {
      sceneClock: cached.sceneClock,
      campaignJournal: cached.campaignJournal,
      mapState: cached.mapState,
      arena: cached.arenaFromBackup,
    };
  }

  if (
    cached.legacyFallbackArenaInput !== fallbackArena ||
    cached.legacyArenaResult === undefined
  ) {
    cached.legacyFallbackArenaInput = fallbackArena;
    cached.legacyArenaResult = restoreArenaFromBackup(backup, fallbackArena);
  }

  return {
    sceneClock: cached.sceneClock,
    campaignJournal: cached.campaignJournal,
    mapState: cached.mapState,
    arena: cached.legacyArenaResult,
  };
}

export function selectPersistedState(state: GameStoreState) {
  const backup = state.liveBackup;
  if (backup) {
    const memoized = getMemoizedLiveBackupFields(backup, state.arena);
    return {
      activeTab: state.activeTab,
      uiRole: state.uiRole,
      defenseMode: backup.defenseMode ?? state.defenseMode,
      weather: backup.weather ?? state.weather,
      sceneClock: memoized.sceneClock ?? state.sceneClock,
      trainer: backup.trainer,
      team: backup.team,
      box: backup.box ?? state.box,
      selectedTeamId: backup.selectedTeamId,
      wildRoster: backup.wildRoster ?? state.wildRoster,
      npcRoster: backup.npcRoster ?? state.npcRoster,
      extendedCheck: backup.extendedCheck ?? null,
      campaignJournal: memoized.campaignJournal,
      activeContest: backup.activeContest ?? null,
      lastNewDayReport: backup.lastNewDayReport ?? null,
      mapState: memoized.mapState ?? state.mapState,
      arena: memoized.arena,
    };
  }

  return {
    activeTab: state.activeTab,
    uiRole: state.uiRole,
    defenseMode: state.defenseMode,
    weather: state.weather,
    sceneClock: state.sceneClock,
    trainer: state.trainer,
    team: state.team,
    box: state.box,
    selectedTeamId: state.selectedTeamId,
    wildRoster: state.wildRoster,
    npcRoster: state.npcRoster,
    extendedCheck: state.extendedCheck,
    campaignJournal: state.campaignJournal,
    activeContest: state.activeContest,
    lastNewDayReport: state.lastNewDayReport,
    mapState: state.mapState,
    arena: state.arena,
  };
}

type PersistedGameState = ReturnType<typeof selectPersistedState>;

export const useGameStore = create<GameStoreState>()(
  persist(
    (set, get) => ({
      activeTab: 'team',
      uiRole: null,
      roomDialogOpen: false,
      roomDialogIntent: null,
      pendingInviteRoomCode: null,
      trainerDialogOpen: false,
      pendingOpenAddPokemon: false,
      pendingMasterSection: null,
      liveBackup: null,
      defenseMode: 'videogame',
      weather: 'none',
      sceneClock: { ...DEFAULT_SCENE_CLOCK },
      activeMasterRequest: null,
      trainer: createInitialTrainer(),
      team: [],
      box: [],
      selectedTeamId: null,
      wildRoster: [],
      npcRoster: [],
      arena: createInitialArena(),
      extendedCheck: null,
      campaignJournal: createEmptyCampaignJournal(0),
      activeContest: null,
      lastNewDayReport: null,
      mapState: createUninitializedMapState(),

      saveNpcTrainer: (npc) =>
        set((state) => {
          const exists = state.npcRoster.some((n) => n.id === npc.id);
          return {
            npcRoster: exists
              ? state.npcRoster.map((n) => (n.id === npc.id ? npc : n))
              : [npc, ...state.npcRoster],
          };
        }),

      removeNpcTrainer: (npcId) =>
        set((state) => ({
          npcRoster: state.npcRoster.filter((n) => n.id !== npcId),
        })),

      setActiveTab: (tab) => set({ activeTab: tab }),
      setUiRole: (role) =>
        set((state) => ({
          uiRole: role,
          activeTab:
            role === 'player' && state.activeTab === 'master'
              ? 'team'
              : state.activeTab,
        })),
      setRoomDialogOpen: (open) =>
        set((state) => ({
          roomDialogOpen: open,
          roomDialogIntent: open ? state.roomDialogIntent : null,
        })),
      setRoomDialogIntent: (intent) => set({ roomDialogIntent: intent }),
      setPendingInviteRoomCode: (code) => set({ pendingInviteRoomCode: code }),
      setTrainerDialogOpen: (open) => set({ trainerDialogOpen: open }),
      setPendingOpenAddPokemon: (pending) =>
        set({ pendingOpenAddPokemon: pending }),
      setPendingMasterSection: (section) =>
        set({ pendingMasterSection: section }),

      // Isolamento Stanza Live: la squadra/profilo locali vengono messi da parte
      // (e restano quelli salvati in localStorage); dentro la stanza si vede
      // solo lo stato presente su Firestore.
      enterLiveSession: ({
        team,
        pcBox,
        trainerName,
        trainerRank,
        money,
        inventory,
        openPotionUnits,
        megaCharges,
        pokedex,
        eggs,
        ribbons,
        badges,
        badgeList,
        trainerSheet,
      }) =>
        set((state) => {
          const normalizedBox = normalizePcBox(pcBox);
          const isFirstEntry = !state.liveBackup;
          const cleanTrainer = createInitialTrainer();
          const normalizedSheet = normalizeRoomPlayerTrainerSheet(trainerSheet);
          const mergedSkills =
            normalizedSheet?.skills !== undefined
              ? {
                  ...normalizedSheet.skills,
                  ...(typeof normalizedSheet.throwSkill === 'number' &&
                  normalizedSheet.skills.throw === undefined
                    ? { throw: normalizedSheet.throwSkill }
                    : {}),
                }
              : typeof normalizedSheet?.throwSkill === 'number'
                ? {
                    ...(cleanTrainer.skills ?? {}),
                    throw: normalizedSheet.throwSkill,
                  }
                : cleanTrainer.skills;
          const nextBadgeList = badgeList !== undefined ? [...badgeList] : [];
          const nextBadges =
            badges !== undefined
              ? Math.max(badges, nextBadgeList.length)
              : nextBadgeList.length;
          const backupArena = normalizeArenaState(state.arena);

          return {
            liveBackup: state.liveBackup ?? {
              team: state.team,
              box: state.box,
              selectedTeamId: state.selectedTeamId,
              trainer: state.trainer,
              arena: backupArena,
              defenseMode: state.defenseMode,
              weather: state.weather,
              sceneClock: normalizeSceneClock(state.sceneClock),
              wildRoster: state.wildRoster,
              npcRoster: state.npcRoster,
              turnTracker: normalizeTurnTracker(
                backupArena.turnTracker,
                backupArena.round,
              ),
              pendingReaction: normalizePendingReaction(
                backupArena.pendingReaction,
              ),
              pendingReactions: normalizePendingReactions(
                backupArena.pendingReactions,
                backupArena.pendingReaction,
              ),
              battlefield: normalizeBattlefieldState(backupArena.battlefield),
              activeNpcTrainerId: backupArena.activeNpcTrainerId ?? null,
              pendingEntryAbilities: normalizePendingEntryAbilities(
                backupArena.pendingEntryAbilities,
              ),
              extendedCheck: state.extendedCheck,
              campaignJournal: state.campaignJournal,
              activeContest: state.activeContest,
              lastNewDayReport: state.lastNewDayReport,
              mapState: state.mapState,
            },
            team,
            box: normalizedBox,
            selectedTeamId: team[0]?.instanceId ?? null,
            activeMasterRequest: null,
            trainer: {
              ...normalizeTrainer({
                ...cleanTrainer,
                ...(normalizedSheet ?? {}),
                skills: mergedSkills,
                name: trainerName,
                rank: trainerRank,
                pcBox: normalizedBox,
                money: money !== undefined ? money : DEFAULT_ROOM_PLAYER_MONEY,
                inventory: inventory !== undefined ? { ...inventory } : {},
                ...(openPotionUnits !== undefined
                  ? { openPotionUnits: { ...openPotionUnits } }
                  : {}),
                megaCharges:
                  megaCharges !== undefined
                    ? megaCharges
                    : cleanTrainer.megaCharges,
                pokedex:
                  pokedex !== undefined
                    ? normalizePokedexTracker(pokedex)
                    : { seenSpeciesIds: [], caughtSpeciesIds: [] },
                eggs: eggs !== undefined ? [...eggs] : [],
                ribbons: ribbons !== undefined ? [...ribbons] : [],
                badges: nextBadges,
                badgeList: nextBadgeList,
              }),
              zMoveUsedToday: Boolean(trainerSheet?.zMoveUsedToday),
            },
            ...(isFirstEntry
              ? {
                  weather: 'none' as WeatherId,
                  sceneClock: { ...DEFAULT_SCENE_CLOCK },
                  wildRoster: [],
                  npcRoster: [],
                  extendedCheck: null,
                  campaignJournal: createEmptyCampaignJournal(0),
                  activeContest: null,
                  lastNewDayReport: null,
                  mapState: createUninitializedMapState(),
                  arena: createEmptyArenaState(),
                }
              : {}),
          };
        }),

      exitLiveSession: () =>
        set((state) =>
          state.liveBackup
            ? {
                team: state.liveBackup.team,
                box: state.liveBackup.box ?? [],
                selectedTeamId: state.liveBackup.selectedTeamId,
                trainer: state.liveBackup.trainer,
                defenseMode: state.liveBackup.defenseMode ?? state.defenseMode,
                weather: state.liveBackup.weather ?? state.weather,
                sceneClock: state.liveBackup.sceneClock
                  ? normalizeSceneClock(state.liveBackup.sceneClock)
                  : state.sceneClock,
                wildRoster: state.liveBackup.wildRoster ?? state.wildRoster,
                npcRoster: state.liveBackup.npcRoster ?? state.npcRoster,
                extendedCheck: state.liveBackup.extendedCheck ?? null,
                campaignJournal: normalizeCampaignJournalState(
                  state.liveBackup.campaignJournal,
                ),
                activeContest: state.liveBackup.activeContest ?? null,
                lastNewDayReport: state.liveBackup.lastNewDayReport ?? null,
                mapState: state.liveBackup.mapState ?? state.mapState,
                arena: restoreArenaFromBackup(state.liveBackup, state.arena),
                activeMasterRequest: null,
                liveBackup: null,
              }
            : { activeMasterRequest: null },
        ),

      loadDemoSession: (trainerName) =>
        set((state) => {
          const demoTeam = createInitialTeam();
          const trimmedName =
            typeof trainerName === 'string' ? trainerName.trim() : '';
          const nextName =
            trimmedName.length > 0 && !isPlaceholderTrainerName(trimmedName)
              ? trimmedName
              : state.trainer.name;
          return {
            trainer: {
              ...state.trainer,
              name: nextName,
            },
            team: demoTeam,
            selectedTeamId: demoTeam[0]?.instanceId ?? null,
            wildRoster: createInitialWildRoster(),
            uiRole: 'player',
            activeTab: 'team',
            pendingOpenAddPokemon: false,
            roomDialogOpen: false,
            roomDialogIntent: null,
            pendingInviteRoomCode: null,
          };
        }),

      resetLocalSession: (options) => {
        const currentState = get();
        if (currentState.liveBackup !== null) {
          return {
            ok: false,
            error:
              'Esci prima dalla Stanza Live per azzerare la sessione locale.',
          };
        }
        const currentTrainerName = currentState.trainer.name.trim();
        const nextTrainer =
          options?.preserveTrainerName &&
          !isPlaceholderTrainerName(currentTrainerName)
            ? { ...createInitialTrainer(), name: currentTrainerName }
            : createInitialTrainer();
        appPersistedStorage.clearPending(GAME_STORE_STORAGE_KEY);
        set({
          activeTab: 'team',
          uiRole: null,
          roomDialogOpen: false,
          roomDialogIntent: null,
          trainerDialogOpen: false,
          pendingOpenAddPokemon: false,
          pendingMasterSection: null,
          liveBackup: null,
          defenseMode: 'videogame',
          weather: 'none',
          sceneClock: { ...DEFAULT_SCENE_CLOCK },
          activeMasterRequest: null,
          trainer: nextTrainer,
          team: [],
          box: [],
          selectedTeamId: null,
          wildRoster: [],
          npcRoster: [],
          arena: createEmptyArenaState(),
          extendedCheck: null,
          campaignJournal: createEmptyCampaignJournal(0),
          activeContest: null,
          lastNewDayReport: null,
          mapState: createUninitializedMapState(),
        });
        appPersistedStorage.flush(GAME_STORE_STORAGE_KEY);
        return { ok: true };
      },
      setDefenseMode: (mode) => set({ defenseMode: mode }),
      setWeather: (weather) => set({ weather }),
      updateSceneClock: (patch) =>
        set((state) => ({
          sceneClock: normalizeSceneClock({
            ...normalizeSceneClock(state.sceneClock),
            ...patch,
          }),
        })),
      updateTrainer: (patch) =>
        set((state) => {
          const prev = normalizeTrainer(state.trainer);
          const mergedSkills = {
            ...(prev.skills ?? {}),
            ...(patch.skills ?? {}),
          };
          if (typeof patch.throwSkill === 'number' && patch.skills?.throw === undefined) {
            mergedSkills.throw = patch.throwSkill;
          }
          const nextThrow =
            typeof mergedSkills.throw === 'number'
              ? mergedSkills.throw
              : (patch.throwSkill ?? prev.throwSkill);
          const nextPcBox = normalizePcBox(
            patch.pcBox ?? prev.pcBox ?? state.box,
          );
          return {
            box: patch.pcBox ? nextPcBox : state.box,
            trainer: {
              ...normalizeTrainer({
                ...prev,
                ...patch,
                skills: mergedSkills,
                throwSkill: nextThrow,
              }),
              pcBox: nextPcBox,
            },
          };
        }),

      setSelectedTeamId: (id) => set({ selectedTeamId: id }),

      addPokemonToTeam: (pokemon) => {
        const state = get();
        const current = state.team;
        if (current.length >= 6) {
          return {
            ok: false,
            reason: 'Squadra al completo (massimo 6 Pokémon in squadra secondo il manuale).',
          };
        }
        set({
          team: [...current, pokemon],
          selectedTeamId: pokemon.instanceId,
          trainer: {
            ...state.trainer,
            pokedex: markSpeciesCaught(state.trainer.pokedex, pokemon.speciesId),
          },
        });
        return { ok: true };
      },

      addPokemonToBox: (pokemon) =>
        set((state) => {
          if (state.box.length >= PLAYER_BOUNDS.pcBox) {
            return state;
          }
          const nextBox = [pokemon, ...state.box];
          return {
            box: nextBox,
            trainer: { ...state.trainer, pcBox: nextBox },
          };
        }),

      removePokemonFromTeam: (instanceId) =>
        set((state) => {
          const nextTeam = state.team.filter((p) => p.instanceId !== instanceId);
          const nextSelected =
            state.selectedTeamId === instanceId
              ? nextTeam[0]?.instanceId ?? null
              : state.selectedTeamId;
          const nextArena = { ...state.arena };
          if (nextArena.attackerId === instanceId) {
            nextArena.attackerId = nextTeam[0]?.instanceId ?? null;
          }
          if (nextArena.defenderId === instanceId) {
            nextArena.defenderId = state.wildRoster[0]?.instanceId ?? null;
          }
          return {
            team: nextTeam,
            selectedTeamId: nextSelected,
            arena: nextArena,
          };
        }),

      updatePokemon: (instanceId, updater) =>
        set((state) =>
          applyPokemonMutationToState(state, instanceId, (prev) =>
            typeof updater === 'function'
              ? updater(prev)
              : applyPokemonPatch(prev, updater),
          ),
        ),

      replacePokemon: (instanceId, nextPokemon) =>
        set((state) => {
          let cleanNext: PokemonInstance | undefined;
          return applyPokemonMutationToState(state, instanceId, () => {
            if (cleanNext === undefined) {
              cleanNext = stripUndefinedValues(nextPokemon);
            }
            return cleanNext;
          });
        }),

      addWildPokemon: (pokemon) =>
        set((state) => ({
          wildRoster: [pokemon, ...state.wildRoster.slice(0, 14)],
        })),

      removeWildPokemon: (instanceId) =>
        set((state) => {
          const nextWild = state.wildRoster.filter(
            (w) => w.instanceId !== instanceId,
          );
          const nextArena = { ...state.arena };
          if (nextArena.defenderId === instanceId) {
            nextArena.defenderId = nextWild[0]?.instanceId ?? null;
          }
          if (nextArena.attackerId === instanceId) {
            nextArena.attackerId = state.team[0]?.instanceId ?? null;
          }
          return { wildRoster: nextWild, arena: nextArena };
        }),

      switchArenaActiveSlots: (params) =>
        set((state) => {
          const normalizePair = (
            modifiers: StatModifiers | undefined,
            channels?: DetailedStatModifiers,
          ): {
            modifiers: StatModifiers;
            channels: DetailedStatModifiers;
          } => {
            const nextModifiers: StatModifiers = {};
            const nextChannels: DetailedStatModifiers = {};
            if (modifiers) {
              for (const [rawKey, rawValue] of Object.entries(
                modifiers,
              ) as Array<[keyof StatModifiers, number | undefined]>) {
                if (typeof rawValue !== 'number' || !Number.isFinite(rawValue)) {
                  continue;
                }
                const clamped = Math.min(3, Math.max(-3, rawValue));
                nextModifiers[rawKey] = clamped;
                const existingCh = channels?.[rawKey];
                if (
                  existingCh &&
                  typeof existingCh.buff === 'number' &&
                  Number.isFinite(existingCh.buff) &&
                  typeof existingCh.debuff === 'number' &&
                  Number.isFinite(existingCh.debuff)
                ) {
                  nextChannels[rawKey] = {
                    buff: Math.min(3, Math.max(0, existingCh.buff)),
                    debuff: Math.min(3, Math.max(0, existingCh.debuff)),
                  };
                } else {
                  nextChannels[rawKey] = {
                    buff: Math.max(0, clamped),
                    debuff: Math.max(0, -clamped),
                  };
                }
              }
            }
            return { modifiers: nextModifiers, channels: nextChannels };
          };

          const normalizedAtk = normalizePair(
            params.attackerModifiers,
            params.attackerModifierChannels,
          );
          const normalizedDef =
            params.defenderId !== undefined
              ? normalizePair(
                  params.defenderModifiers,
                  params.defenderModifierChannels,
                )
              : null;

          let nextModsByRef: Record<string, StatModifiers> | undefined;
          let nextChByRef: Record<string, DetailedStatModifiers> | undefined;
          if (params.modifiersByRefId !== undefined) {
            nextModsByRef = {};
            nextChByRef = {};
            for (const [refId, mods] of Object.entries(
              params.modifiersByRefId,
            )) {
              const norm = normalizePair(
                mods,
                params.modifierChannelsByRefId?.[refId],
              );
              nextModsByRef[refId] = norm.modifiers;
              nextChByRef[refId] = norm.channels;
            }
          } else if (params.modifierChannelsByRefId !== undefined) {
            nextChByRef = params.modifierChannelsByRefId;
          }

          return {
            arena: {
              ...state.arena,
              ...(params.attackerId !== null ||
              (params.defenderId !== undefined && params.defenderId !== null)
                ? { battleStatus: 'active' as const }
                : {}),
              attackerId: params.attackerId,
              attackerModifiers: normalizedAtk.modifiers,
              attackerModifierChannels: normalizedAtk.channels,
              attackerActionNumber: 1,
              ...(params.defenderId !== undefined && normalizedDef
                ? {
                    defenderId: params.defenderId,
                    defenderModifiers: normalizedDef.modifiers,
                    defenderModifierChannels: normalizedDef.channels,
                    defenderActionNumber: 1,
                  }
                : {}),
              ...(nextModsByRef !== undefined
                ? { modifiersByRefId: nextModsByRef }
                : {}),
              ...(nextChByRef !== undefined
                ? { modifierChannelsByRefId: nextChByRef }
                : {}),
              ...(params.turnTracker !== undefined
                ? { turnTracker: params.turnTracker }
                : {}),
            },
          };
        }),

      swapArenaCombatants: () =>
        set((state) => {
          const bf = state.arena.battlefield;
          const nextBf = bf
            ? {
                ...bf,
                attackerScreens: [...(bf.defenderScreens ?? [])],
                defenderScreens: [...(bf.attackerScreens ?? [])],
                ...(bf.screenRoundsLeft
                  ? {
                      screenRoundsLeft: {
                        attacker: { ...(bf.screenRoundsLeft.defender ?? {}) },
                        defender: { ...(bf.screenRoundsLeft.attacker ?? {}) },
                      },
                    }
                  : {}),
                attackerHazards: [...(bf.defenderHazards ?? [])],
                defenderHazards: [...(bf.attackerHazards ?? [])],
                attackerTransform: bf.defenderTransform,
                defenderTransform: bf.attackerTransform,
                attackerMustRecharge: Boolean(bf.defenderMustRecharge),
                defenderMustRecharge: Boolean(bf.attackerMustRecharge),
                attackerTailwindRounds: bf.defenderTailwindRounds ?? 0,
                defenderTailwindRounds: bf.attackerTailwindRounds ?? 0,
                attackerCover: bf.defenderCover ?? 'none',
                defenderCover: bf.attackerCover ?? 'none',
                attackerChargingMoveId: bf.defenderChargingMoveId ?? null,
                defenderChargingMoveId: bf.attackerChargingMoveId ?? null,
              }
            : undefined;
          return {
            arena: {
              ...state.arena,
              attackerId: state.arena.defenderId,
              defenderId: state.arena.attackerId,
              attackerModifiers: state.arena.defenderModifiers,
              defenderModifiers: state.arena.attackerModifiers,
              attackerModifierChannels: state.arena.defenderModifierChannels ?? {},
              defenderModifierChannels: state.arena.attackerModifierChannels ?? {},
              attackerActionNumber: state.arena.defenderActionNumber,
              defenderActionNumber: state.arena.attackerActionNumber,
              ...(nextBf ? { battlefield: nextBf } : {}),
            },
          };
        }),

      sendPokemonToArenaAsAttacker: (instanceId) =>
        set((state) => ({
          activeTab: 'arena',
          arena: {
            ...state.arena,
            battleStatus: 'active',
            attackerId: instanceId,
            attackerModifiers: {},
            attackerModifierChannels: {},
            attackerActionNumber: 1,
          },
        })),

      sendWildToArenaAsDefender: (pokemon) =>
        set((state) => {
          const exists = state.wildRoster.some(
            (w) => w.instanceId === pokemon.instanceId,
          );
          const nextWild = exists
            ? state.wildRoster.map((w) =>
                w.instanceId === pokemon.instanceId ? pokemon : w,
              )
            : [pokemon, ...state.wildRoster.slice(0, 14)];

          return {
            activeTab: 'arena',
            wildRoster: nextWild,
            arena: {
              ...state.arena,
              battleStatus: 'active',
              defenderId: pokemon.instanceId,
              defenderModifiers: {},
              defenderModifierChannels: {},
              defenderActionNumber: 1,
              round: 1,
            },
          };
        }),

      setArenaActionNumber: (side, actionNum) => {
        if (!Number.isFinite(actionNum)) return;
        const clamped = Math.min(5, Math.max(1, Math.trunc(actionNum)));
        set((state) => ({
          arena: {
            ...state.arena,
            [side === 'attacker'
              ? 'attackerActionNumber'
              : 'defenderActionNumber']: clamped,
          },
        }));
      },

      setArenaModifier: (side, key, value) =>
        set((state) => {
          if (!Number.isFinite(value)) return state;
          const modKey =
            side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
          const chanKey =
            side === 'attacker'
              ? 'attackerModifierChannels'
              : 'defenderModifierChannels';
          const clamped = Math.min(3, Math.max(-3, Math.trunc(value)));
          const nextChannels: DetailedStatModifiers = {
            ...(state.arena[chanKey] ?? {}),
            [key]: {
              buff: Math.max(0, clamped),
              debuff: Math.max(0, -clamped),
            },
          };
          return {
            arena: {
              ...state.arena,
              [modKey]: {
                ...state.arena[modKey],
                [key]: clamped,
              },
              [chanKey]: nextChannels,
            },
          };
        }),

      resetArenaModifiers: (side) =>
        set((state) => ({
          arena: {
            ...state.arena,
            [side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers']:
              {},
            [side === 'attacker'
              ? 'attackerModifierChannels'
              : 'defenderModifierChannels']: {},
          },
        })),

      updateArenaBattlefield: (patch) =>
        set((state) => {
          const prev = state.arena.battlefield ?? {
            terrain: 'none',
            attackerHazards: [],
            defenderHazards: [],
            attackerScreens: [],
            defenderScreens: [],
          };
          return {
            arena: {
              ...state.arena,
              battlefield: {
                ...prev,
                ...patch,
              },
            },
          };
        }),

      patchMasterBattleOptions: (patch) =>
        set((state) => {
          const current = normalizeMasterBattleOptions(state.arena);
          const next = normalizeMasterBattleOptions({ ...current, ...patch });
          return {
            arena: {
              ...state.arena,
              ...next,
            },
          };
        }),

      advanceArenaRound: () =>
        set((state) => ({
          arena: {
            ...state.arena,
            round: state.arena.round + 1,
            attackerActionNumber: 1,
            defenderActionNumber: 1,
          },
        })),

      startArenaBattle: (format) =>
        set((state) => {
          const nextBf = format
            ? normalizeBattlefieldState({
                ...(state.arena.battlefield ?? createClearedBattlefield()),
                battleFormat: format,
              })
            : state.arena.battlefield;
          return {
            arena: {
              ...state.arena,
              battleStatus: 'active',
              ...(nextBf ? { battlefield: nextBf } : {}),
            },
          };
        }),

      resetArenaEncounter: () =>
        set((state) => ({
          arena: {
            ...createEmptyArenaState(),
            ...normalizeMasterBattleOptions(state.arena),
            battleStatus: 'idle',
            battlefield: createClearedBattlefield(),
            modifiersByRefId: {},
            modifierChannelsByRefId: {},
          },
        })),

      setArenaTurnTracker: (tracker) =>
        set((state) => {
          const normalized = normalizeTurnTracker(tracker, state.arena.round);
          return {
            arena: {
              ...state.arena,
              ...(normalized.active ? { battleStatus: 'active' as const } : {}),
              turnTracker: normalized,
            },
          };
        }),

      patchArenaTurnTracker: (patch) =>
        set((state) => {
          const current = normalizeTurnTracker(
            state.arena.turnTracker,
            state.arena.round,
          );
          return {
            arena: {
              ...state.arena,
              turnTracker: normalizeTurnTracker(
                { ...current, ...patch },
                state.arena.round,
              ),
            },
          };
        }),

      toggleArenaFreeplayPause: (paused) =>
        set((state) => {
          const current = normalizeTurnTracker(
            state.arena.turnTracker,
            state.arena.round,
          );
          const nextPaused =
            typeof paused === 'boolean' ? paused : !current.freeplayPaused;
          return {
            arena: {
              ...state.arena,
              turnTracker: {
                ...current,
                freeplayPaused: nextPaused,
              },
            },
          };
        }),

      setArenaPendingReaction: (prompt) =>
        set((state) => ({
          arena: {
            ...state.arena,
            pendingReaction: normalizePendingReaction(prompt),
          },
        })),

      applyTurnSelectionToArena: (params) =>
        set((state) => {
          const nextRound =
            params.round !== undefined
              ? Math.max(1, Math.floor(params.round))
              : state.arena.round;
          return {
            arena: {
              ...state.arena,
              round: nextRound,
              turnTracker: normalizeTurnTracker(params.tracker, nextRound),
              ...(params.attackerId !== undefined
                ? { attackerId: params.attackerId }
                : {}),
              ...(params.defenderId !== undefined
                ? { defenderId: params.defenderId }
                : {}),
              ...(params.attackerActionNumber !== undefined
                ? {
                    attackerActionNumber: Math.max(
                      1,
                      Math.floor(params.attackerActionNumber),
                    ),
                  }
                : {}),
              ...(params.defenderActionNumber !== undefined
                ? {
                    defenderActionNumber: Math.max(
                      1,
                      Math.floor(params.defenderActionNumber),
                    ),
                  }
                : {}),
              ...(params.clearPendingReaction
                ? { pendingReaction: null, pendingReactions: [] }
                : {}),
            },
          };
        }),

      appendCombatLog: (kind, text) =>
        set((state) => {
          const entry: CombatLogEntry = {
            id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: formatLocalizedTime(new Date(), {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }),
            round: state.arena.round,
            kind,
            text,
          };
          return {
            arena: {
              ...state.arena,
              combatLog: [entry, ...state.arena.combatLog].slice(0, 40),
            },
          };
        }),

      clearCombatLog: () =>
        set((state) => ({
          arena: { ...state.arena, combatLog: [] },
        })),

      setActiveMasterRequest: (request) => {
        if (areMasterRequestsEqual(get().activeMasterRequest, request)) {
          return;
        }
        set({ activeMasterRequest: request });
      },

      sendMasterRequest: (input) => {
        const request = createMasterActionRequest(input);
        set({ activeMasterRequest: request });
        get().appendCombatLog('info', formatMasterRequestLog(request));
        return request;
      },

      completeMasterRequest: (playerId, playerName, outcome) => {
        const current = get().activeMasterRequest;
        if (!current || current.completedBy.includes(playerId)) return;
        set({
          activeMasterRequest: completeMasterActionRequest(current, playerId),
        });
        get().appendCombatLog(
          'check',
          formatMasterRequestCompletionLog(current, playerName, outcome),
        );
      },

      clearMasterRequest: () => {
        const current = get().activeMasterRequest;
        if (!current) return;
        set({ activeMasterRequest: null });
        get().appendCombatLog('info', formatMasterRequestClosedLog(current));
      },

      exportStateJson: () => {
        const state = get();
        const exportedBox = state.liveBackup?.box ?? state.box;
        const baseTrainer = state.liveBackup?.trainer ?? state.trainer;
        const payload: AppSavePayload & {
          weather?: WeatherId;
          extendedCheck?: ExtendedCheckState | null;
          campaignJournal?: CampaignJournalState;
          activeContest?: ContestState | null;
          lastNewDayReport?: ManualNewDayReport | null;
          mapState?: RoomMapState;
        } = {
          version: 1,
          exportedAt: new Date().toISOString(),
          defenseMode: state.liveBackup?.defenseMode ?? state.defenseMode,
          weather: state.liveBackup?.weather ?? state.weather,
          trainer: { ...baseTrainer, pcBox: exportedBox },
          team: state.liveBackup?.team ?? state.team,
          box: exportedBox,
          wildRoster: state.liveBackup?.wildRoster ?? state.wildRoster,
          npcRoster: state.liveBackup?.npcRoster ?? state.npcRoster,
          sceneClock: normalizeSceneClock(
            state.liveBackup?.sceneClock ?? state.sceneClock,
          ),
          extendedCheck: state.liveBackup
            ? (state.liveBackup.extendedCheck ?? null)
            : state.extendedCheck,
          campaignJournal: state.liveBackup
            ? normalizeCampaignJournalState(state.liveBackup.campaignJournal)
            : state.campaignJournal,
          activeContest: state.liveBackup
            ? (state.liveBackup.activeContest ?? null)
            : state.activeContest,
          lastNewDayReport: state.liveBackup
            ? (state.liveBackup.lastNewDayReport ?? null)
            : state.lastNewDayReport,
          mapState: state.liveBackup?.mapState ?? state.mapState,
        };
        return JSON.stringify(payload, null, 2);
      },

      importStateJson: (raw) => {
        if (get().liveBackup !== null) {
          return {
            ok: false,
            error:
              'Esci prima dalla Stanza Live per importare un backup JSON locale (oppure usa Ripristina Snapshot nel Pannello Master).',
          };
        }
        try {
          const parsedUnknown: unknown = JSON.parse(raw);
          if (
            !isPlainRecord(parsedUnknown) ||
            parsedUnknown.version !== 1 ||
            !isPlainRecord(parsedUnknown.trainer) ||
            !Array.isArray(parsedUnknown.team)
          ) {
            return {
              ok: false,
              error:
                'File JSON non valido: struttura Pokérole 3.0 (versione 1) non riconosciuta.',
            };
          }
          const parsed = parsedUnknown as Partial<
            AppSavePayload & {
              weather?: WeatherId;
              extendedCheck?: ExtendedCheckState | null;
              campaignJournal?: CampaignJournalState;
              activeContest?: ContestState | null;
              lastNewDayReport?: ManualNewDayReport | null;
              mapState?: RoomMapState;
            }
          > & { trainer: Partial<Trainer>; team: unknown[] };

          for (const p of parsed.team) {
            if (!isValidPokemonRecord(p)) {
              return {
                ok: false,
                error:
                  'Uno dei Pokémon nella squadra contiene dati incompleti o corrotti.',
              };
            }
          }

          const importedTeam = sanitizePokemonArray(parsed.team.slice(0, 6));
          const importedBox = Array.isArray(parsed.box)
            ? sanitizePokemonArray(parsed.box)
            : Array.isArray(parsed.trainer.pcBox)
              ? sanitizePokemonArray(parsed.trainer.pcBox)
              : [];
          const importedWild = Array.isArray(parsed.wildRoster)
            ? sanitizePokemonArray(parsed.wildRoster)
            : [];
          const importedNpc = Array.isArray(parsed.npcRoster)
            ? sanitizeNpcRosterArray(parsed.npcRoster)
            : [];
          const importedWeather =
            parsed.weather !== undefined
              ? normalizeWeatherValue(parsed.weather)
              : 'none';

          const importedMapState =
            parsed.mapState !== undefined
              ? registeredRoomMapStateNormalizer
                ? registeredRoomMapStateNormalizer(parsed.mapState)
                : sanitizeImportedMapStateFallback(parsed.mapState)
              : undefined;

          set((state) => ({
            defenseMode:
              parsed.defenseMode === 'tabletop' ? 'tabletop' : 'videogame',
            weather: importedWeather,
            sceneClock: parsed.sceneClock
              ? normalizeSceneClock(parsed.sceneClock)
              : state.sceneClock,
            trainer: {
              ...normalizeTrainer({
                ...createInitialTrainer(),
                ...parsed.trainer,
              }),
              pcBox: importedBox,
            },
            team: importedTeam,
            box: importedBox,
            selectedTeamId: importedTeam[0]?.instanceId ?? null,
            wildRoster: importedWild,
            npcRoster: importedNpc,
            extendedCheck: normalizeExtendedCheckState(parsed.extendedCheck),
            campaignJournal: normalizeCampaignJournalState(parsed.campaignJournal),
            activeContest: normalizeContestState(parsed.activeContest),
            lastNewDayReport: normalizeManualNewDayReport(parsed.lastNewDayReport),
            ...(importedMapState !== undefined
              ? { mapState: importedMapState }
              : {}),
            arena: normalizeArenaState({
              ...createEmptyArenaState(),
              ...normalizeMasterBattleOptions(state.arena),
              battleStatus: 'idle',
              battlefield: createClearedBattlefield(),
              modifiersByRefId: {},
              modifierChannelsByRefId: {},
              combatLog: [],
              attackerId: importedTeam[0]?.instanceId ?? null,
              defenderId: importedWild[0]?.instanceId ?? null,
            }),
          }));

          if (
            parsed.mapState !== undefined &&
            !registeredRoomMapStateNormalizer
          ) {
            const rawImportedMapState = parsed.mapState;
            const sentinelMapState = importedMapState;
            void import('../services/roomHelpers/map')
              .then(({ normalizeRoomMapState }) => {
                registerRoomMapStateNormalizer(normalizeRoomMapState);
                set((state) =>
                  state.mapState === sentinelMapState
                    ? { mapState: normalizeRoomMapState(rawImportedMapState) }
                    : state,
                );
              })
              .catch(() => {
                // Keep synchronously sanitized fallback mapState if lazy import fails.
              });
          }

          return { ok: true, count: importedTeam.length };
        } catch (err) {
          return {
            ok: false,
            error:
              err instanceof Error
                ? `JSON malformato: ${err.message}`
                : 'Errore nella lettura del JSON.',
          };
        }
      },

      resetToDefaults: () =>
        set({
          activeTab: 'team',
          uiRole: null,
          roomDialogOpen: false,
          roomDialogIntent: null,
          pendingInviteRoomCode: null,
          trainerDialogOpen: false,
          pendingOpenAddPokemon: false,
          pendingMasterSection: null,
          liveBackup: null,
          defenseMode: 'videogame',
          weather: 'none',
          sceneClock: { ...DEFAULT_SCENE_CLOCK },
          activeMasterRequest: null,
          trainer: createInitialTrainer(),
          team: createInitialTeam(),
          box: [],
          selectedTeamId: 'starter-bulbasaur',
          wildRoster: createInitialWildRoster(),
          npcRoster: [],
          arena: createInitialArena(),
          extendedCheck: null,
          campaignJournal: createEmptyCampaignJournal(0),
          activeContest: null,
          lastNewDayReport: null,
          mapState: createUninitializedMapState(),
        }),

      // --- v3.0.0 Blocco 3.0-C: Azioni locali ---
      markLocalPokedexSeen: (speciesIds) =>
        set((state) => ({
          trainer: {
            ...state.trainer,
            pokedex: markSpeciesSeen(state.trainer.pokedex, speciesIds),
          },
        })),

      markLocalPokedexCaught: (speciesIds) =>
        set((state) => ({
          trainer: {
            ...state.trainer,
            pokedex: markSpeciesCaught(state.trainer.pokedex, speciesIds),
          },
        })),

      syncLocalPokedexFromRoster: () =>
        set((state) => ({
          trainer: {
            ...state.trainer,
            pokedex: syncPokedexFromRoster(
              state.trainer.pokedex,
              state.team,
              state.box,
            ),
          },
        })),

      awardLocalBadge: (badgeName) => {
        const state = get();
        const res = awardTrainerBadge(normalizeTrainer(state.trainer), badgeName);
        if (res.added) {
          set({ trainer: { ...res.trainer, pcBox: state.box } });
        }
        return { added: res.added, totalBadges: res.totalBadges };
      },

      awardLocalRibbon: (ribbonName) => {
        const state = get();
        const res = awardTrainerRibbon(normalizeTrainer(state.trainer), ribbonName);
        if (res.added) {
          set({ trainer: { ...res.trainer, pcBox: state.box } });
        }
        return { added: res.added, totalRibbons: res.totalRibbons };
      },

      clearLocalExtendedCheck: () => set({ extendedCheck: null }),

      removeLocalEgg: (eggId) =>
        set((state) => {
          const trainer = normalizeTrainer(state.trainer);
          return {
            trainer: {
              ...trainer,
              eggs: (trainer.eggs ?? []).filter((e) => e.id !== eggId),
              pcBox: state.box,
            },
          };
        }),

      saveLocalCampaignJournal: (journal) => {
        const next: CampaignJournalState = {
          ...normalizeCampaignJournalState(journal),
          updatedAt: Date.now(),
        };
        set({ campaignJournal: next });
        return next;
      },

      setLocalActiveContest: (contest) => {
        const next = contest ? { ...contest, updatedAt: Date.now() } : null;
        set({ activeContest: next });
        return next;
      },
    }),
    {
      name: GAME_STORE_STORAGE_KEY,
      storage: getAppPersistedStorage<PersistedGameState>(),
      partialize: selectPersistedState,
      merge: (persisted, current) => {
        const p = (isPlainRecord(persisted) ? persisted : {}) as Partial<GameStoreState>;
        const mergedTeam = Array.isArray(p.team)
          ? sanitizePokemonArray(p.team)
          : current.team;
        const mergedBox = Array.isArray(p.box)
          ? sanitizePokemonArray(p.box)
          : isPlainRecord(p.trainer) && Array.isArray(p.trainer.pcBox)
            ? sanitizePokemonArray(p.trainer.pcBox)
            : current.box;
        const mergedWildRoster = Array.isArray(p.wildRoster)
          ? sanitizePokemonArray(p.wildRoster)
          : current.wildRoster;
        const mergedNpcRoster = Array.isArray(p.npcRoster)
          ? sanitizeNpcRosterArray(p.npcRoster)
          : current.npcRoster;
        const mergedSceneClock = p.sceneClock
          ? normalizeSceneClock(p.sceneClock)
          : current.sceneClock;
        const mergedWeather =
          p.weather !== undefined
            ? normalizeWeatherValue(p.weather)
            : current.weather;
        const mergedTrainer = isPlainRecord(p.trainer)
          ? {
              ...normalizeTrainer({
                ...current.trainer,
                ...(p.trainer as Partial<Trainer>),
              }),
              ...((p.trainer as Partial<Trainer>).zMoveUsedToday !== undefined
                ? {
                    zMoveUsedToday: Boolean(
                      (p.trainer as Partial<Trainer>).zMoveUsedToday,
                    ),
                  }
                : current.trainer.zMoveUsedToday !== undefined
                  ? { zMoveUsedToday: Boolean(current.trainer.zMoveUsedToday) }
                  : {}),
              pcBox: mergedBox,
            }
          : {
              ...current.trainer,
              pcBox: mergedBox,
            };

        return {
          ...current,
          ...p,
          weather: mergedWeather,
          sceneClock: mergedSceneClock,
          trainer: mergedTrainer,
          team: mergedTeam,
          box: mergedBox,
          wildRoster: mergedWildRoster,
          npcRoster: mergedNpcRoster,
          extendedCheck: normalizeExtendedCheckState(p.extendedCheck),
          campaignJournal: normalizeCampaignJournalState(p.campaignJournal),
          activeContest: normalizeContestState(p.activeContest),
          lastNewDayReport: normalizeManualNewDayReport(p.lastNewDayReport),
          mapState: isPlainRecord(p.mapState)
            ? (p.mapState as RoomMapState)
            : createUninitializedMapState(),
          arena: normalizeArenaState({
            ...current.arena,
            ...(isPlainRecord(p.arena) ? (p.arena as Partial<ArenaState>) : {}),
          }),
        };
      },
    },
  ),
);

export function applyTrainerItemToPokemon({
  applyItem,
  checkItemUseBlock,
  pokemon,
  species,
  item,
  defenseMode,
  inBattle,
  consumeFromBag = true,
  allowMasterOverride,
  targetAttribute,
  hpHealedThisRound,
  commitPokemon = false,
}: {
  applyItem: typeof applyItemToPokemon;
  checkItemUseBlock?: typeof checkEnvChallengeItemUseBlock;
  pokemon: PokemonInstance;
  species: PokemonSpecies;
  item: ItemData;
  defenseMode?: DefenseRuleMode;
  inBattle?: boolean;
  consumeFromBag?: boolean;
  allowMasterOverride?: boolean;
  targetAttribute?: PhysicalAttributeKey | SocialAttributeKey;
  hpHealedThisRound?: number;
  commitPokemon?: boolean;
}): UseItemResult {
  const state = useGameStore.getState();
  const currentTrainer = normalizeTrainer(state.trainer);
  const activeEnvChallenge = state.arena.battlefield?.envChallenge;
  const isActiveBattleItemUse =
    state.arena.battleStatus === 'active' && inBattle !== false;
  if (isActiveBattleItemUse) {
    const itemBlock = checkItemUseBlock
      ? checkItemUseBlock(activeEnvChallenge, {
          masterOverride: Boolean(allowMasterOverride),
        })
      : activeEnvChallenge === 'final-destination' && !allowMasterOverride
        ? {
            blocked: true,
            blockedReason:
              "Destinazione Finale: l'uso di Strumenti non è consentito in questo ambiente (usa Override Master per aggirare).",
          }
        : { blocked: false };
    if (itemBlock.blocked) {
      const reason =
        itemBlock.blockedReason ??
        "Destinazione Finale: l'uso di Strumenti non è consentito in questo ambiente (usa Override Master per aggirare).";
      return {
        ok: false,
        updatedTrainer: currentTrainer,
        updatedPokemon: pokemon,
        messageIt: reason,
        warningIt: reason,
      };
    }
  }
  const res = applyItem(
    currentTrainer,
    pokemon,
    species,
    item,
    defenseMode ?? state.defenseMode,
    {
      inBattle,
      consumeFromBag,
      allowMasterOverride,
      targetAttribute,
      hpHealedThisRound,
    },
  );
  if (res.ok) {
    if (consumeFromBag) {
      useGameStore.getState().updateTrainer({
        inventory: res.updatedTrainer.inventory,
        openPotionUnits: res.updatedTrainer.openPotionUnits,
      });
    }
    if (commitPokemon) {
      useGameStore.getState().replacePokemon(pokemon.instanceId, res.updatedPokemon);
    }
    if (
      isActiveBattleItemUse &&
      activeEnvChallenge === 'final-destination' &&
      Boolean(allowMasterOverride)
    ) {
      const overrideWarning =
        '⚠️ Override Master (Destinazione Finale): strumento usato nonostante il divieto ambientale [p. 95].';
      const mergedWarning =
        [res.warningIt, overrideWarning].filter(Boolean).join(' • ') ||
        overrideWarning;
      return {
        ...res,
        warningIt: mergedWarning,
      };
    }
  }
  return res;
}
