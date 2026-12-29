import type {
  ActiveStatus,
  BattlefieldState,
  DefenseRuleMode,
  DetailedStatModifiers,
  MasterBattleOptions,
  OutOfRangeZone,
  PendingEntryAbilityPrompt,
  PendingReactionPrompt,
  PhysicalAttributeKey,
  PokemonSkillKey,
  PokemonType,
  RankId,
  SocialAttributeKey,
  StatModifiers,
  TrainerSkillKey,
  TurnTrackerState,
} from './rules';
import type { VitaminTarget } from './data';

export interface ActiveVitaminEffect {
  itemId: string;
  target: VitaminTarget;
  amount: number;
  daysRemaining: number;
}

export interface PokemonTransformSnapshot {
  copiedSpeciesId: string;
  copiedName: string;
  copiedTypes: PokemonType[];
  copiedAbilityId?: string;
  originalSpeciesId: string;
  originalAbilityId: string;
  originalMoves: string[];
  originalAttributes: PokemonInstance['attributes'];
  originalBaseHp?: number;
}

export type TrainingWeightsTraitKey =
  | 'defense'
  | 'spDefense'
  | 'will'
  | 'evasion'
  | 'initiative'
  | 'accuracy';

export type TrainingWeightsBonusStatKey =
  | PhysicalAttributeKey
  | SocialAttributeKey
  | TrainingWeightsTraitKey;

export interface PokemonInstance {
  instanceId: string;
  speciesId: string;
  nickname: string;
  rank: RankId;
  abilityId: string;
  nature: string;
  isAlpha?: boolean;
  isWild?: boolean;
  option2HpAttribute?: 'vitality' | 'insight';
  attributes: Record<PhysicalAttributeKey, number>;
  socialAttributes: Record<SocialAttributeKey, number>;
  skills: Partial<Record<PokemonSkillKey, number>>;
  currentHp: number;
  currentWill: number;
  lethalDamage?: number;
  lethalDamageStabilized?: boolean;
  trainingPoints: number;
  happiness: number;
  loyalty: number;
  knownMoveIds: string[];
  statuses: ActiveStatus[];
  heldItem?: string;
  overcomeLimitMoveId?: string;
  specialWildTag?: 'none' | 'boss' | 'shadow' | 'uncatchable';
  canGigamax?: boolean;
  dynamaxExtraHp?: number;
  teraType?: PokemonType;
  flinched?: boolean;
  flinchedThisRound?: boolean;
  trappedRounds?: number;
  choiceLockedMoveId?: string | null;
  chargingMove?: {
    moveId: string;
    moveNameIt: string;
    startedRound: number;
    accuracySuccesses?: number;
    isCriticalHit?: boolean;
    accuracySummaryText?: string;
  } | null;
  outOfRange?: {
    moveId: string;
    moveNameIt: string;
    zone: OutOfRangeZone;
    startedRound: number;
    accuracySuccesses?: number;
    isCriticalHit?: boolean;
    accuracySummaryText?: string;
  } | null;
  pendingRechargeActions?: number;
  shieldUsedThisRound?: boolean;
  consecutiveShieldRounds?: number;
  itemKnockedOff?: boolean;
  itemConsumedInBattle?: boolean;
  trainingWeightsBonusStat?: TrainingWeightsBonusStatKey;
  reactiveSwitchItemUsedRound?: number;
  leftoversHealedTotal?: number;
  isSeeded?: boolean;
  isCursed?: boolean;
  isInfatuated?: boolean;
  tauntedRounds?: number;
  encoreRounds?: number;
  substituteHp?: number;
  perishSongRounds?: number;
  transformedState?: PokemonTransformSnapshot;
  volatileAbilityId?: string;
  disguiseBroken?: boolean;
  iceFaceBroken?: boolean;
  iceFaceHp?: number;
  iceFaceHailRounds?: number;
  bladeFormeActive?: boolean;
  stanceLockedRound?: number;
  defiantTriggered?: boolean;
  competitiveTriggered?: boolean;
  thermalExchangeTriggered?: boolean;
  underwaterRounds?: number;
  emergencyExitTriggered?: boolean;
  sturdyUsedThisScene?: boolean;
  hitByCatastrofeThisBattle?: boolean;
  groundImmunityRemoved?: boolean;
  lastDamageTakenThisRound?: {
    amount: number;
    category: 'physical' | 'special';
    attackerId?: string;
    damagePoolRolled?: number;
  };
  batonPassBoostLockRecipientId?: string;
  vitaminBoosts?: Partial<Record<PhysicalAttributeKey, number>>;
  vitaminHpBonus?: number;
  vitaminDefenseBonus?: number;
  vitaminSpDefenseBonus?: number;
  vitaminWillBonus?: number;
  activeVitamins?: ActiveVitaminEffect[];
  rareCandyUsedCount?: number;
  rareCandyBoosts?: Partial<
    Record<PhysicalAttributeKey | SocialAttributeKey, number>
  >;
  healLockedUntilNextDay?: boolean;
  battleHpHealedThisRound?: number;
  trainingFoodBonusDice?: number;
  gourmetMealsStreak?: number;
  gourmetFedToday?: boolean;
  daycareStayDays?: number;
  notes?: string;
}

export type TrainerAgeGroup = 'child' | 'teen' | 'adult' | 'senior';

export interface TrainerExtraSkill {
  id: string;
  name: string;
  value: number;
}

export interface TrainerMilestone {
  id: string;
  label: string;
  completed: boolean;
}

export interface TrainerBadge {
  id: string;
  name: string;
  gym?: string;
}

export interface PokedexTracker {
  seenSpeciesIds: string[];
  caughtSpeciesIds: string[];
}

export interface PokemonEgg {
  id: string;
  speciesId?: string;
  label: string;
  daysRemaining: number;
  totalDays: number;
  notes?: string;
  createdAt: number;
}

export interface Trainer {
  name: string;
  ageGroup: TrainerAgeGroup;
  rank: RankId;
  nature: string;
  concept: string;
  dexterity: number;
  strength: number;
  vitality: number;
  insight: number;
  throwSkill: number;
  money: number;
  badges: number;
  socialAttributes?: Record<SocialAttributeKey, number>;
  skills?: Partial<Record<TrainerSkillKey, number>>;
  extraSkills?: TrainerExtraSkill[];
  currentHp?: number;
  currentWill?: number;
  statuses?: ActiveStatus[];
  milestones?: TrainerMilestone[];
  badgeList?: TrainerBadge[];
  inventory?: Record<string, number>;
  openPotionUnits?: Record<string, number>;
  megaCharges?: number;
  zMoveUsedToday?: boolean;
  pcBox?: PokemonInstance[];
  pokedex?: PokedexTracker;
  eggs?: PokemonEgg[];
  ribbons?: string[];
  avatarUrl?: string;
}

export interface CombatLogEntry {
  id: string;
  timestamp: string;
  round: number;
  kind: 'attack' | 'damage' | 'reaction' | 'status' | 'capture' | 'round' | 'check' | 'info';
  text: string;
}

export interface ArenaState extends MasterBattleOptions {
  battleStatus?: import('./rules').ArenaBattleStatus;
  attackerId: string | null;
  defenderId: string | null;
  round: number;
  attackerActionNumber: number;
  defenderActionNumber: number;
  attackerModifiers: StatModifiers;
  defenderModifiers: StatModifiers;
  attackerModifierChannels?: DetailedStatModifiers;
  defenderModifierChannels?: DetailedStatModifiers;
  modifiersByRefId?: Record<string, StatModifiers>;
  modifierChannelsByRefId?: Record<string, DetailedStatModifiers>;
  battlefield?: BattlefieldState;
  combatLog: CombatLogEntry[];
  turnTracker?: TurnTrackerState;
  pendingReaction?: PendingReactionPrompt | null;
  pendingReactions?: PendingReactionPrompt[];
  activeNpcTrainerId?: string | null;
  pendingEntryAbilities?: PendingEntryAbilityPrompt[];
}

export interface NpcTrainer {
  id: string;
  name: string;
  title: string;
  rank: RankId;
  team: PokemonInstance[];
  avatarUrl?: string;
  notes?: string;
}

export interface AppSavePayload {
  version: 1;
  exportedAt: string;
  defenseMode: DefenseRuleMode;
  trainer: Trainer;
  team: PokemonInstance[];
  box?: PokemonInstance[];
  wildRoster: PokemonInstance[];
  npcRoster?: NpcTrainer[];
  sceneClock?: import('./rules').SceneClock;
}
