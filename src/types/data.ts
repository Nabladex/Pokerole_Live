import type {
  AttributeOrTraitKey,
  PhysicalAttributeKey,
  PokemonType,
  RankId,
  SkillKey,
  StatModifiers,
  StatusAilmentId,
  TransformationKind,
  WeatherId,
} from './rules';

export interface TypeChartEntry {
  nameIt: string;
  color: string;
  resistances: PokemonType[];
  weaknesses: PokemonType[];
  immunities: PokemonType[];
}

export type TypeChart = Record<PokemonType, TypeChartEntry>;

export type MoveCategory = 'Physical' | 'Special' | 'Support';

export type MoveTarget =
  | 'single'
  | 'allFoes'
  | 'self'
  | 'ally'
  | 'allies'
  | 'area'
  | 'battlefield';

export interface MoveStatChange {
  target: 'self' | 'foe';
  stat: keyof StatModifiers;
  delta: number;
}

export interface MoveChanceEffect {
  dice: number;
  status?: StatusAilmentId | 'flinch';
  statChange?: MoveStatChange;
  statChanges?: MoveStatChange[];
  descriptionIt: string;
}

export interface MoveData {
  id: string;
  name: string;
  nameIt: string;
  type: PokemonType;
  category: MoveCategory;
  power: number;
  accuracyAttributes: AttributeOrTraitKey[];
  accuracySkills: SkillKey[];
  accuracyMode?: 'missing_social';
  damageAttributes?: PhysicalAttributeKey[];
  target: MoveTarget;
  lowAccuracy?: number;
  highCritical?: boolean;
  alwaysCritical?: boolean;
  neverMiss?: boolean;
  isRanged?: boolean;
  isBite?: boolean;
  isCutter?: boolean;
  isSound?: boolean;
  isPunch?: boolean;
  isBullet?: boolean;
  isPowder?: boolean;
  isWind?: boolean;
  isLethal?: boolean;
  reaction?: number;
  lateReaction?: number;
  isShield?: boolean;
  shieldReduction?: number;
  healHp?: number;
  costsWillPoint?: boolean;
  guaranteedStatus?: StatusAilmentId;
  statChanges?: MoveStatChange[];
  chanceEffects?: MoveChanceEffect[];
  effectIt: string;
  flavorIt?: string;
}

export interface AbilityData {
  id: string;
  name: string;
  nameIt: string;
  descriptionIt: string;
  effectIt: string;
}

export interface LearnsetEntry {
  rank: RankId;
  moveId: string;
}

export interface PokemonSpecies {
  id: string;
  dexNumber: number;
  name: string;
  types: [PokemonType] | [PokemonType, PokemonType];
  baseHp: number;
  suggestedRank: RankId;
  evolutiveStage: 'First' | 'Second' | 'Final' | 'Unknown';
  evolutionInfoIt: string;
  evolvesTo?: string[];
  heightM: number;
  weightKg: number;
  attributes: Record<PhysicalAttributeKey, { min: number; max: number }>;
  abilities: string[];
  descriptionIt: string;
  learnset: LearnsetEntry[];
}

export type ItemCategory =
  | 'pokeball'
  | 'healing'
  | 'status'
  | 'berry'
  | 'drink'
  | 'care'
  | 'evolution'
  | 'held'
  | 'vitamin'
  | 'tm'
  | 'key';

export type BerryAutoTriggerCondition = 'hp_below_50' | 'status_ailment';

export interface HeldItemEffect {
  boostType?: PokemonType;
  bonusDamageDice?: number;
  bonusStrength?: number;
  bonusSpecial?: number;
  bonusDefense?: number;
  bonusSpDefense?: number;
  bonusDexterity?: number;
  bonusInitiative?: number;
  choiceItemKind?: 'band' | 'specs' | 'scarf';
  kingsRock?: boolean;
  safetyGoggles?: boolean;
  eviolite?: boolean;
  focusSash?: boolean;
  leftovers?: boolean;
  lifeOrb?: boolean;
  flameOrb?: boolean;
  toxicOrb?: boolean;
  rockyHelmet?: boolean;
  heavyDutyBoots?: boolean;
  shellBell?: boolean;
  smokeBall?: boolean;
  weatherRock?: WeatherId;
  weatherBonusRounds?: number;
  zCrystalType?: PokemonType;
  isMegaStone?: boolean;
  isTeraCrystal?: boolean;
  autoBerryTrigger?: BerryAutoTriggerCondition;
  removeImmunities?: boolean;
  removeGroundImmunity?: boolean;
  powerHerb?: boolean;
  whiteHerb?: boolean;
  mentalHerb?: boolean;
  airBalloon?: boolean;
  weaknessPolicy?: boolean;
  lightClay?: boolean;
  blackSludge?: boolean;
  focusBand?: boolean;
  wideLens?: boolean;
  vitaminAttribute?: VitaminTarget;
  tradeEvolutionItem?: boolean;
  // Corebook v3.0 [p. 131-133] additional held item mechanics
  expertBelt?: boolean;
  superEffectiveFlatBonusDamage?: number;
  razorClaw?: boolean;
  razorFang?: boolean;
  highCritical?: boolean;
  highCriticalPhysicalOnly?: boolean;
  flinchChanceDice?: number;
  redCard?: boolean;
  clearAmulet?: boolean;
  loadedDice?: boolean;
  bonusChanceDice?: number;
  destinyKnot?: boolean;
  lightBall?: boolean;
  luckyPunch?: boolean;
  leek?: boolean;
  brightPowder?: boolean;
  foeAccuracyPenalty?: number;
  metronome?: boolean;
  successiveActionBonusDamageDice?: number;
  utilityUmbrella?: boolean;
  thickClub?: boolean;
  trainingWeights?: boolean;
  trainingWeightsBonusAmount?: number;
  ejectButton?: boolean;
  quickClaw?: boolean;
  protectivePads?: boolean;
  throatSpray?: boolean;
  stickyBarb?: boolean;
  zoomLens?: boolean;
  lowAccuracyReduction?: number;
  speciesRestrictedTo?: readonly string[];
  singleUse?: boolean;
}

export type VitaminTarget =
  | PhysicalAttributeKey
  | 'hp'
  | 'defense'
  | 'spDefense'
  | 'will';

export type FoodTier = 'dry' | 'high-performance' | 'gourmet';

export interface ItemData {
  id: string;
  nameIt: string;
  category: ItemCategory;
  price: number | null;
  rarity?: string;
  descriptionIt?: string;
  effectIt: string;
  healHp?: number;
  healFull?: boolean;
  revive?: boolean;
  curesStatuses?: StatusAilmentId[] | 'all';
  curesLethal?: number;
  happinessDelta?: number;
  inBattleUsable?: boolean;
  ballId?: string;
  teachMoveId?: string;
  heldEffect?: HeldItemEffect;
  isKeyItem?: boolean;
  unlocksTransformation?: TransformationKind | 'z-move';
  grantsGigamax?: boolean;
  zCrystalType?: PokemonType;
  isMegaStone?: boolean;
  isTeraCrystal?: boolean;
  megaSpeciesId?: string;
  isEvolutionStone?: boolean;
  evolutionType?: PokemonType;
  weatherRock?: WeatherId;
  weatherRockBonusRounds?: number;
  isHeldUsable?: boolean;
  autoConsumeInBattle?: boolean;
  autoTriggerCondition?: BerryAutoTriggerCondition;
  vitaminAttribute?: VitaminTarget;
  isRareCandy?: boolean;
  tradeEvolutionItem?: boolean;
  isSingleUse?: boolean;
}

