export type PokemonType =
  | 'Normal'
  | 'Bug'
  | 'Dark'
  | 'Dragon'
  | 'Electric'
  | 'Fairy'
  | 'Fight'
  | 'Fire'
  | 'Flying'
  | 'Ghost'
  | 'Grass'
  | 'Ground'
  | 'Ice'
  | 'Poison'
  | 'Psychic'
  | 'Rock'
  | 'Steel'
  | 'Water';

export type RankId =
  | 'starter'
  | 'rookie'
  | 'standard'
  | 'advanced'
  | 'expert'
  | 'ace'
  | 'master'
  | 'champion';

export type DefenseRuleMode = 'videogame' | 'tabletop';

export type ArenaBattleStatus = 'idle' | 'active';

export type PhysicalAttributeKey =
  | 'strength'
  | 'dexterity'
  | 'vitality'
  | 'special'
  | 'insight';

export type SocialAttributeKey =
  | 'tough'
  | 'cool'
  | 'beauty'
  | 'cute'
  | 'clever';

export type AttributeOrTraitKey = PhysicalAttributeKey | SocialAttributeKey | 'will';

export type PokemonSkillKey =
  | 'brawl'
  | 'channel'
  | 'clash'
  | 'evasion'
  | 'alert'
  | 'athletic'
  | 'nature'
  | 'stealth'
  | 'charm'
  | 'etiquette'
  | 'intimidate'
  | 'perform';

export type TrainerSkillKey =
  | 'brawl'
  | 'throw'
  | 'weapons'
  | 'evasion'
  | 'alert'
  | 'athletic'
  | 'nature'
  | 'stealth'
  | 'empathy'
  | 'etiquette'
  | 'intimidate'
  | 'perform'
  | 'crafts'
  | 'lore'
  | 'medicine'
  | 'science';

export type SkillKey = PokemonSkillKey | TrainerSkillKey;

export type StatusAilmentId =
  | 'burn1'
  | 'burn2'
  | 'burn3'
  | 'paralysis'
  | 'poison'
  | 'badlyPoisoned'
  | 'sleep'
  | 'confusion'
  | 'frozen'
  | 'infatuation'
  | 'disabled';

export interface ActiveStatus {
  id: StatusAilmentId;
  roundsElapsed: number;
  treatmentSuccesses: number;
  iceBlockHp?: number;
  disabledMoveId?: string;
  fromRest?: boolean;
}

export type PokeBallId =
  | 'poke-ball'
  | 'great-ball'
  | 'ultra-ball'
  | 'dusk-ball'
  | 'fast-ball'
  | 'heavy-ball'
  | 'quick-ball'
  | 'luxury-ball'
  | 'net-ball'
  | 'dive-ball'
  | 'timer-ball'
  | 'heal-ball'
  | 'repeat-ball'
  | 'premier-ball'
  | 'nest-ball'
  | 'safari-ball'
  | 'dynamax-ball'
  | 'master-ball';

export interface StatModifiers {
  strength?: number;
  dexterity?: number;
  special?: number;
  defense?: number;
  spDefense?: number;
  accuracy?: number;
}

export interface StatModifierChannels {
  buff: number;
  debuff: number;
}

export type DetailedStatModifiers = Partial<
  Record<keyof StatModifiers, StatModifierChannels>
>;

export type WildArchetype = 'balanced' | 'physical' | 'special' | 'fast' | 'tank';

export type WeatherId =
  | 'none'
  | 'sunny'
  | 'rain'
  | 'sandstorm'
  | 'hail'
  | 'snow'
  | 'harsh-sunlight'
  | 'heavy-rain'
  | 'strong-winds';

export type TerrainId = 'none' | 'grassy' | 'electric' | 'psychic' | 'misty';

export type EntryHazardId =
  | 'stealth-rock'
  | 'spikes'
  | 'toxic-spikes'
  | 'sticky-web';

export type ScreenId = 'reflect' | 'light-screen' | 'aurora-veil';

export type TransformationKind =
  | 'none'
  | 'mega'
  | 'dynamax'
  | 'gigamax'
  | 'terastallize';

export type MorphosynchroLevel = 1 | 2 | 3 | 4 | 5;

export interface MegaBaseSnapshot {
  currentHp: number;
  currentWill: number;
  statuses: ActiveStatus[];
  lethalDamage: number;
  lethalDamageStabilized: boolean;
  isSeeded?: boolean;
  isCursed?: boolean;
  isInfatuated?: boolean;
  flinched?: boolean;
  trappedRounds?: number;
  tauntedRounds?: number;
  encoreRounds?: number;
  perishSongRounds?: number;
}

export interface ActiveTransformation {
  kind: TransformationKind;
  roundsRemaining?: number;
  teraType?: PokemonType;
  teraFirstMoveUsed?: boolean;
  zMoveUsed?: boolean;
  dynamaxHpBonus?: number;
  maxMoveUsedThisRound?: boolean;
  synchroUsed?: boolean;
  synchroLevelsUsed?: MorphosynchroLevel[];
  synchroChoices?: Partial<Record<1 | 2 | 3 | 4, string>>;
  megaBaseSnapshot?: MegaBaseSnapshot;
}

export type CoverLevel = 'none' | 'quarter' | 'half' | 'threeQuarters' | 'full';

export type EnvChallengeId =
  | 'none'
  | 'enchanted-flowers'
  | 'sewer'
  | 'dense-jungle'
  | 'elevated-platforms'
  | 'sprinklers'
  | 'fog-darkness'
  | 'mud'
  | 'underwater'
  | 'on-fire'
  | 'electric-discharges'
  | 'pokemon-graveyard'
  | 'minefield'
  | 'healing-zones'
  | 'shattered-world'
  | 'final-destination';

export interface MasterBattleOptions {
  allowFreeTransformations?: boolean;
  dynamaxSpotActive?: boolean;
  hideMoveEffectiveness?: boolean;
  freePokeballs?: boolean;
  lockManualPokedexAdd?: boolean;
}

export type BattleFormat = '1v1' | '2v2' | 'horde';

export type BattleSide = 'ally' | 'foe';

export type TargetRedirectionKind = 'follow_me' | 'rage_powder' | 'bodyguard';

export interface TargetRedirectionEffect {
  refId: string;
  side: BattleSide;
  kind: TargetRedirectionKind;
  sourceLabel: string;
  protectedRefId?: string;
  round: number;
}

export interface BattlefieldState extends MasterBattleOptions {
  terrain: TerrainId;
  attackerHazards: EntryHazardId[];
  defenderHazards: EntryHazardId[];
  attackerScreens: ScreenId[];
  defenderScreens: ScreenId[];
  attackerChargingMoveId?: string | null;
  defenderChargingMoveId?: string | null;
  attackerMustRecharge?: boolean;
  defenderMustRecharge?: boolean;
  attackerTransform?: ActiveTransformation;
  defenderTransform?: ActiveTransformation;
  attackerCover?: CoverLevel;
  defenderCover?: CoverLevel;
  envChallenge?: EnvChallengeId;
  extraAttackerIds?: string[];
  extraDefenderIds?: string[];
  attackerTailwindRounds?: number;
  defenderTailwindRounds?: number;
  battleFormat?: BattleFormat;
  allySideIds?: string[];
  foeSideIds?: string[];
  selectedTargetIds?: string[];
  activeRedirections?: TargetRedirectionEffect[];
  ballFetchTriggeredByRefIds?: string[];
  transformsByRefId?: Record<string, ActiveTransformation | null>;
  mustRechargeByRefId?: Record<string, boolean>;
  dynamaxUsedInBattle?: boolean;
  dynamaxUsedByTrainerId?: Record<string, boolean>;
  teraUsedInBattle?: boolean;
  teraUsedByTrainerId?: Record<string, boolean>;
  zMoveUsedInBattle?: boolean;
  zMoveUsedByTrainerId?: Record<string, boolean>;
  trickRoomActive?: boolean;
  weatherRoundsLeft?: number;
  extremeWeatherOwnerId?: string | null;
  terrainRoundsLeft?: number;
  grassyTerrainOwnerSide?: 'attacker' | 'defender';
  screenRoundsLeft?: {
    attacker?: Partial<Record<ScreenId, number>>;
    defender?: Partial<Record<ScreenId, number>>;
  };
}

export type TimeOfDayId = 'day' | 'night';

export type SceneEnvironmentId = 'open' | 'cave' | 'water';

export interface SceneClock {
  day: number;
  timeOfDay: TimeOfDayId;
  environment: SceneEnvironmentId;
  sceneCount: number;
}

export type GroupRestMode = 'camp' | 'pokecenter';



export type MasterRequestSubject = 'trainer' | 'pokemon';

export type MasterRequestTargets = string[] | 'all';

export type ArenaReactionKind = 'dodge' | 'clash' | 'reaction' | 'arena_action';

export type MasterItemOrRestKind = 'item' | 'heal' | 'rest';

export type MasterSwitchKind = 'switch' | 'deploy';

interface MasterActionRequestBase {
  id: string;
  createdAt: number;
  targetPlayerIds: MasterRequestTargets;
  subject: MasterRequestSubject;
  /** Breve nota mostrata nel log. */
  reason: string;
  /** Id dei giocatori che hanno già completato la richiesta. */
  completedBy: string[];
}

export interface MasterSkillCheckRequest extends MasterActionRequestBase {
  kind: 'skill_check';
  attribute?: AttributeOrTraitKey;
  skill?: SkillKey;
  presetId?: string;
  modifier?: number;
  /** Prova contrapposta (es. contro un valore/avversario). */
  opposed?: boolean;
  opposedLabel?: string;
}

export interface MasterArenaReactionRequest extends MasterActionRequestBase {
  kind: 'arena_reaction';
  reaction: ArenaReactionKind;
}

export interface MasterItemOrRestRequest extends MasterActionRequestBase {
  kind: 'item_or_rest';
  action: MasterItemOrRestKind;
  itemId?: string;
}

export interface MasterSwitchPokemonRequest extends MasterActionRequestBase {
  kind: 'switch_pokemon';
  action: MasterSwitchKind;
}

export type MasterActionRequest =
  | MasterSkillCheckRequest
  | MasterArenaReactionRequest
  | MasterItemOrRestRequest
  | MasterSwitchPokemonRequest;

/** Input per creare una richiesta: id/createdAt/completedBy sono generati. */
export type MasterActionRequestInput = MasterActionRequest extends infer R
  ? R extends MasterActionRequestBase
    ? Omit<R, 'id' | 'createdAt' | 'completedBy'>
    : never
  : never;

export type CombatantTurnSide = 'players' | 'foes';

export interface CombatantTurnEntry {
  refId: string;
  ownerId?: string;
  displayName: string;
  side: CombatantTurnSide;
  baseInitiative: number;
  initiativeDie: number;
  initiativeTotal: number;
  actionsUsed: number;
  switchesUsedThisRound?: number;
  turnCompleted: boolean;
  delayed?: boolean;
  awaitingNextRoundInitiative?: boolean;
  initiativeTieBreaker?: number;
  entityKind?: 'pokemon' | 'trainer';
  trainerId?: string;
}

export interface TurnTrackerState {
  active: boolean;
  freeplayPaused: boolean;
  round: number;
  activeTurnRefId: string | null;
  entries: CombatantTurnEntry[];
}

export type PendingReactionChoice =
  | 'dodge'
  | 'clash'
  | 'reaction_move'
  | 'take_hit'
  | 'shield'
  | 'auto_immune';

export interface PendingReactionPrompt {
  id: string;
  attackerRefId: string;
  attackerName: string;
  defenderRefId: string;
  defenderOwnerId?: string;
  defenderName: string;
  moveId: string;
  moveName: string;
  accuracySuccesses: number;
  isNeverMiss?: boolean;
  isZMove?: boolean;
  status: 'pending' | 'resolved' | 'dismissed';
  resolvedChoice?: PendingReactionChoice;
  resolvedSummary?: string;
  createdAt: number;
  batchId?: string;
  moveTarget?: import('./data').MoveTarget;
  targetIndex?: number;
  reactionChoice?: PendingReactionChoice | null;
  reactionSuccesses?: number;
  reactionNegatedHit?: boolean;
  reactionDamageReduction?: number;
  clashDamageToAttacker?: number;
  reactionSummary?: string;
  redirectedFromRefId?: string;
}

export type OutOfRangeZone = 'sky' | 'underground' | 'underwater' | 'shadow';

export type WeatherType = WeatherId;
export type TerrainType = TerrainId;

export interface OneTapHitChecklist {
  applyDamageAndRecoil: boolean;
  applyMoveEffectsAndChance: boolean;
  applyFieldDrainAndPivot: boolean;
  spendWillPoint: boolean;
  applyContactAndBerries: boolean;
}

export const DEFAULT_ONE_TAP_HIT_CHECKLIST: OneTapHitChecklist = {
  applyDamageAndRecoil: true,
  applyMoveEffectsAndChance: true,
  applyFieldDrainAndPivot: true,
  spendWillPoint: true,
  applyContactAndBerries: true,
};

export interface PendingEntryAbilityPrompt {
  id: string;
  combatantRefId: string;
  pokemonId: string;
  pokemonName: string;
  side: 'attacker' | 'defender' | 'player' | 'foe';
  abilityId: string;
  abilityNameIt: string;
  effectKind:
    | 'weather'
    | 'terrain'
    | 'intimidate'
    | 'download'
    | 'intrepid-sword'
    | 'dauntless-shield'
    | 'pressure'
    | 'frisk'
    | 'trace'
    | 'imposter'
    | 'orichalcum-pulse'
    | 'hadron-engine';
  summaryIt: string;
  weather?: WeatherType;
  weatherRounds?: number;
  terrain?: TerrainType;
  terrainRounds?: number;
  statBoost?: Partial<StatModifiers>;
  copiedAbilityId?: string;
  revealedItemId?: string;
  infoOnly?: boolean;
  targetRefId?: string;
  targetRefIds?: string[];
}

export interface BattleVictorySummary {
  encounterKind: 'wild' | 'npc';
  npcTrainerId?: string;
  npcTrainerName?: string;
  npcRank?: RankId;
  suggestedMoney: number;
  suggestedTrainingPoints: number;
  grantVictory: boolean;
  participantPokemonIds: string[];
}

// ---------------------------------------------------------------------------
// v3.0.0 Blocco 3.0-B: Prove Estese, Diario Campagna, Tick Giornaliero & Gare
// ---------------------------------------------------------------------------

export interface ExtendedCheckContribution {
  id: string;
  playerId: string;
  playerName: string;
  actorName: string;
  successes: number;
  diceRolled: number;
  round: number;
  note?: string;
  timestamp: number;
}

export interface ExtendedCheckState {
  id: string;
  title: string;
  description?: string;
  suggestedAttribute?: string;
  suggestedSkill?: string;
  targetSuccesses: number;
  currentSuccesses: number;
  maxRounds?: number;
  currentRound: number;
  status: 'active' | 'succeeded' | 'failed';
  contributions: ExtendedCheckContribution[];
  createdAt: number;
  closedAt?: number;
}

export interface CampaignObjective {
  id: string;
  text: string;
  completed: boolean;
}

export interface CampaignJournalEntry {
  id: string;
  title: string;
  body: string;
  category: 'note' | 'recap' | 'npc' | 'location' | 'quest';
  updatedAt: number;
}

export interface CampaignJournalState {
  pinnedSummary: string;
  objectives: CampaignObjective[];
  entries: CampaignJournalEntry[];
  updatedAt: number;
}

export interface ManualNewDayOptions {
  days: number;
  applyLongRest: boolean;
  rechargeKeyStone: boolean;
  advanceDaycare: boolean;
  healLethalDamage: boolean;
  consumeRations: boolean;
  advanceEggs: boolean;
  triggerHoneyGather: boolean;
  triggerRegenerator: boolean;
  triggerPickup: boolean;
  masterFullRecovery?: boolean;
}

export const DEFAULT_MANUAL_NEW_DAY_OPTIONS: ManualNewDayOptions = {
  days: 1,
  applyLongRest: true,
  rechargeKeyStone: true,
  advanceDaycare: true,
  healLethalDamage: true,
  consumeRations: true,
  advanceEggs: true,
  triggerHoneyGather: true,
  triggerRegenerator: true,
  triggerPickup: true,
};

export interface ExpiredVitaminSummary {
  pokemonId: string;
  pokemonName: string;
  itemId: string;
  target: string;
}

export interface ManualNewDayTrainerOutcome {
  trainerName: string;
  restApplied: boolean;
  keyStoneRecharged: boolean;
  rationsConsumed: number;
  lethalHealedCount: number;
  honeyGatherPokedollars: number;
  pickupFinds: Array<{ pokemonId: string; pokemonName: string; itemId: string; quantity: number }>;
  daycarePaByPokemonId: Record<string, number>;
  readyToHatchEggIds: string[];
  regeneratorHealedByPokemonId: Record<string, number>;
  expiredVitamins?: ExpiredVitaminSummary[];
  healLocksClearedCount?: number;
  warningsIt: string[];
}

export interface ManualNewDayReport {
  daysAdvanced: number;
  summaryLinesIt: string[];
  readyToHatchEggIds: string[];
  pickupFinds: Array<{ pokemonId: string; pokemonName: string; itemId: string; quantity: number }>;
  honeyGatherPokedollars: number;
  daycarePaByPokemonId: Record<string, number>;
  rationsConsumed: number;
  expiredVitamins?: ExpiredVitaminSummary[];
  healLocksClearedCount?: number;
  warningsIt: string[];
  trainerOutcome: ManualNewDayTrainerOutcome;
}

/**
 * Aligned with the real SocialAttributeKey in rules.ts:
 * 'tough' | 'cool' | 'beauty' | 'cute' | 'clever'
 */
export type ContestCategory = SocialAttributeKey;

export type ContestPhase = 'setup' | 'introduction' | 'appeal' | 'results';

export interface ContestAppealEntry {
  id: string;
  round: number;
  participantId: string;
  moveId: string;
  moveName: string;
  moveCategory: ContestCategory;
  dicePool: number;
  successes: number;
  jamApplied: number;
  hypeBefore: number;
  hypeAfter: number;
  crowdBonus: number;
  repeatPenalty: boolean;
  totalPoints: number;
  noteIt: string;
}

export interface ContestParticipant {
  id: string;
  refId: string;
  name: string;
  speciesId: string;
  ownerPlayerId?: string;
  ownerName: string;
  socialStats: Record<ContestCategory, number>;
  performSkill: number;
  introScore: number;
  introCompleted?: boolean;
  appealScore: number;
  totalScore: number;
  lastMoveId?: string;
  isJammed?: boolean;
}

export interface ContestState {
  id: string;
  title: string;
  category: ContestCategory;
  rank: RankId;
  phase: ContestPhase;
  currentRound: number;
  maxRounds: number;
  crowdHype: number;
  participants: ContestParticipant[];
  activeTurnIndex: number;
  appeals: ContestAppealEntry[];
  winnerParticipantId?: string;
  awardedRibbonName?: string;
  ribbonAwarded?: boolean;
  updatedAt: number;
}

