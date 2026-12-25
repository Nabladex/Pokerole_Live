import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  appPersistedStorage,
  getAppPersistedStorage,
} from './persistedStorage';
import {
  DEFAULT_SCENE_CLOCK,
  addExtendedCheckContribution,
  advanceExtendedCheckRound,
  applyMedicineTreatment,
  applyNonStackingStatChange,
  applyPokemonCenterHeal,
  applyRewardToTrainerAndTeam,
  applyVitaminToPokemon,
  awardTrainerBadge,
  awardTrainerRibbon,
  buildContestRibbonName,
  buildHatchedPokemonFromEgg,
  cleanPokemonAfterBattle,
  closeExtendedCheck,
  createDefaultTurnTracker,
  createExtendedCheck,
  createPokemonEgg,
  evolvePokemon,
  executeCraftingRecipe,
  executeManualNewDayTick,
  markSpeciesCaught,
  markSpeciesSeen,
  normalizePokedexTracker,
  normalizeSceneClock,
  normalizeTrainer,
  rollContestAppeal,
  rollContestIntroduction,
  runPartyRest,
  syncPokedexFromRoster,
  type BatonPassPayload,
  type ContestAppealInput,
  type CreateExtendedCheckInput,
  type GroupRewardPayload,
} from '../engine';
import type {
  AppSavePayload,
  ArenaState,
  CampaignJournalState,
  CombatLogEntry,
  ContestState,
  DefenseRuleMode,
  DetailedStatModifiers,
  ExtendedCheckContribution,
  ExtendedCheckState,
  GroupRestMode,
  ItemData,
  ManualNewDayOptions,
  ManualNewDayReport,
  MasterActionRequest,
  MasterActionRequestInput,
  MasterBattleOptions,
  MoveData,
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
  StatModifiers,
  Trainer,
  TrainerBadge,
  TurnTrackerState,
  WeatherId,
} from '../types';
import {
  DEFAULT_MASTER_BATTLE_OPTIONS,
  DEFAULT_ROOM_PLAYER_MONEY,
  addCaughtOrObtainedPokemonToLists,
  applyBatonPassSwitchInArena,
  applyBattleFormationInArena,
  applyEntryAbilityPromptInArena,
  applyMultiKoReplacementsInArena,
  applyMultiTargetCombatHitInArena,
  applySetPendingReactionsInArena,
  cleanPokemonOnSwitchOut,
  clearPendingReactionBatchInArena,
  completeMasterActionRequest,
  createClearedBattlefield,
  createDefaultRoomMapState,
  createEmptyArenaState,
  createEmptyCampaignJournal,
  createMasterActionRequest,
  depositPokemonToPcBox,
  dismissEntryAbilityPromptInList,
  enqueueEntryAbilityPrompts as enqueueEntryAbilityPromptsHelper,
  formatMasterRequestClosedLog,
  formatMasterRequestCompletionLog,
  formatMasterRequestLog,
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
  normalizeRoomMapState,
  normalizeRoomPlayerTrainerSheet,
  normalizeTurnTracker,
  recordBallFetchInArena,
  removePokemonFromPcBox,
  resolveCombatHitResolutionState,
  resolveEndRoundCommitState,
  resolvePendingReactionByIdInArena,
  swapTeamAndPcBoxPokemon,
  updatePokemonInPcBox,
  withdrawPokemonFromPcBox,
  type ApplyEntryAbilityOptions,
  type BattleFormationPayload,
  type CaughtPokemonDestination,
  type CombatHitResolutionPayload,
  type CompleteBattleWithRewardsPayload,
  type DeployNpcReplacementPayload,
  type EndRoundCommitPayload,
  type MultiKoReplacementsPayload,
  type MultiTargetCombatHitPayload,
  type ResolvePendingReactionByIdInput,
  type RoomPlayerTrainerSheet,
} from '../services/roomHelpers';

export type AppTab = 'team' | 'arena' | 'map' | 'contest' | 'master';
export type UiRole = 'player' | 'master';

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
  return {
    attackerId: 'starter-bulbasaur',
    defenderId: 'wild-pidgey-initial',
    round: 1,
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: {},
    defenderModifiers: {},
    attackerModifierChannels: {},
    defenderModifierChannels: {},
    combatLog: [],
    turnTracker: createDefaultTurnTracker(1),
    pendingReaction: null,
    pendingReactions: [],
    activeNpcTrainerId: null,
    pendingEntryAbilities: [],
    ...DEFAULT_MASTER_BATTLE_OPTIONS,
  };
}

interface GameStoreState {
  activeTab: AppTab;
  uiRole: UiRole | null;
  roomDialogOpen: boolean;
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
  setPendingMasterSection: (section: string | null) => void;
  enterLiveSession: (params: {
    team: PokemonInstance[];
    pcBox?: PokemonInstance[];
    trainerName: string;
    trainerRank: Trainer['rank'];
    money?: number;
    inventory?: Record<string, number>;
    megaCharges?: number;
    pokedex?: PokedexTracker;
    eggs?: PokemonEgg[];
    ribbons?: string[];
    badges?: number;
    badgeList?: TrainerBadge[];
    trainerSheet?: RoomPlayerTrainerSheet;
  }) => void;
  exitLiveSession: () => void;
  resetLocalSession: () => { ok: true } | { ok: false; error: string };
  setDefenseMode: (mode: DefenseRuleMode) => void;
  setWeather: (weather: WeatherId) => void;
  updateSceneClock: (patch: Partial<SceneClock>) => void;
  updateTrainer: (patch: Partial<Trainer>) => void;
  applyLocalGroupReward: (reward: GroupRewardPayload) => void;
  applyLocalPartyRest: (
    speciesMap: Record<string, PokemonSpecies>,
    options?: { mode?: GroupRestMode; consumeFood?: boolean },
  ) => { foodConsumed: number; summaryText: string };

  setSelectedTeamId: (id: string | null) => void;
  addPokemonToTeam: (pokemon: PokemonInstance) => { ok: boolean; reason?: string };
  addCaughtOrObtainedPokemon: (
    pokemon: PokemonInstance,
  ) => { destination: CaughtPokemonDestination };
  giftLocalPokemon: (
    pokemon: PokemonInstance,
    sourceLabel?: string,
  ) => { destination: CaughtPokemonDestination };
  addCapturedPokemon: (
    pokemon: PokemonInstance,
  ) => { destination: 'team' | 'box' };
  removePokemonFromTeam: (instanceId: string) => void;
  addPokemonToBox: (pokemon: PokemonInstance) => void;
  removePokemonFromBox: (instanceId: string) => void;
  updatePokemonInBox: (
    instanceId: string,
    updater:
      | Partial<PokemonInstance>
      | ((prev: PokemonInstance) => PokemonInstance),
  ) => void;
  depositPokemonToPcBox: (
    instanceId: string,
  ) => { ok: boolean; reason?: string };
  movePokemonToBox: (instanceId: string) => { ok: boolean; reason?: string };
  withdrawPokemonFromPcBox: (
    instanceId: string,
  ) => { ok: boolean; reason?: string };
  movePokemonToTeam: (
    instanceId: string,
  ) => { ok: boolean; reason?: string };
  swapTeamAndPcBox: (
    teamInstanceId: string,
    pcBoxInstanceId: string,
  ) => { ok: boolean; reason?: string };
  updatePokemon: (
    instanceId: string,
    updater:
      | Partial<PokemonInstance>
      | ((prev: PokemonInstance) => PokemonInstance),
  ) => void;
  saveNpcTrainer: (npc: NpcTrainer) => void;
  removeNpcTrainer: (npcId: string) => void;

  addWildPokemon: (pokemon: PokemonInstance) => void;
  removeWildPokemon: (instanceId: string) => void;

  setArenaAttacker: (instanceId: string | null) => void;
  setArenaDefender: (instanceId: string | null) => void;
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
  applyArenaMoveStatChange: (
    side: 'attacker' | 'defender',
    key: keyof StatModifiers,
    delta: number,
  ) => {
    changed: boolean;
    netValue: number;
    buff: number;
    debuff: number;
  };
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
  setArenaPendingReactions: (
    prompts: readonly PendingReactionPrompt[],
    logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
  ) => void;
  resolveArenaPendingReactionById: (
    resolution: ResolvePendingReactionByIdInput,
  ) => {
    updated: boolean;
    prompt: PendingReactionPrompt | null;
    actionIncremented: boolean;
  };
  clearArenaPendingReactions: (
    batchId?: string,
    logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
  ) => void;
  setArenaBattleFormation: (payload: BattleFormationPayload) => void;
  commitMultiTargetCombatHit: (payload: MultiTargetCombatHitPayload) => void;
  deployMultiKoReplacements: (payload: MultiKoReplacementsPayload) => void;
  applyTurnSelectionToArena: (params: {
    tracker: TurnTrackerState;
    round?: number;
    attackerId?: string | null;
    defenderId?: string | null;
    attackerActionNumber?: number;
    defenderActionNumber?: number;
    clearPendingReaction?: boolean;
  }) => void;
  commitCombatHitResolution: (
    payload: CombatHitResolutionPayload,
  ) => { defenderEmergencyPivotPokemonId?: string };
  commitLocalEndRound: (
    payload: EndRoundCommitPayload,
  ) => { nextArena: ArenaState; nextWeather: WeatherId };
  enqueueEntryAbilityPrompts: (
    prompts: PendingEntryAbilityPrompt | readonly PendingEntryAbilityPrompt[],
  ) => void;
  dismissEntryAbilityPrompt: (promptId: string) => void;
  applyEntryAbilityPrompt: (
    promptId: string,
    options?: ApplyEntryAbilityOptions,
  ) => boolean;
  applyVitaminOnPokemon: (payload: {
    pokemonId: string;
    item: ItemData;
    species: PokemonSpecies;
    allowMasterOverride?: boolean;
    consumeFromBag?: boolean;
    targetAttribute?: PhysicalAttributeKey;
  }) => { ok: boolean; messageIt: string; updatedPokemon?: PokemonInstance };
  evolveTeamPokemon: (payload: {
    pokemonId: string;
    oldSpecies: PokemonSpecies;
    newSpecies: PokemonSpecies;
    tpCost?: number;
    freeRetrain?: boolean;
    keepNickname?: boolean;
    consumeHeldItem?: boolean;
    consumeInventoryItemId?: string | null;
  }) => { ok: boolean; messageIt: string; updatedPokemon?: PokemonInstance };
  deployNpcReplacement: (
    payload: DeployNpcReplacementPayload,
  ) => { ok: boolean; reason?: string };
  completeBattleWithRewards: (payload: CompleteBattleWithRewardsPayload) => void;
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
  mutateLocalMapState: (mutator: (prev: RoomMapState) => RoomMapState) => void;
  markLocalPokedexSeen: (speciesIds: string | readonly string[]) => void;
  markLocalPokedexCaught: (speciesIds: string | readonly string[]) => void;
  syncLocalPokedexFromRoster: () => void;
  awardLocalBadge: (badgeName: string) => { added: boolean; totalBadges: number };
  awardLocalRibbon: (ribbonName: string) => { added: boolean; totalRibbons: number };
  startLocalExtendedCheck: (input: CreateExtendedCheckInput) => ExtendedCheckState;
  submitLocalExtendedCheckContribution: (
    contribution: Omit<ExtendedCheckContribution, 'id' | 'round' | 'timestamp'> & {
      id?: string;
      round?: number;
      timestamp?: number;
    },
  ) => ExtendedCheckState | null;
  advanceLocalExtendedCheckRound: () => ExtendedCheckState | null;
  closeLocalExtendedCheck: (
    forcedStatus?: 'succeeded' | 'failed',
  ) => ExtendedCheckState | null;
  clearLocalExtendedCheck: () => void;
  runLocalManualNewDayTick: (payload: {
    options: ManualNewDayOptions;
    speciesMap: Record<string, PokemonSpecies>;
    itemsMap?: Record<string, ItemData>;
    daycareIds?: string[];
  }) => ManualNewDayReport;
  applyLocalPokemonCenterHeal: (options: {
    speciesMap: Record<string, PokemonSpecies>;
    includePcBox?: boolean;
    rechargeKeyStone?: boolean;
  }) => { healedCount: number; summaryIt: string };
  applyLocalMedicineTreatment: (input: {
    pokemonId: string;
    targetMaxHp: number;
    successes: number;
    mode: 'lethal' | 'status' | 'hp';
    consumedItemId?: string;
    allowMasterOverride?: boolean;
  }) => { ok: boolean; summaryIt: string };
  craftLocalRecipe: (
    recipeId: string,
    craftingSuccesses?: number,
    allowMasterOverride?: boolean,
  ) => { ok: boolean; summaryIt: string };
  addLocalEgg: (input: {
    speciesId?: string;
    label: string;
    totalDays?: number;
    notes?: string;
  }) => PokemonEgg;
  removeLocalEgg: (eggId: string) => void;
  hatchLocalEgg: (
    eggId: string,
    species: PokemonSpecies,
    movesMap?: Record<string, MoveData>,
  ) => {
    ok: boolean;
    reason?: string;
    destination?: CaughtPokemonDestination;
    hatchedPokemon?: PokemonInstance;
  };
  saveLocalCampaignJournal: (journal: CampaignJournalState) => CampaignJournalState;
  setLocalActiveContest: (contest: ContestState | null) => ContestState | null;
  rollLocalContestIntro: (
    participantId: string,
    bonusDice?: number,
    advancePhaseWhenAllDone?: boolean,
  ) => ContestState | null;
  rollLocalContestAppeal: (input: ContestAppealInput) => ContestState | null;
  awardLocalContestRibbon: () => { ok: boolean; ribbonName?: string };
  applyLocalBatonPassSwitch: (payload: {
    side: 'attacker' | 'defender';
    outgoingPokemonId: string;
    incomingPokemonId: string;
    incomingRefId: string;
    batonPassPayload?: BatonPassPayload;
  }) => boolean;
  recordLocalBallFetch: (refId: string) => void;
}

const GAME_STORE_STORAGE_KEY = 'pokerole-3-companion-v1';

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
      mapState: backup.mapState
        ? normalizeRoomMapState(backup.mapState)
        : undefined,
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
      mapState: createDefaultRoomMapState(0),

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
      setRoomDialogOpen: (open) => set({ roomDialogOpen: open }),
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
            trainer: normalizeTrainer({
              ...cleanTrainer,
              ...(normalizedSheet ?? {}),
              skills: mergedSkills,
              name: trainerName,
              rank: trainerRank,
              pcBox: normalizedBox,
              money: money !== undefined ? money : DEFAULT_ROOM_PLAYER_MONEY,
              inventory: inventory !== undefined ? { ...inventory } : {},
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
                  mapState: createDefaultRoomMapState(0),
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
                mapState: state.liveBackup.mapState
                  ? normalizeRoomMapState(state.liveBackup.mapState)
                  : state.mapState,
                arena: restoreArenaFromBackup(state.liveBackup, state.arena),
                activeMasterRequest: null,
                liveBackup: null,
              }
            : { activeMasterRequest: null },
        ),

      resetLocalSession: () => {
        if (get().liveBackup !== null) {
          return {
            ok: false,
            error:
              'Esci prima dalla Stanza Live per azzerare la sessione locale.',
          };
        }
        appPersistedStorage.clearPending(GAME_STORE_STORAGE_KEY);
        set({
          activeTab: 'team',
          uiRole: null,
          roomDialogOpen: false,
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
          arena: createEmptyArenaState(),
          extendedCheck: null,
          campaignJournal: createEmptyCampaignJournal(0),
          activeContest: null,
          lastNewDayReport: null,
          mapState: createDefaultRoomMapState(0),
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

      applyLocalGroupReward: (reward) =>
        set((state) => {
          const prev = normalizeTrainer(state.trainer);
          const res = applyRewardToTrainerAndTeam(prev, state.team, reward);
          return {
            trainer: {
              ...normalizeTrainer(res.updatedTrainer),
              pcBox: state.box,
            },
            team: res.updatedTeam,
          };
        }),

      applyLocalPartyRest: (speciesMap, options) => {
        const cur = get();
        const res = runPartyRest(
          cur.trainer,
          cur.team,
          speciesMap,
          cur.defenseMode,
          options,
        );
        set({
          trainer: {
            ...normalizeTrainer(res.updatedTrainer),
            pcBox: cur.box,
          },
          team: res.updatedTeam,
        });
        return {
          foodConsumed: res.foodConsumed,
          summaryText: res.summaryText,
        };
      },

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

      addCaughtOrObtainedPokemon: (pokemon) => {
        const state = get();
        const res = addCaughtOrObtainedPokemonToLists(
          state.team,
          state.box,
          pokemon,
        );
        set({
          team: res.team,
          box: res.pcBox,
          trainer: {
            ...state.trainer,
            pcBox: res.pcBox,
            pokedex: markSpeciesCaught(state.trainer.pokedex, pokemon.speciesId),
          },
          ...(res.destination === 'added_to_team'
            ? { selectedTeamId: pokemon.instanceId }
            : {}),
        });
        return { destination: res.destination };
      },

      giftLocalPokemon: (pokemon, sourceLabel) => {
        const state = get();
        const giftedPokemon: PokemonInstance = { ...pokemon, isWild: false };
        const res = addCaughtOrObtainedPokemonToLists(
          state.team,
          state.box,
          giftedPokemon,
        );
        const destLabel =
          res.destination === 'added_to_team' ? 'in Squadra' : 'nel Box PC';
        const sourceSuffix = sourceLabel?.trim() ? ` (${sourceLabel.trim()})` : '';
        const logEntry: CombatLogEntry = {
          id: `log-gift-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          timestamp: new Date().toLocaleTimeString('it-IT', {
            hour: '2-digit',
            minute: '2-digit',
          }),
          round: state.arena.round,
          kind: 'info',
          text: `🎁 Il Master ha consegnato ${giftedPokemon.nickname} a ${state.trainer.name} (${destLabel})${sourceSuffix}.`,
        };
        set({
          team: res.team,
          box: res.pcBox,
          trainer: {
            ...state.trainer,
            pcBox: res.pcBox,
            pokedex: markSpeciesCaught(
              state.trainer.pokedex,
              giftedPokemon.speciesId,
            ),
          },
          arena: {
            ...state.arena,
            combatLog: [logEntry, ...state.arena.combatLog].slice(0, 40),
          },
          ...(res.destination === 'added_to_team'
            ? { selectedTeamId: giftedPokemon.instanceId }
            : {}),
        });
        return { destination: res.destination };
      },

      addCapturedPokemon: (pokemon) => {
        const res = get().addCaughtOrObtainedPokemon(pokemon);
        return {
          destination: res.destination === 'added_to_team' ? 'team' : 'box',
        };
      },

      addPokemonToBox: (pokemon) =>
        set((state) => {
          const nextBox = [pokemon, ...state.box];
          return {
            box: nextBox,
            trainer: { ...state.trainer, pcBox: nextBox },
          };
        }),

      removePokemonFromBox: (instanceId) =>
        set((state) => {
          const nextBox = removePokemonFromPcBox(state.box, instanceId);
          return {
            box: nextBox,
            trainer: { ...state.trainer, pcBox: nextBox },
          };
        }),

      updatePokemonInBox: (instanceId, updater) =>
        set((state) => {
          const nextBox = updatePokemonInPcBox(state.box, instanceId, updater);
          return {
            box: nextBox,
            trainer: { ...state.trainer, pcBox: nextBox },
          };
        }),

      depositPokemonToPcBox: (instanceId) => {
        const state = get();
        const res = depositPokemonToPcBox(state.team, state.box, instanceId);
        if (!res.ok) {
          return { ok: false, reason: res.reason };
        }
        const nextSelected =
          state.selectedTeamId === instanceId
            ? (res.team[0]?.instanceId ?? null)
            : state.selectedTeamId;
        set({
          team: res.team,
          box: res.pcBox,
          trainer: { ...state.trainer, pcBox: res.pcBox },
          selectedTeamId: nextSelected,
        });
        return { ok: true };
      },

      movePokemonToBox: (instanceId) => get().depositPokemonToPcBox(instanceId),

      withdrawPokemonFromPcBox: (instanceId) => {
        const state = get();
        const res = withdrawPokemonFromPcBox(state.team, state.box, instanceId);
        if (!res.ok) {
          return { ok: false, reason: res.reason };
        }
        set({
          box: res.pcBox,
          team: res.team,
          trainer: { ...state.trainer, pcBox: res.pcBox },
          selectedTeamId: instanceId,
        });
        return { ok: true };
      },

      movePokemonToTeam: (instanceId) =>
        get().withdrawPokemonFromPcBox(instanceId),

      swapTeamAndPcBox: (teamInstanceId, pcBoxInstanceId) => {
        const state = get();
        const res = swapTeamAndPcBoxPokemon(
          state.team,
          state.box,
          teamInstanceId,
          pcBoxInstanceId,
        );
        if (!res.ok) {
          return { ok: false, reason: res.reason };
        }
        set({
          team: res.team,
          box: res.pcBox,
          trainer: { ...state.trainer, pcBox: res.pcBox },
          selectedTeamId:
            state.selectedTeamId === teamInstanceId
              ? pcBoxInstanceId
              : state.selectedTeamId,
        });
        return { ok: true };
      },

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
        set((state) => {
          const apply = (p: PokemonInstance): PokemonInstance => {
            if (p.instanceId !== instanceId) return p;
            return typeof updater === 'function'
              ? updater(p)
              : { ...p, ...updater };
          };
          const nextBox = state.box.map(apply);
          return {
            team: state.team.map(apply),
            box: nextBox,
            trainer: { ...state.trainer, pcBox: nextBox },
            wildRoster: state.wildRoster.map(apply),
            npcRoster: state.npcRoster.map((npc) => ({
              ...npc,
              team: npc.team.map(apply),
            })),
          };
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

      setArenaAttacker: (instanceId) =>
        set((state) => {
          const prevId = state.arena.attackerId;
          const shouldCleanPrev = Boolean(prevId && prevId !== instanceId);
          const cleanIfOutgoing = (p: PokemonInstance) =>
            shouldCleanPrev && p.instanceId === prevId
              ? cleanPokemonOnSwitchOut(p)
              : p;
          return {
            ...(shouldCleanPrev
              ? {
                  team: state.team.map(cleanIfOutgoing),
                  wildRoster: state.wildRoster.map(cleanIfOutgoing),
                  npcRoster: state.npcRoster.map((npc) => ({
                    ...npc,
                    team: npc.team.map(cleanIfOutgoing),
                  })),
                }
              : {}),
            arena: {
              ...state.arena,
              ...(instanceId !== null ? { battleStatus: 'active' as const } : {}),
              attackerId: instanceId,
              attackerModifiers: {},
              attackerModifierChannels: {},
              attackerActionNumber: 1,
            },
          };
        }),

      setArenaDefender: (instanceId) =>
        set((state) => {
          const prevId = state.arena.defenderId;
          const shouldCleanPrev = Boolean(prevId && prevId !== instanceId);
          const cleanIfOutgoing = (p: PokemonInstance) =>
            shouldCleanPrev && p.instanceId === prevId
              ? cleanPokemonOnSwitchOut(p)
              : p;
          return {
            ...(shouldCleanPrev
              ? {
                  team: state.team.map(cleanIfOutgoing),
                  wildRoster: state.wildRoster.map(cleanIfOutgoing),
                  npcRoster: state.npcRoster.map((npc) => ({
                    ...npc,
                    team: npc.team.map(cleanIfOutgoing),
                  })),
                }
              : {}),
            arena: {
              ...state.arena,
              ...(instanceId !== null ? { battleStatus: 'active' as const } : {}),
              defenderId: instanceId,
              defenderModifiers: {},
              defenderModifierChannels: {},
              defenderActionNumber: 1,
            },
          };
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

      setArenaActionNumber: (side, actionNum) =>
        set((state) => ({
          arena: {
            ...state.arena,
            [side === 'attacker'
              ? 'attackerActionNumber'
              : 'defenderActionNumber']: Math.min(5, Math.max(1, actionNum)),
          },
        })),

      setArenaModifier: (side, key, value) =>
        set((state) => {
          const modKey =
            side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
          const chanKey =
            side === 'attacker'
              ? 'attackerModifierChannels'
              : 'defenderModifierChannels';
          const clamped = Math.min(3, Math.max(-3, value));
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

      applyArenaMoveStatChange: (side, key, delta) => {
        const state = get();
        const modKey =
          side === 'attacker' ? 'attackerModifiers' : 'defenderModifiers';
        const chanKey =
          side === 'attacker'
            ? 'attackerModifierChannels'
            : 'defenderModifierChannels';
        const fallbackNet = state.arena[modKey][key] ?? 0;
        const result = applyNonStackingStatChange(
          state.arena[chanKey],
          key,
          delta,
          fallbackNet,
        );
        const nextChannels: DetailedStatModifiers = result.next;
        set((s) => ({
          arena: {
            ...s.arena,
            [modKey]: {
              ...s.arena[modKey],
              [key]: result.netValue,
            },
            [chanKey]: nextChannels,
          },
        }));
        return {
          changed: result.changed,
          netValue: result.netValue,
          buff: result.buff,
          debuff: result.debuff,
        };
      },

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

      setArenaPendingReactions: (prompts, logEntry) =>
        set((state) => ({
          arena: applySetPendingReactionsInArena(
            state.arena,
            prompts,
            logEntry,
            Date.now(),
          ),
        })),

      resolveArenaPendingReactionById: (resolution) => {
        const res = resolvePendingReactionByIdInArena({
          arena: get().arena,
          resolution,
          now: Date.now(),
        });
        if (res.updated) {
          set({ arena: res.nextArena });
        }
        return {
          updated: res.updated,
          prompt: res.prompt,
          actionIncremented: res.actionIncremented,
        };
      },

      clearArenaPendingReactions: (batchId, logEntry) =>
        set((state) => ({
          arena: clearPendingReactionBatchInArena(
            state.arena,
            batchId,
            logEntry,
            Date.now(),
          ),
        })),

      setArenaBattleFormation: (payload) =>
        set((state) => ({
          arena: applyBattleFormationInArena(state.arena, payload, Date.now()),
        })),

      commitMultiTargetCombatHit: (payload) =>
        set((state) => {
          const findExisting = (refId: string): PokemonInstance | undefined =>
            state.team.find((p) => p.instanceId === refId) ??
            state.wildRoster.find((p) => p.instanceId === refId) ??
            state.npcRoster
              .flatMap((npc) => npc.team)
              .find((p) => p.instanceId === refId);

          const res = applyMultiTargetCombatHitInArena({
            arena: state.arena,
            payload,
            existingAttacker: findExisting(payload.attackerRefId),
            now: Date.now(),
          });

          const byId = new Map<string, PokemonInstance>();
          if (res.updatedAttacker) {
            byId.set(res.updatedAttacker.instanceId, res.updatedAttacker);
          }
          for (const target of res.updatedTargets) {
            byId.set(target.instanceId, target);
          }

          if (byId.size === 0) {
            return { arena: res.nextArena };
          }

          return {
            arena: res.nextArena,
            team: state.team.map((p) => byId.get(p.instanceId) ?? p),
            wildRoster: state.wildRoster.map((p) => byId.get(p.instanceId) ?? p),
            npcRoster: state.npcRoster.map((npc) => ({
              ...npc,
              team: npc.team.map((p) => byId.get(p.instanceId) ?? p),
            })),
          };
        }),

      deployMultiKoReplacements: (payload) =>
        set((state) => {
          const res = applyMultiKoReplacementsInArena(state.arena, payload);
          const byId = new Map<string, PokemonInstance>();
          for (const mon of res.updatedPokemons) {
            byId.set(mon.instanceId, mon);
          }
          if (byId.size === 0) {
            return { arena: res.nextArena };
          }
          return {
            arena: res.nextArena,
            team: state.team.map((p) => byId.get(p.instanceId) ?? p),
            wildRoster: state.wildRoster.map((p) => byId.get(p.instanceId) ?? p),
            npcRoster: state.npcRoster.map((npc) => ({
              ...npc,
              team: npc.team.map((p) => byId.get(p.instanceId) ?? p),
            })),
          };
        }),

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

      commitCombatHitResolution: (payload) => {
        let defenderEmergencyPivotPokemonId: string | undefined;
        set((state) => {
          const resolved = resolveCombatHitResolutionState({
            arena: state.arena,
            weather: state.weather,
            payload,
          });
          defenderEmergencyPivotPokemonId =
            resolved.defenderEmergencyPivotPokemonId;

          const updatedList: PokemonInstance[] = [
            ...(resolved.attackerPokemon ? [resolved.attackerPokemon] : []),
            ...(resolved.defenderPokemon ? [resolved.defenderPokemon] : []),
            ...(payload.extraUpdatedPokemons ?? []),
          ];
          const byId = new Map(
            updatedList.map((p) => [p.instanceId, normalizePokemonInstance(p)]),
          );
          const faintedIds = new Set(
            updatedList
              .filter((p) => p.currentHp <= 0)
              .map((p) => p.instanceId),
          );
          const applyIfMatched = (p: PokemonInstance): PokemonInstance => {
            const candidate = byId.get(p.instanceId) ?? p;
            if (
              faintedIds.size > 0 &&
              candidate.batonPassBoostLockRecipientId &&
              faintedIds.has(candidate.batonPassBoostLockRecipientId)
            ) {
              const unlocked: PokemonInstance = { ...candidate };
              delete unlocked.batonPassBoostLockRecipientId;
              return unlocked;
            }
            return candidate;
          };

          const nextTeam = state.team.map(applyIfMatched);
          const nextWildRoster = state.wildRoster.map(applyIfMatched);
          const nextNpcRoster = state.npcRoster.map((npc) => ({
            ...npc,
            team: npc.team.map(applyIfMatched),
          }));

          return {
            team: nextTeam,
            wildRoster: nextWildRoster,
            npcRoster: nextNpcRoster,
            ...(payload.weather !== undefined ||
            resolved.nextWeather !== state.weather
              ? { weather: resolved.nextWeather }
              : {}),
            arena: resolved.nextArena,
          };
        });
        return defenderEmergencyPivotPokemonId
          ? { defenderEmergencyPivotPokemonId }
          : {};
      },

      commitLocalEndRound: (payload) => {
        let result: { nextArena: ArenaState; nextWeather: WeatherId } = {
          nextArena: get().arena,
          nextWeather: get().weather,
        };
        set((state) => {
          const resolved = resolveEndRoundCommitState({
            arena: state.arena,
            weather: state.weather,
            payload,
          });
          result = resolved;

          const byId = new Map(
            (payload.updatedPokemons ?? []).map((p) => [
              p.instanceId,
              normalizePokemonInstance(p),
            ]),
          );
          const applyIfMatched = (p: PokemonInstance): PokemonInstance =>
            byId.get(p.instanceId) ?? p;

          const nextTeam =
            byId.size > 0 ? state.team.map(applyIfMatched) : state.team;
          const nextWildRoster =
            byId.size > 0
              ? state.wildRoster.map(applyIfMatched)
              : state.wildRoster;
          const nextNpcRoster =
            byId.size > 0
              ? state.npcRoster.map((npc) => ({
                  ...npc,
                  team: npc.team.map(applyIfMatched),
                }))
              : state.npcRoster;

          return {
            team: nextTeam,
            wildRoster: nextWildRoster,
            npcRoster: nextNpcRoster,
            ...(payload.weather !== undefined ||
            resolved.nextWeather !== state.weather
              ? { weather: resolved.nextWeather }
              : {}),
            arena: resolved.nextArena,
          };
        });
        return result;
      },

      enqueueEntryAbilityPrompts: (prompts) =>
        set((state) => ({
          arena: {
            ...state.arena,
            pendingEntryAbilities: enqueueEntryAbilityPromptsHelper(
              state.arena.pendingEntryAbilities,
              prompts,
            ),
          },
        })),

      dismissEntryAbilityPrompt: (promptId) =>
        set((state) => ({
          arena: {
            ...state.arena,
            pendingEntryAbilities: dismissEntryAbilityPromptInList(
              state.arena.pendingEntryAbilities,
              promptId,
            ),
          },
        })),

      applyEntryAbilityPrompt: (promptId, options) => {
        let didApply = false;
        set((state) => {
          const prompt = (state.arena.pendingEntryAbilities ?? []).find(
            (p) => p.id === promptId,
          );
          let resolvedOptions: ApplyEntryAbilityOptions = { ...(options ?? {}) };
          if (prompt) {
            const allPool = [
              ...state.team,
              ...state.wildRoster,
              ...state.npcRoster.flatMap((n) => n.team),
            ];
            const isActorAttacker =
              prompt.side === 'attacker' || prompt.side === 'player';
            const actorId = isActorAttacker
              ? state.arena.attackerId
              : state.arena.defenderId;
            const targetId = isActorAttacker
              ? state.arena.defenderId
              : state.arena.attackerId;
            if (!resolvedOptions.actorPokemon && actorId) {
              const actor = allPool.find((p) => p.instanceId === actorId);
              if (actor) resolvedOptions.actorPokemon = actor;
            }
            if (!resolvedOptions.opponentPokemon && targetId) {
              const opp = allPool.find((p) => p.instanceId === targetId);
              if (opp) resolvedOptions.opponentPokemon = opp;
            }
            if (
              prompt.effectKind === 'intimidate' &&
              resolvedOptions.isTargetImmuneToIntimidate === undefined &&
              resolvedOptions.defenderAbilityIds === undefined &&
              resolvedOptions.opponentPokemon
            ) {
              resolvedOptions.defenderAbilityIds = [
                resolvedOptions.opponentPokemon.volatileAbilityId ||
                  resolvedOptions.opponentPokemon.abilityId,
              ];
            }
          }
          const res = applyEntryAbilityPromptInArena({
            arena: state.arena,
            weather: state.weather,
            promptId,
            options: resolvedOptions,
          });
          didApply = res.applied;
          if (!res.applied) return {};

          const updatedList: PokemonInstance[] = [];
          if (
            res.updatedActorPokemon &&
            res.updatedActorPokemon !== resolvedOptions.actorPokemon
          ) {
            updatedList.push(res.updatedActorPokemon);
          }
          if (
            res.updatedOpponentPokemon &&
            res.updatedOpponentPokemon !== resolvedOptions.opponentPokemon
          ) {
            updatedList.push(res.updatedOpponentPokemon);
          }
          if (updatedList.length === 0) {
            return {
              weather: res.nextWeather,
              arena: res.nextArena,
            };
          }
          const byId = new Map(
            updatedList.map((p) => [p.instanceId, normalizePokemonInstance(p)]),
          );
          const applyIfMatched = (p: PokemonInstance) =>
            byId.get(p.instanceId) ?? p;

          return {
            team: state.team.map(applyIfMatched),
            wildRoster: state.wildRoster.map(applyIfMatched),
            npcRoster: state.npcRoster.map((npc) => ({
              ...npc,
              team: npc.team.map(applyIfMatched),
            })),
            weather: res.nextWeather,
            arena: res.nextArena,
          };
        });
        return didApply;
      },

      applyVitaminOnPokemon: (payload) => {
        const state = get();
        const pokemon = state.team.find(
          (p) => p.instanceId === payload.pokemonId,
        );
        if (!pokemon) {
          return { ok: false, messageIt: 'Pokémon non trovato in squadra.' };
        }
        const res = applyVitaminToPokemon(
          normalizeTrainer(state.trainer),
          pokemon,
          payload.species,
          payload.item,
          state.defenseMode,
          {
            consumeFromBag: payload.consumeFromBag ?? true,
            allowMasterOverride: payload.allowMasterOverride ?? false,
            targetAttribute: payload.targetAttribute,
          },
        );
        if (!res.ok) {
          return { ok: false, messageIt: res.messageIt };
        }
        set((prev) => ({
          trainer: {
            ...normalizeTrainer(res.updatedTrainer),
            pcBox: prev.box,
          },
          team: prev.team.map((p) =>
            p.instanceId === payload.pokemonId ? res.updatedPokemon : p,
          ),
          arena: {
            ...prev.arena,
            combatLog: [
              {
                id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                round: prev.arena.round,
                kind: 'info' as const,
                text: `💊 ${res.messageIt}`,
                timestamp: new Date().toLocaleTimeString('it-IT', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                }),
              },
              ...(prev.arena.combatLog ?? []),
            ].slice(0, 40),
          },
        }));
        return {
          ok: true,
          messageIt: res.messageIt,
          updatedPokemon: res.updatedPokemon,
        };
      },

      evolveTeamPokemon: (payload) => {
        const state = get();
        const pokemon = state.team.find(
          (p) => p.instanceId === payload.pokemonId,
        );
        if (!pokemon) {
          return { ok: false, messageIt: 'Pokémon non trovato in squadra.' };
        }
        const evo = evolvePokemon(
          pokemon,
          payload.oldSpecies,
          payload.newSpecies,
          state.defenseMode,
          {
            tpCost: payload.tpCost,
            freeRetrain: payload.freeRetrain,
            keepNickname: payload.keepNickname,
          },
        );
        let nextPokemon: PokemonInstance = evo.updatedPokemon;
        if (payload.consumeHeldItem && nextPokemon.heldItem) {
          nextPokemon = { ...nextPokemon, heldItem: undefined };
        }
        const prevTrainer = normalizeTrainer(state.trainer);
        const nextInventory = { ...(prevTrainer.inventory ?? {}) };
        if (payload.consumeInventoryItemId) {
          const curCount = nextInventory[payload.consumeInventoryItemId] ?? 0;
          if (curCount > 1) {
            nextInventory[payload.consumeInventoryItemId] = curCount - 1;
          } else {
            delete nextInventory[payload.consumeInventoryItemId];
          }
        }
        const consumedNote = payload.consumeHeldItem
          ? ' (strumento tenuto consumato)'
          : payload.consumeInventoryItemId
            ? ` (consumato ${payload.consumeInventoryItemId} dallo Zaino)`
            : '';
        const messageIt = `${pokemon.nickname} si è evoluto in ${payload.newSpecies.name}!${consumedNote}`;
        const nextPokedex = markSpeciesCaught(
          prevTrainer.pokedex,
          payload.newSpecies.id,
        );
        set((prev) => ({
          trainer: {
            ...(payload.consumeInventoryItemId
              ? {
                  ...normalizeTrainer({
                    ...prevTrainer,
                    inventory: nextInventory,
                  }),
                  pcBox: prev.box,
                }
              : prev.trainer),
            pokedex: nextPokedex,
          },
          team: prev.team.map((p) =>
            p.instanceId === payload.pokemonId ? nextPokemon : p,
          ),
          arena: {
            ...prev.arena,
            combatLog: [
              {
                id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                round: prev.arena.round,
                kind: 'info' as const,
                text: `✨ ${messageIt}`,
                timestamp: new Date().toLocaleTimeString('it-IT', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                }),
              },
              ...(prev.arena.combatLog ?? []),
            ].slice(0, 40),
          },
        }));
        return {
          ok: true,
          messageIt,
          updatedPokemon: nextPokemon,
        };
      },

      deployNpcReplacement: (payload) => {
        const state = get();
        const npcTrainer = state.npcRoster.find(
          (n) => n.id === payload.npcTrainerId,
        );
        if (!npcTrainer) {
          return { ok: false, reason: 'Allenatore PNG non trovato.' };
        }
        const member = npcTrainer.team.find(
          (p) => p.instanceId === payload.nextPokemonId,
        );
        if (!member) {
          return {
            ok: false,
            reason: 'Pokémon non trovato nella squadra dell’Allenatore PNG.',
          };
        }

        const nextPokemon = normalizePokemonInstance(
          payload.updatedNextPokemon ?? cleanPokemonAfterBattle(member),
        );

        set((prev) => {
          const outgoingId = payload.replacedCombatantRefId;
          const applyIfMatched = (p: PokemonInstance) => {
            if (p.instanceId === nextPokemon.instanceId) return nextPokemon;
            if (outgoingId && p.instanceId === outgoingId) {
              return cleanPokemonOnSwitchOut(p);
            }
            return p;
          };

          const nextTeam = prev.team.map(applyIfMatched);
          const nextWildRoster = prev.wildRoster.map(applyIfMatched);
          const nextNpcRoster = prev.npcRoster.map((npc) => ({
            ...npc,
            team: npc.team.map(applyIfMatched),
          }));

          const baseArena: ArenaState = {
            ...prev.arena,
            ...(payload.arenaPatch ?? {}),
            activeNpcTrainerId: payload.npcTrainerId,
            ...(payload.slot === 'attacker'
              ? {
                  attackerId: nextPokemon.instanceId,
                  attackerModifiers: {},
                  attackerModifierChannels: {},
                  attackerActionNumber: 1,
                }
              : {
                  defenderId: nextPokemon.instanceId,
                  defenderModifiers: {},
                  defenderModifierChannels: {},
                  defenderActionNumber: 1,
                }),
          };

          let nextTracker = normalizeTurnTracker(
            baseArena.turnTracker,
            baseArena.round,
          );
          if (nextTracker.active || payload.newTurnEntry) {
            const entries = [...nextTracker.entries];
            const replaceIdx = payload.replacedCombatantRefId
              ? entries.findIndex(
                  (e) => e.refId === payload.replacedCombatantRefId,
                )
              : -1;
            if (payload.newTurnEntry) {
              if (replaceIdx >= 0) {
                entries[replaceIdx] = payload.newTurnEntry;
                if (
                  nextTracker.activeTurnRefId === payload.replacedCombatantRefId
                ) {
                  nextTracker = {
                    ...nextTracker,
                    activeTurnRefId: payload.newTurnEntry.refId,
                  };
                }
              } else {
                const existingIdx = entries.findIndex(
                  (e) => e.refId === payload.newTurnEntry!.refId,
                );
                if (existingIdx >= 0) {
                  entries[existingIdx] = payload.newTurnEntry;
                } else {
                  entries.push(payload.newTurnEntry);
                }
              }
              nextTracker = { ...nextTracker, entries };
            } else if (replaceIdx >= 0) {
              entries[replaceIdx] = {
                ...entries[replaceIdx],
                refId: nextPokemon.instanceId,
                displayName: nextPokemon.nickname,
                entityKind: 'pokemon',
              };
              nextTracker = {
                ...nextTracker,
                entries,
                activeTurnRefId:
                  nextTracker.activeTurnRefId === payload.replacedCombatantRefId
                    ? nextPokemon.instanceId
                    : nextTracker.activeTurnRefId,
              };
            }
          }

          const nextQueue = payload.entryAbilityPrompt
            ? enqueueEntryAbilityPromptsHelper(
                baseArena.pendingEntryAbilities,
                payload.entryAbilityPrompt,
              )
            : normalizePendingEntryAbilities(baseArena.pendingEntryAbilities);

          const defaultLog: CombatLogEntry = {
            id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toLocaleTimeString('it-IT', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }),
            round: baseArena.round,
            kind: 'info',
            text: `🔄 ${npcTrainer.name} manda in campo ${nextPokemon.nickname}!`,
          };
          const incomingLogs =
            payload.logEntries && payload.logEntries.length > 0
              ? payload.logEntries
              : [defaultLog];

          return {
            team: nextTeam,
            wildRoster: nextWildRoster,
            npcRoster: nextNpcRoster,
            arena: normalizeArenaState({
              ...baseArena,
              battleStatus: 'active',
              turnTracker: nextTracker,
              pendingEntryAbilities: nextQueue,
              combatLog: [
                ...incomingLogs,
                ...(baseArena.combatLog ?? []),
              ].slice(0, 40),
            }),
          };
        });

        return { ok: true };
      },

      completeBattleWithRewards: (payload) =>
        set((state) => {
          const moneyDelta = Math.trunc(payload.moneyDelta ?? 0);
          const tpDelta = Math.trunc(payload.trainingPointsDelta ?? 0);
          const hasExplicitParticipants = Array.isArray(
            payload.participantPokemonIds,
          );
          const participantSet = new Set(
            (payload.participantPokemonIds ?? []).filter(Boolean),
          );

          const nextTrainer =
            payload.grantRewards && moneyDelta !== 0
              ? {
                  ...state.trainer,
                  money: Math.max(0, (state.trainer.money ?? 0) + moneyDelta),
                }
              : state.trainer;

          const nextTeam = state.team.map((pkmn) => {
            let updated = pkmn;
            if (
              payload.grantRewards &&
              tpDelta !== 0 &&
              (!hasExplicitParticipants || participantSet.has(pkmn.instanceId))
            ) {
              updated = {
                ...updated,
                trainingPoints: Math.max(
                  0,
                  (updated.trainingPoints ?? 0) + tpDelta,
                ),
              };
            }
            if (payload.cleanArena) {
              updated = cleanPokemonAfterBattle(updated);
            }
            return updated;
          });

          const nextWildRoster = payload.cleanArena
            ? state.wildRoster.map(cleanPokemonAfterBattle)
            : state.wildRoster;
          const nextNpcRoster = payload.cleanArena
            ? state.npcRoster.map((npc) => ({
                ...npc,
                team: npc.team.map(cleanPokemonAfterBattle),
              }))
            : state.npcRoster;

          let nextArena = state.arena;
          let nextWeather = state.weather;
          if (payload.cleanArena) {
            nextWeather = 'none';
            nextArena = {
              ...nextArena,
              battleStatus: 'idle',
              attackerId: null,
              defenderId: null,
              round: 1,
              attackerActionNumber: 1,
              defenderActionNumber: 1,
              attackerModifiers: {},
              defenderModifiers: {},
              attackerModifierChannels: {},
              defenderModifierChannels: {},
              modifiersByRefId: {},
              modifierChannelsByRefId: {},
              battlefield: createClearedBattlefield(),
              turnTracker: createDefaultTurnTracker(1),
              pendingReaction: null,
              pendingReactions: [],
              pendingEntryAbilities: [],
              activeNpcTrainerId: null,
            };
          }

          const rewardParts: string[] = [];
          if (payload.grantRewards) {
            if (moneyDelta !== 0) {
              rewardParts.push(
                `₽${moneyDelta > 0 ? `+${moneyDelta}` : moneyDelta}`,
              );
            }
            if (tpDelta !== 0) {
              rewardParts.push(`${tpDelta > 0 ? `+${tpDelta}` : tpDelta} PA`);
            }
            if (payload.grantVictory) rewardParts.push('+1 Vittoria');
          }
          const summaryText =
            payload.logMessage?.trim() ||
            `🏁 Fine lotta${rewardParts.length > 0 ? ` — Ricompense: ${rewardParts.join(', ')}` : ''}${payload.cleanArena ? ' (Arena ripulita)' : ''}.`;
          const logEntry: CombatLogEntry = {
            id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toLocaleTimeString('it-IT', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            }),
            round: nextArena.round,
            kind: 'round',
            text: summaryText,
          };

          return {
            trainer: nextTrainer,
            team: nextTeam,
            wildRoster: nextWildRoster,
            npcRoster: nextNpcRoster,
            weather: nextWeather,
            arena: {
              ...nextArena,
              combatLog: [logEntry, ...(nextArena.combatLog ?? [])].slice(0, 40),
            },
          };
        }),

      appendCombatLog: (kind, text) =>
        set((state) => {
          const entry: CombatLogEntry = {
            id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            timestamp: new Date().toLocaleTimeString('it-IT', {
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
          mapState: state.liveBackup?.mapState
            ? normalizeRoomMapState(state.liveBackup.mapState)
            : state.mapState,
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
            ...(parsed.mapState !== undefined
              ? { mapState: normalizeRoomMapState(parsed.mapState) }
              : {}),
            arena: normalizeArenaState({
              ...state.arena,
              attackerId: importedTeam[0]?.instanceId ?? null,
              defenderId: importedWild[0]?.instanceId ?? null,
              round: 1,
              attackerActionNumber: 1,
              defenderActionNumber: 1,
              attackerModifiers: {},
              defenderModifiers: {},
              attackerModifierChannels: {},
              defenderModifierChannels: {},
              turnTracker: createDefaultTurnTracker(1),
              pendingReaction: null,
              pendingReactions: [],
              activeNpcTrainerId: null,
              pendingEntryAbilities: [],
            }),
          }));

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
          mapState: createDefaultRoomMapState(0),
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

      startLocalExtendedCheck: (input) => {
        const check = createExtendedCheck(input);
        set({ extendedCheck: check });
        return check;
      },

      submitLocalExtendedCheckContribution: (contribution) => {
        const current = get().extendedCheck;
        if (!current) return null;
        const next = addExtendedCheckContribution(current, contribution);
        set({ extendedCheck: next });
        return next;
      },

      advanceLocalExtendedCheckRound: () => {
        const current = get().extendedCheck;
        if (!current) return null;
        const next = advanceExtendedCheckRound(current);
        set({ extendedCheck: next });
        return next;
      },

      closeLocalExtendedCheck: (forcedStatus) => {
        const current = get().extendedCheck;
        if (!current) return null;
        const next = closeExtendedCheck(current, forcedStatus);
        set({ extendedCheck: next });
        return next;
      },

      clearLocalExtendedCheck: () => set({ extendedCheck: null }),

      runLocalManualNewDayTick: (payload) => {
        const state = get();
        const safeDays = Math.max(0, Math.floor(payload.options.days || 0));
        const res = executeManualNewDayTick({
          trainer: normalizeTrainer(state.trainer),
          team: state.team,
          pcBox: state.box,
          daycareIds: payload.daycareIds ?? [],
          speciesMap: payload.speciesMap,
          itemsMap: payload.itemsMap,
          defenseMode: state.defenseMode,
          options: payload.options,
        });
        set({
          sceneClock: {
            ...state.sceneClock,
            day: state.sceneClock.day + safeDays,
          },
          trainer: { ...res.trainer, pcBox: res.pcBox },
          team: res.team,
          box: res.pcBox,
          lastNewDayReport: res.report,
        });
        return res.report;
      },

      applyLocalPokemonCenterHeal: (options) => {
        const state = get();
        const res = applyPokemonCenterHeal({
          trainer: normalizeTrainer(state.trainer),
          team: state.team,
          pcBox: state.box,
          speciesMap: options.speciesMap,
          defenseMode: state.defenseMode,
          includePcBox: options.includePcBox,
          rechargeKeyStone: options.rechargeKeyStone,
        });
        set({
          trainer: { ...res.trainer, pcBox: res.pcBox },
          team: res.team,
          box: res.pcBox,
        });
        return { healedCount: res.healedCount, summaryIt: res.summaryIt };
      },

      applyLocalMedicineTreatment: (input) => {
        const state = get();
        const target = state.team.find((p) => p.instanceId === input.pokemonId);
        if (!target) {
          return { ok: false, summaryIt: 'Pokémon non trovato in squadra.' };
        }
        const trainer = normalizeTrainer(state.trainer);
        const res = applyMedicineTreatment({
          targetPokemon: target,
          targetMaxHp: input.targetMaxHp,
          successes: input.successes,
          mode: input.mode,
          consumedItemId: input.consumedItemId,
          trainerInventory: trainer.inventory,
          allowMasterOverride: input.allowMasterOverride,
        });
        if (res.ok) {
          set({
            team: state.team.map((p) =>
              p.instanceId === input.pokemonId ? res.updatedPokemon : p,
            ),
            trainer: {
              ...trainer,
              ...(res.updatedInventory ? { inventory: res.updatedInventory } : {}),
              pcBox: state.box,
            },
          });
        }
        return { ok: res.ok, summaryIt: res.summaryIt };
      },

      craftLocalRecipe: (recipeId, craftingSuccesses, allowMasterOverride) => {
        const state = get();
        const res = executeCraftingRecipe({
          trainer: normalizeTrainer(state.trainer),
          recipeId,
          craftingSuccesses,
          allowMasterOverride,
        });
        if (res.ok) {
          set({ trainer: { ...res.trainer, pcBox: state.box } });
        }
        return { ok: res.ok, summaryIt: res.summaryIt };
      },

      addLocalEgg: (input) => {
        const state = get();
        const egg = createPokemonEgg(input);
        const trainer = normalizeTrainer(state.trainer);
        set({
          trainer: {
            ...trainer,
            eggs: [...(trainer.eggs ?? []), egg],
            pcBox: state.box,
          },
        });
        return egg;
      },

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

      hatchLocalEgg: (eggId, species, movesMap) => {
        const state = get();
        const trainer = normalizeTrainer(state.trainer);
        const egg = (trainer.eggs ?? []).find((e) => e.id === eggId);
        if (!egg) return { ok: false, reason: 'Uovo non trovato.' };
        const hatched = buildHatchedPokemonFromEgg(egg, species, {
          defenseMode: state.defenseMode,
          movesMap,
        });
        const listRes = addCaughtOrObtainedPokemonToLists(
          state.team,
          state.box,
          hatched,
        );
        set({
          team: listRes.team,
          box: listRes.pcBox,
          trainer: {
            ...trainer,
            eggs: (trainer.eggs ?? []).filter((e) => e.id !== eggId),
            pcBox: listRes.pcBox,
            pokedex: markSpeciesCaught(trainer.pokedex, species.id),
          },
        });
        return {
          ok: true,
          destination: listRes.destination,
          hatchedPokemon: hatched,
        };
      },

      saveLocalCampaignJournal: (journal) => {
        const next: CampaignJournalState = {
          ...normalizeCampaignJournalState(journal),
          updatedAt: Date.now(),
        };
        set({ campaignJournal: next });
        return next;
      },

      mutateLocalMapState: (mutator) =>
        set((state) => {
          const prev = state.mapState
            ? normalizeRoomMapState(state.mapState)
            : createDefaultRoomMapState(Date.now());
          const next = normalizeRoomMapState({
            ...mutator(prev),
            updatedAt: Date.now(),
          });
          return { mapState: next };
        }),

      setLocalActiveContest: (contest) => {
        const next = contest ? { ...contest, updatedAt: Date.now() } : null;
        set({ activeContest: next });
        return next;
      },

      rollLocalContestIntro: (participantId, bonusDice, advancePhaseWhenAllDone) => {
        const contest = get().activeContest;
        if (!contest) return null;
        const res = rollContestIntroduction(contest, participantId, {
          bonusDice,
          advancePhaseWhenAllDone,
        });
        set({ activeContest: res.contest });
        return res.contest;
      },

      rollLocalContestAppeal: (input) => {
        const contest = get().activeContest;
        if (!contest) return null;
        const res = rollContestAppeal(contest, input);
        set({ activeContest: res.contest });
        return res.contest;
      },

      awardLocalContestRibbon: () => {
        const state = get();
        const contest = state.activeContest;
        if (!contest) return { ok: false };
        const ribbonName =
          contest.awardedRibbonName ||
          buildContestRibbonName(contest.title, contest.category, contest.rank);
        const res = awardTrainerRibbon(normalizeTrainer(state.trainer), ribbonName);
        set({
          trainer: { ...res.trainer, pcBox: state.box },
          activeContest: {
            ...contest,
            awardedRibbonName: ribbonName,
            ribbonAwarded: true,
            updatedAt: Date.now(),
          },
        });
        return { ok: true, ribbonName };
      },

      applyLocalBatonPassSwitch: (payload) => {
        const state = get();
        const findPoke = (id: string) =>
          state.team.find((p) => p.instanceId === id) ??
          state.wildRoster.find((p) => p.instanceId === id) ??
          state.npcRoster
            .flatMap((npc) => npc.team)
            .find((p) => p.instanceId === id);
        const outgoing = findPoke(payload.outgoingPokemonId);
        const incoming = findPoke(payload.incomingPokemonId);
        if (!outgoing || !incoming) return false;
        const res = applyBatonPassSwitchInArena({
          arena: state.arena,
          side: payload.side,
          outgoingPokemon: outgoing,
          incomingPokemon: incoming,
          incomingRefId: payload.incomingRefId,
          batonPassPayload: payload.batonPassPayload,
        });
        const replaceInList = (list: PokemonInstance[]) =>
          list.map((p) =>
            p.instanceId === res.updatedOutgoing.instanceId
              ? res.updatedOutgoing
              : p.instanceId === res.updatedIncoming.instanceId
                ? res.updatedIncoming
                : p,
          );
        set({
          arena: res.nextArena,
          team: replaceInList(state.team),
          wildRoster: replaceInList(state.wildRoster),
          npcRoster: state.npcRoster.map((npc) => ({
            ...npc,
            team: replaceInList(npc.team),
          })),
        });
        return true;
      },

      recordLocalBallFetch: (refId) =>
        set((state) => ({
          arena: recordBallFetchInArena(state.arena, refId),
        })),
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
          mapState: p.mapState
            ? normalizeRoomMapState(p.mapState)
            : createDefaultRoomMapState(0),
          arena: normalizeArenaState({
            ...current.arena,
            ...(isPlainRecord(p.arena) ? (p.arena as Partial<ArenaState>) : {}),
          }),
        };
      },
    },
  ),
);
