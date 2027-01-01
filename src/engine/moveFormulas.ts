import type {
  ActiveTransformation,
  BattlefieldState,
  DefenseRuleMode,
  DetailedStatModifiers,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  PokemonTransformSnapshot,
  PokemonType,
  RankId,
  ScreenId,
  StatModifiers,
  StatusAilmentId,
  TerrainId,
  WeatherId,
} from '../types';
import {
  getEffectiveAbilityId,
  isFullEffectBypassAbility,
  type AbilityFieldContext,
} from './abilities';
import { rollDicePool } from './dice';
import { getHeldItemEffect, isHeldItemActive } from './heldItems';
import { calculateDerivedStats } from './ranks';
import {
  hasEffectiveSleepStatus,
  hasPermanentStatusProblem,
  isTemporaryStatus,
} from './statuses';
import { checkMaxImmunity } from './transformations';

// ---------------------------------------------------------------------------
// 1. Flag effettivi delle mosse (JSON + fallback canonico)
// ---------------------------------------------------------------------------

export interface EffectiveMoveFlags {
  isSound: boolean;
  isPunch: boolean;
  isBullet: boolean;
  isWind: boolean;
}

export const SOUND_FALLBACK_IDS: ReadonlySet<string> = new Set([
  'ammaliavoce',
  'baraonda',
  'boato',
  'canto',
  'canto-effimero',
  'cantoantico',
  'canzone-ardente',
  'clamorsquame',
  'confidenza',
  'coro',
  'dracofonia',
  'echeggiavoce',
  'ferrostrido',
  'granvoce',
  'gridodilotta',
  'growl',
  'incantavoce',
  'inquietantesimo',
  'meloderba',
  'ondaboato',
  'overdrive',
  'psicorumore',
  'rintoccasana',
  'ronzio',
  'russare',
  'rutto',
  'schiamazzo',
  'sincrumore',
  'stridio',
  'supersuono',
  'ultimocanto',
  'urlo',
  'urlorabbia',
]);

export const PUNCH_FALLBACK_IDS: ReadonlySet<string> = new Set([
  'assorbipugno',
  'centripugno',
  'cometapugno',
  'crescipugno',
  'dinamipugno',
  'fuocopugno',
  'gelopugno',
  'martelgelo',
  'martelpugno',
  'megapugno',
  'meteorpugno',
  'palmoforza',
  'pugni-corazzati',
  'pugni-plasma',
  'pugno-furibondo',
  'pugnodombra',
  'pugnojet',
  'pugnorapido',
  'pugnoscarica',
  'pugnotenebra',
  'stordipugno',
  'stramontante',
  'tuonopugno',
]);

export const BULLET_FALLBACK_IDS: ReadonlySet<string> = new Set([
  'acidobomba',
  'attacco-pioggia',
  'bomba-sciroppata',
  'bombagnete',
  'cadutamassi',
  'cannonbecco',
  'devastomasso',
  'energipalla',
  'energisfera',
  'falcecannone',
  'fangobomba',
  'focalcolpo',
  'foschisfera',
  'octazooka',
  'palla-clima',
  'palla-gelo',
  'palla-infuocata',
  'palla-ombra',
  'pantanobomba',
  'semebomba',
  'semitraglia',
  'sferapolline',
  'sferapulsar',
  'sparafuoco',
  'sparalance',
  'spruzzate',
  'uovobomba',
  'vortexpalla',
]);

export const WIND_FALLBACK_IDS: ReadonlySet<string> = new Set([
  'aerasoio',
  'aerocolpo',
  'bora',
  'fiortempesta',
  'funestovento',
  'gust',
  'ondacalda',
  'scacciabruma',
  'tempesta-ardente',
  'tempesta-boreale',
  'tempesta-tonante',
  'terrempesta',
  'tifone',
  'tornado',
  'turbine',
  'ventargenteo',
  'vento-di-fata',
  'ventogelato',
  'ventoincoda',
]);

/**
 * Documented English and legacy fallback aliases for wind moves (backward
 * compatibility with legacy saves and unit test stubs). Canonical dataset IDs
 * live in `WIND_FALLBACK_IDS`.
 */
export const WIND_FALLBACK_ALIAS_IDS: ReadonlySet<string> = new Set([
  'raffica',
  'tailwind',
  'silver-wind',
  'icy-wind',
  'hurricane',
  'twister',
  'blizzard',
  'heat-wave',
  'sandsear-storm',
  'petal-blizzard',
  'fairy-wind',
  'defog',
  'aeroblast',
  'whirlwind',
  'bleakwind-storm',
  'springtide-storm',
  'wildbolt-storm',
]);

function normMoveId(moveId: string): string {
  return moveId.trim().toLowerCase();
}

export function getEffectiveMoveFlags(move: Pick<MoveData, 'id' | 'isSound' | 'isPunch' | 'isBullet' | 'isWind'>): EffectiveMoveFlags {
  const id = normMoveId(move.id);
  return {
    isSound: Boolean(move.isSound) || SOUND_FALLBACK_IDS.has(id),
    isPunch: Boolean(move.isPunch) || PUNCH_FALLBACK_IDS.has(id),
    isBullet: Boolean(move.isBullet) || BULLET_FALLBACK_IDS.has(id),
    isWind:
      Boolean(move.isWind) ||
      WIND_FALLBACK_IDS.has(id) ||
      WIND_FALLBACK_ALIAS_IDS.has(id),
  };
}

// ---------------------------------------------------------------------------
// 2. Tipi & Helper strumenti / Rango
// ---------------------------------------------------------------------------

const RANK_FIXED_DAMAGE_DICE: Record<RankId, number> = {
  starter: 1,
  rookie: 2,
  standard: 4,
  advanced: 6,
  expert: 8,
  ace: 10,
  master: 10,
  champion: 10,
};

export function isItemRemovableByKnockOff(
  heldItemId?: string,
  itemsMap?: Record<string, ItemData>,
): boolean {
  if (!heldItemId) return false;
  const id = heldItemId.trim().toLowerCase();
  const item = itemsMap?.[heldItemId];
  const effect = getHeldItemEffect(heldItemId, itemsMap);
  if (
    item?.isMegaStone ||
    effect?.isMegaStone ||
    item?.isTeraCrystal ||
    effect?.isTeraCrystal ||
    item?.zCrystalType ||
    effect?.zCrystalType ||
    id.includes('megapietra') ||
    id.includes('teracristallo') ||
    id.endsWith('-z')
  ) {
    return false;
  }
  return true;
}

export function getEffectiveMoveType(
  move: Pick<MoveData, 'id' | 'type'>,
  weather?: WeatherId,
  terrain?: TerrainId,
  attackerTransform?: ActiveTransformation | null,
): PokemonType {
  const spec = getMoveFormulaSpec(move.id);
  if (spec?.resolveType) {
    return spec.resolveType({ move, weather, terrain, attackerTransform });
  }
  return move.type;
}

export function getMoveDefenseTargetOverride(
  move: Pick<MoveData, 'id'>,
): 'physical' | undefined {
  return getMoveFormulaSpec(move.id)?.defenseTargetOverride;
}

export function usesDefenderAttackStat(move: Pick<MoveData, 'id'>): boolean {
  return Boolean(getMoveFormulaSpec(move.id)?.useDefenderAttackStat);
}

export function getMoveSecondaryDamageType(
  move: Pick<MoveData, 'id'>,
): PokemonType | undefined {
  return getMoveFormulaSpec(move.id)?.secondaryDamageType;
}

export function doesMoveBypassCover(move: Pick<MoveData, 'id'>): boolean {
  return Boolean(getMoveFormulaSpec(move.id)?.bypassesCover);
}

export function doesMoveBypassScreens(move: Pick<MoveData, 'id'>): boolean {
  return Boolean(getMoveFormulaSpec(move.id)?.bypassesScreens);
}

export function doesMoveBypassShields(move: Pick<MoveData, 'id'>): boolean {
  return Boolean(getMoveFormulaSpec(move.id)?.bypassesShields);
}

export interface EffectiveMoveAccuracyResult {
  lowAccuracy: number;
  neverMiss: boolean;
  neverMissFromWeather: boolean;
}

export function resolveMoveWeatherAccuracy(
  move: Pick<MoveData, 'id' | 'lowAccuracy' | 'neverMiss'>,
  weather?: WeatherId,
): EffectiveMoveAccuracyResult {
  const baseLowAccuracy = move.lowAccuracy ?? 0;
  const baseNeverMiss = Boolean(move.neverMiss);
  const spec = getMoveFormulaSpec(move.id);
  const override = spec?.resolveWeatherAccuracy?.({ move, weather });
  if (!override) {
    return {
      lowAccuracy: baseLowAccuracy,
      neverMiss: baseNeverMiss,
      neverMissFromWeather: false,
    };
  }
  const lowAccuracy =
    override.lowAccuracy !== undefined ? override.lowAccuracy : baseLowAccuracy;
  const neverMiss = baseNeverMiss || Boolean(override.neverMiss);
  const neverMissFromWeather = !baseNeverMiss && Boolean(override.neverMiss);
  return {
    lowAccuracy,
    neverMiss,
    neverMissFromWeather,
  };
}

export function getMoveTypeEffectivenessOverrides(
  move: Pick<MoveData, 'id'>,
): Partial<Record<PokemonType, 'weakness' | 'resistance' | 'neutral'>> | undefined {
  return getMoveFormulaSpec(move.id)?.typeEffectivenessOverrides;
}

export function getMoveImmunityBypass(
  move: Pick<MoveData, 'id'>,
): MoveImmunityBypassSpec | undefined {
  return getMoveFormulaSpec(move.id)?.immunityBypass;
}

function sumPositiveStatModifiers(modifiers?: StatModifiers): number {
  if (!modifiers) return 0;
  let total = 0;
  for (const val of Object.values(modifiers)) {
    if (typeof val === 'number' && val > 0) {
      total += val;
    }
  }
  return total;
}

// ---------------------------------------------------------------------------
// 3. Danno Fisso, Frazionario, Rango, OHKO & Registry Formule (Corebook 3.0 ITA)
// ---------------------------------------------------------------------------

export interface SpecialFixedDamageResult {
  kind:
    | 'fixed'
    | 'fractional'
    | 'endeavor'
    | 'ohko'
    | 'rank-pool'
    | 'reaction-pool'
    | 'ignore-defenses';
  fixedDamage?: number;
  dicePoolOverride?: number;
  maxDamageCap?: number;
  healAttackerHp?: number;
  ignoreDefenses: boolean;
  ignoreAllImmunities?: boolean;
  blockedByMaxImmunity?: boolean;
  applyLethalDamage?: number;
  warningIt?: string;
  labelIt: string;
}

export interface LastDamageTakenRecord {
  amount: number;
  category: 'physical' | 'special';
  attackerId?: string;
  damagePoolRolled?: number;
}

export interface SpecialDamageFormulaInput {
  move: MoveData;
  attacker: PokemonInstance;
  defender: PokemonInstance;
  attackerMaxHp?: number;
  attackerSpecies?: PokemonSpecies;
  defenderMaxHp?: number;
  defenderSpecies?: PokemonSpecies;
  defenseMode?: DefenseRuleMode;
  alreadyHitByRuination?: boolean;
  ignoreRuinationLimit?: boolean;
  lastDamageTaken?: LastDamageTakenRecord;
  defenderTransform?: ActiveTransformation;
  masterOverride?: boolean;
}

export interface DynamicMoveBonusInput {
  move: MoveData;
  attacker: PokemonInstance;
  defender: PokemonInstance;
  attackerSpecies?: PokemonSpecies;
  defenderSpecies?: PokemonSpecies;
  attackerMaxHp?: number;
  defenderMaxHp?: number;
  attackerMaxWill?: number;
  defenseMode?: DefenseRuleMode;
  attackerDexterity: number;
  defenderDexterity: number;
  attackerModifiers?: StatModifiers;
  defenderModifiers?: StatModifiers;
  weather?: WeatherId;
  terrain?: TerrainId;
  itemsMap?: Record<string, ItemData>;
  lastDamageTaken?: LastDamageTakenRecord;
  defenderTransform?: ActiveTransformation;
  statLoweredThisRound?: boolean;
  allyFaintedRecently?: boolean;
  defenderDamagedByAttackerThisRound?: boolean;
  assistingAlliesCount?: number;
  actionNumber?: number;
  defenderScreens?: ScreenId[];
  typeEffectivenessModifier?: number;
  faintedAlliesCount?: number;
  hitIndex?: number;
  rng?: () => number;
  masterOverride?: boolean;
}

export interface DynamicMoveBonusResult {
  bonusDice: number;
  notes: string[];
  knockOffDefenderItem: boolean;
  ignoreBurnPenalty: boolean;
  blockedByMaxImmunity?: boolean;
  blockedReasonIt?: string;
  moveFailed?: boolean;
  applyLethalDamage?: number;
  warningIt?: string;
}

export interface SpecialPostMoveFieldResult {
  clearAttackerHazards: boolean;
  clearAllHazards: boolean;
  clearAllScreens: boolean;
  clearDefenderScreens: boolean;
  clearTerrain: boolean;
  clearAllSubstitutes: boolean;
  clearDefenderShield: boolean;
  clearAttackerTrapped: boolean;
  clearAttackerLeechSeed: boolean;
  resetAllStatModifiers: boolean;
  resetDefenderStatModifiers: boolean;
  setAttackerTailwindRounds: number;
  applyLeechSeedToDefender: boolean;
  applyCurseToDefender: boolean;
  markDefenderHitByCatastrofe: boolean;
  removeDefenderGroundImmunity: boolean;
  attackerSelfHpCost: number;
  attackerStatChanges: Partial<StatModifiers>;
  cureDefenderStatuses?: StatusAilmentId[];
  attackerHealHp?: number;
  defenderNeutralDamage?: number;
  warningIt?: string;
  eventsIt: string[];
}

export interface SpecialPostMoveInput {
  move: MoveData;
  attacker: PokemonInstance;
  defender?: PokemonInstance;
  attackerTypes?: PokemonType[];
  defenderTypes?: PokemonType[];
  attackerMaxHp?: number;
  attackerSpecies?: PokemonSpecies;
  defenderMaxHp?: number;
  defenderSpecies?: PokemonSpecies;
  defenseMode?: DefenseRuleMode;
  terrain?: TerrainId;
  attackerTransform?: ActiveTransformation;
  defenderTransform?: ActiveTransformation;
  rng?: () => number;
  masterOverride?: boolean;
}

export interface MoveImmunityBypassSpec {
  ignoreTypeImmunities?: boolean;
  ignoreWaterImmunities?: boolean;
  ignoreGroundImmunities?: boolean;
  ignoreDefensiveAbilities?: boolean;
  ignoreWeatherBlocks?: boolean;
  removesDefenderGroundImmunity?: boolean;
}

export interface MoveFormulaSpec {
  id: string;
  aliases?: readonly string[];
  defenseTargetOverride?: 'physical';
  useDefenderAttackStat?: boolean;
  secondaryDamageType?: PokemonType;
  isWeightMove?: boolean;
  bypassesCover?: boolean;
  bypassesSubstitute?: boolean;
  bypassesScreens?: boolean;
  bypassesShields?: boolean;
  typeEffectivenessOverrides?: Partial<
    Record<PokemonType, 'weakness' | 'resistance' | 'neutral'>
  >;
  immunityBypass?: MoveImmunityBypassSpec;
  resolveWeatherAccuracy?: (ctx: {
    move: Pick<MoveData, 'id' | 'lowAccuracy' | 'neverMiss'>;
    weather?: WeatherId;
  }) => { lowAccuracy?: number; neverMiss?: boolean } | null;
  resolveType?: (ctx: {
    move: Pick<MoveData, 'id' | 'type'>;
    weather?: WeatherId;
    terrain?: TerrainId;
    attackerTransform?: ActiveTransformation | null;
  }) => PokemonType;
  resolveSpecialDamage?: (
    input: SpecialDamageFormulaInput,
    helpers: {
      resolvedAttackerMaxHp: number;
      resolvedDefenderMaxHp: number;
    },
  ) => SpecialFixedDamageResult | null;
  resolveDynamicBonus?: (
    input: DynamicMoveBonusInput,
    helpers: {
      resolvedAttackerMaxHp: number;
      resolvedDefenderMaxHp: number;
    },
  ) => Partial<DynamicMoveBonusResult> | null;
  resolvePostMove?: (
    input: SpecialPostMoveInput,
    result: SpecialPostMoveFieldResult,
    helpers: {
      resolvedAttackerMaxHp: number;
      effAttackerTypes: PokemonType[];
      effDefenderTypes: PokemonType[];
    },
  ) => void;
}

export function getReactionBaseDamagePool(
  record?: LastDamageTakenRecord,
): number {
  if (!record) return 0;
  if (
    typeof record.damagePoolRolled === 'number' &&
    Number.isFinite(record.damagePoolRolled) &&
    record.damagePoolRolled > 0
  ) {
    return Math.floor(record.damagePoolRolled);
  }
  return typeof record.amount === 'number' &&
    Number.isFinite(record.amount) &&
    record.amount > 0
    ? Math.floor(record.amount)
    : 0;
}

function resolvePokemonMaxHp(
  pokemon: PokemonInstance,
  explicitMaxHp?: number,
  species?: PokemonSpecies,
  defenseMode: DefenseRuleMode = 'videogame',
): number {
  if (
    typeof explicitMaxHp === 'number' &&
    Number.isFinite(explicitMaxHp) &&
    explicitMaxHp > 0
  ) {
    return Math.floor(explicitMaxHp);
  }
  if (species) {
    return calculateDerivedStats(pokemon, species, defenseMode).maxHp;
  }
  return Math.max(0, pokemon.currentHp);
}

function resolveCounterReactionFormula(
  input: SpecialDamageFormulaInput,
  allowedCategories: 'physical' | 'special' | 'both',
): SpecialFixedDamageResult {
  const { move, attacker, defender, masterOverride } = input;
  const last =
    input.lastDamageTaken ??
    (attacker.lastDamageTakenThisRound as LastDamageTakenRecord | undefined);
  const categoryMatches =
    Boolean(last) &&
    (allowedCategories === 'both' || last?.category === allowedCategories);

  if (!last || !categoryMatches) {
    return {
      kind: 'fixed',
      fixedDamage: 0,
      ignoreDefenses: true,
      labelIt: `${move.nameIt} — Fallisce: nessun attacco compatibile subito in questo Round.`,
    };
  }

  const attackerMismatch = Boolean(
    last.attackerId && last.attackerId !== defender.instanceId,
  );
  if (attackerMismatch && !masterOverride) {
    const warningIt = `⚠️ ${move.nameIt}: l'ultimo attacco subito non proveniva da ${defender.nickname} (bersaglio diverso; attivabile con Override Master).`;
    return {
      kind: 'fixed',
      fixedDamage: 0,
      ignoreDefenses: true,
      warningIt,
      labelIt: `${move.nameIt} — Fallisce: l'ultimo attacco subito non proveniva da ${defender.nickname}.`,
    };
  }

  const basePool = getReactionBaseDamagePool(last);
  if (basePool <= 0) {
    return {
      kind: 'fixed',
      fixedDamage: 0,
      ignoreDefenses: true,
      labelIt: `${move.nameIt} — Fallisce: nessun attacco compatibile subito in questo Round.`,
    };
  }

  const pool = basePool + 2;
  const warningIt =
    attackerMismatch && masterOverride
      ? `⚠️ Override Master: ${move.nameIt} applicato nonostante l'ultimo attacco subito non provenisse da ${defender.nickname}.`
      : undefined;
  return {
    kind: 'reaction-pool',
    dicePoolOverride: pool,
    ignoreDefenses: true,
    ...(warningIt ? { warningIt } : {}),
    labelIt: `${move.nameIt}: ${pool} d6 (${basePool} riserva subita + 2, ignora Difese)${warningIt ? ` [${warningIt}]` : ''}`,
  };
}

function resolveRankScaledFormula(
  input: SpecialDamageFormulaInput,
): SpecialFixedDamageResult {
  const dice = RANK_FIXED_DAMAGE_DICE[input.attacker.rank] ?? 1;
  return {
    kind: 'rank-pool',
    dicePoolOverride: dice,
    ignoreDefenses: true,
    labelIt: `${input.move.nameIt}: ${dice} d6 per Rango (ignora Difese)`,
  };
}

function resolveOhkoFormula(
  input: SpecialDamageFormulaInput,
): SpecialFixedDamageResult {
  const { move, defender } = input;
  const maxCheck = checkMaxImmunity(input.defenderTransform, 'ohko', {
    masterOverride: input.masterOverride,
    targetName: defender.nickname,
    moveName: move.nameIt,
  });
  if (maxCheck.blocked) {
    return {
      kind: 'fixed',
      fixedDamage: 0,
      ignoreDefenses: true,
      blockedByMaxImmunity: true,
      labelIt:
        maxCheck.reasonIt ??
        `${move.nameIt} — Fallisce: bersaglio Dynamax/Gigamax immune alle mosse OHKO.`,
    };
  }
  const dmg = Math.max(0, defender.currentHp);
  return {
    kind: 'ohko',
    fixedDamage: dmg,
    ignoreDefenses: true,
    applyLethalDamage: 1,
    ...(maxCheck.warningIt ? { warningIt: maxCheck.warningIt } : {}),
    labelIt: `${move.nameIt} (OHKO/Letale): ${dmg} danni + 1 Danno Letale${
      maxCheck.warningIt ? ` [${maxCheck.warningIt}]` : ''
    }`,
  };
}

function resolvePokemonMaxWill(
  pokemon: PokemonInstance,
  explicitMaxWill?: number,
  species?: PokemonSpecies,
  defenseMode: DefenseRuleMode = 'videogame',
): number {
  if (
    typeof explicitMaxWill === 'number' &&
    Number.isFinite(explicitMaxWill) &&
    explicitMaxWill > 0
  ) {
    return Math.floor(explicitMaxWill);
  }
  if (species) {
    return calculateDerivedStats(pokemon, species, defenseMode).maxWill;
  }
  return Math.max(1, (pokemon.attributes?.insight ?? 1) + 3);
}

function resolveAntiDynamaxBonus(
  input: DynamicMoveBonusInput,
): Partial<DynamicMoveBonusResult> | null {
  const kind = input.defenderTransform?.kind;
  if (kind !== 'dynamax' && kind !== 'gigamax') {
    return null;
  }
  return {
    bonusDice: 4,
    applyLethalDamage: 1,
    notes: [`${input.move.nameIt} (+4 e Danno Letale vs Dynamax/Gigamax)`],
  };
}

function resolveHpMissingScaledBonus(
  input: DynamicMoveBonusInput,
  resolvedAttackerMaxHp: number,
  direction: 'decrease' | 'increase',
): Partial<DynamicMoveBonusResult> {
  const missingHp = Math.max(
    0,
    resolvedAttackerMaxHp - Math.max(0, input.attacker.currentHp),
  );
  const deltaMag = Math.min(5, missingHp);
  if (deltaMag <= 0) return {};
  const bonusDice = direction === 'decrease' ? -deltaMag : deltaMag;
  const sign = bonusDice > 0 ? '+' : '−';
  return {
    bonusDice,
    notes: [`${input.move.nameIt} (${sign}${deltaMag} per ${missingHp} PS mancanti)`],
  };
}

function resolvePainSplitEffect(
  attacker: PokemonInstance,
  defender: PokemonInstance | undefined,
  resolvedAttackerMaxHp: number,
  masterOverride?: boolean,
): {
  failed: boolean;
  dealt: number;
  heal: number;
  warningIt?: string;
  labelIt: string;
} {
  const halfAttackerHp = Math.floor(resolvedAttackerMaxHp / 2);
  const aboveHalfHp = attacker.currentHp > halfAttackerHp;
  if (aboveHalfHp && !masterOverride) {
    const warningIt = `⚠️ Malcomune fallisce: ${attacker.nickname} ha più di metà PS (${attacker.currentHp}/${resolvedAttackerMaxHp}, soglia ≤ ${halfAttackerHp}; attivabile con Override Master).`;
    return {
      failed: true,
      dealt: 0,
      heal: 0,
      warningIt,
      labelIt: `Malcomune — Fallisce: ${attacker.nickname} ha più di metà PS (${attacker.currentHp}/${resolvedAttackerMaxHp}).`,
    };
  }

  const maxNonLethal = defender ? Math.max(0, defender.currentHp - 1) : 0;
  const dealt = Math.min(3, maxNonLethal);
  const heal = dealt;
  const warningIt =
    aboveHalfHp && masterOverride
      ? `⚠️ Override Master: Malcomune consentito nonostante ${attacker.nickname} abbia più di metà PS (${attacker.currentHp}/${resolvedAttackerMaxHp}).`
      : undefined;
  return {
    failed: false,
    dealt,
    heal,
    ...(warningIt ? { warningIt } : {}),
    labelIt: `Malcomune: ${dealt} ${dealt === 1 ? 'danno neutrale' : 'danni neutrali'} al bersaglio (non scende sotto 1 PS) e cura ${heal} PS a ${attacker.nickname}${warningIt ? ` [${warningIt}]` : ''}.`,
  };
}

function resolveWeightDiffBonus(
  input: DynamicMoveBonusInput,
): Partial<DynamicMoveBonusResult> {
  if (!input.attackerSpecies || !input.defenderSpecies) return {};
  const weightDiff = Math.max(
    0,
    input.attackerSpecies.weightKg - input.defenderSpecies.weightKg,
  );
  const bonus = Math.min(4, Math.floor(weightDiff / 50));
  return bonus > 0
    ? {
        bonusDice: bonus,
        notes: [`${input.move.nameIt} (+${bonus} differenza peso)`],
      }
    : {};
}

function resolveTargetDamageTakenBonus(
  input: DynamicMoveBonusInput,
  noteLabel: string,
): Partial<DynamicMoveBonusResult> {
  const last =
    input.lastDamageTaken ??
    (input.attacker.lastDamageTakenThisRound as LastDamageTakenRecord | undefined);
  if (!last || last.amount <= 0) return {};

  const attackerMismatch = Boolean(
    last.attackerId && last.attackerId !== input.defender.instanceId,
  );
  if (attackerMismatch && !input.masterOverride) {
    const warningIt = `⚠️ ${input.move.nameIt}: nessun danno subito da ${input.defender.nickname} in questo Round (ultimo danno da un bersaglio diverso; attivabile con Override Master).`;
    return {
      bonusDice: 0,
      notes: [warningIt],
      warningIt,
    };
  }

  const warningIt =
    attackerMismatch && input.masterOverride
      ? `⚠️ Override Master: bonus di ${input.move.nameIt} applicato nonostante l'ultimo danno non provenisse da ${input.defender.nickname}.`
      : undefined;
  return {
    bonusDice: 2,
    notes: [
      `${input.move.nameIt} (+2 ${noteLabel})`,
      ...(warningIt ? [warningIt] : []),
    ],
    ...(warningIt ? { warningIt } : {}),
  };
}

function resolveIgnoreDefensesFormula(
  move: MoveData,
  detailIt = 'ignora le Difese',
): SpecialFixedDamageResult {
  return {
    kind: 'ignore-defenses',
    ignoreDefenses: true,
    labelIt: `${move.nameIt}: ${detailIt}`,
  };
}

function resolvePreEvoHappinessBonus(
  input: DynamicMoveBonusInput,
): Partial<DynamicMoveBonusResult> | null {
  const isFinalStage = input.attackerSpecies?.evolutiveStage === 'Final';
  if (isFinalStage && !input.masterOverride) {
    const warningIt = `⚠️ ${input.move.nameIt} fallisce: ${input.attacker.nickname} è allo Stadio Finale di Evoluzione (attivabile con Override Master).`;
    return {
      bonusDice: 0,
      notes: [warningIt],
      warningIt,
      moveFailed: true,
    };
  }
  const bonus = Math.max(
    0,
    Math.min(5, Math.floor(input.attacker.happiness ?? 0)),
  );
  const warningIt =
    isFinalStage && input.masterOverride
      ? `⚠️ Override Master: ${input.move.nameIt} consentita nonostante ${input.attacker.nickname} sia allo Stadio Finale di Evoluzione.`
      : undefined;
  const notes: string[] = [];
  if (bonus > 0) {
    notes.push(`${input.move.nameIt} (+${bonus} Felicità)`);
  }
  if (warningIt) {
    notes.push(warningIt);
  }
  if (bonus === 0 && !warningIt) {
    return null;
  }
  return {
    bonusDice: bonus,
    notes,
    ...(warningIt ? { warningIt } : {}),
  };
}

function resolveDefenderStatusBonus(
  input: DynamicMoveBonusInput,
): Partial<DynamicMoveBonusResult> | null {
  return hasPermanentStatusProblem(input.defender.statuses)
    ? {
        bonusDice: 2,
        notes: [`${input.move.nameIt} (+2 bersaglio con Stato alterato)`],
      }
    : null;
}

function resolveFirstActionBonus(
  input: DynamicMoveBonusInput,
): Partial<DynamicMoveBonusResult> | null {
  return input.actionNumber === 1
    ? {
        bonusDice: 2,
        notes: [`${input.move.nameIt} (+2 prima Azione del Round)`],
      }
    : null;
}

const REGISTRY_ENTRIES: readonly MoveFormulaSpec[] = [
  // --- Defense-ignoring & barrier-bypass moves (Corebook pp. 464, 497, 500, 510, 524, 533) ---
  {
    id: 'spadasolenne',
    resolveSpecialDamage: (input) => resolveIgnoreDefensesFormula(input.move),
  },
  {
    id: 'braccioteso',
    resolveSpecialDamage: (input) => resolveIgnoreDefensesFormula(input.move),
  },
  {
    id: 'insidia',
    bypassesCover: true,
    bypassesSubstitute: true,
    resolveSpecialDamage: (input) =>
      resolveIgnoreDefensesFormula(
        input.move,
        'ignora Difese, Ripari e Sostituto',
      ),
  },
  {
    id: 'forodimensionale',
    bypassesScreens: true,
    bypassesShields: true,
    resolveSpecialDamage: (input) =>
      resolveIgnoreDefensesFormula(
        input.move,
        'ignora Difese, Mosse Scudo e Schermi',
      ),
  },
  {
    id: 'oscurotuffo',
    bypassesScreens: true,
    bypassesShields: true,
    resolveSpecialDamage: (input) =>
      resolveIgnoreDefensesFormula(
        input.move,
        'ignora Difese, Mosse Scudo e Schermi',
      ),
  },
  // --- Barrier-bypass moves (Corebook v3.0 ITA pp. 456, 457, 468, 508, 510, 524, 531, 533, 534) ---
  {
    id: 'urtodimensionale',
    aliases: ['hyperspace-fury'],
    bypassesScreens: true,
    bypassesShields: true,
  },
  {
    id: 'spettrotuffo',
    aliases: ['phantom-force'],
    bypassesCover: true,
    bypassesScreens: true,
    bypassesShields: true,
  },
  {
    id: 'taglio-poderoso',
    aliases: ['mighty-cleave'],
    bypassesScreens: true,
    bypassesShields: true,
  },
  {
    id: 'ipertrapano',
    aliases: ['hyper-drill'],
    bypassesShields: true,
  },
  {
    id: 'desiderio-fatale',
    aliases: ['doom-desire'],
    bypassesCover: true,
    bypassesScreens: true,
    bypassesShields: true,
    bypassesSubstitute: true,
  },
  {
    id: 'divinazione',
    aliases: ['future-sight'],
    bypassesCover: true,
    bypassesScreens: true,
    bypassesShields: true,
    bypassesSubstitute: true,
  },
  {
    id: 'fintoattacco',
    aliases: ['feint'],
    bypassesShields: true,
    resolvePostMove: (_input, result) => {
      result.clearDefenderShield = true;
      result.eventsIt.push(
        'Fintoattacco ignora e rimuove gli effetti della Mossa Scudo del bersaglio per il resto del Round [p. 508]!',
      );
    },
  },
  {
    id: 'azzardo',
    resolveSpecialDamage: (input) => {
      const remainingHp = Math.max(0, input.defender.currentHp);
      const pool = remainingHp + 4;
      return {
        kind: 'fractional',
        dicePoolOverride: pool,
        ignoreDefenses: true,
        labelIt: `${input.move.nameIt}: ${pool} d6 (PS rimanenti bersaglio ${remainingHp} + 4, ignora Difese; l'utilizzatore sviene)`,
      };
    },
    resolvePostMove: (input, result) => {
      const selfHp = Math.max(0, input.attacker.currentHp);
      if (selfHp > 0) {
        result.attackerSelfHpCost = selfHp;
      }
      result.eventsIt.push(
        `${input.attacker.nickname} sviene dopo aver inflitto il danno con Azzardo!`,
      );
    },
  },

  // --- Defense-target overrides (Psyshock family, Corebook pp. 500, 526-527) ---
  { id: 'psicoshock', defenseTargetOverride: 'physical' },
  { id: 'psicobotta', defenseTargetOverride: 'physical' },
  { id: 'spadamistica', defenseTargetOverride: 'physical' },

  // --- Target-stat & Dual-type moves (Corebook pp. 467, 500) ---
  { id: 'ripicca', useDefenderAttackStat: true },
  { id: 'schiacciatuffo', secondaryDamageType: 'Flying' },

  // --- Weather accuracy & Inevitabile overrides (Corebook v3.0 ITA [p. 479, 493, 543]) ---
  {
    id: 'tuono',
    aliases: ['thunder'],
    resolveWeatherAccuracy: ({ weather }) => {
      if (weather === 'rain' || weather === 'heavy-rain') {
        return { lowAccuracy: 0 };
      }
      if (weather === 'sunny' || weather === 'harsh-sunlight') {
        return { lowAccuracy: 4 };
      }
      return null;
    },
  },
  {
    id: 'tifone',
    aliases: ['hurricane'],
    resolveWeatherAccuracy: ({ weather }) => {
      if (weather === 'rain' || weather === 'heavy-rain') {
        return { lowAccuracy: 0 };
      }
      if (weather === 'sunny' || weather === 'harsh-sunlight') {
        return { lowAccuracy: 4 };
      }
      return null;
    },
  },
  {
    id: 'bora',
    aliases: ['blizzard'],
    resolveWeatherAccuracy: ({ weather }) => {
      if (weather === 'sunny' || weather === 'harsh-sunlight') {
        return { lowAccuracy: 4 };
      }
      if (weather === 'hail' || weather === 'snow') {
        return { lowAccuracy: 0, neverMiss: true };
      }
      return null;
    },
  },

  // --- Type effectiveness overrides & immunity bypasses (Corebook v3.0 ITA [p. 456, 463, 494, 533, 536, 537]) ---
  {
    id: 'liofilizzazione',
    aliases: ['freeze-dry'],
    typeEffectivenessOverrides: {
      Water: 'weakness',
    },
  },
  {
    id: 'primopulsar',
    aliases: ['origin-pulse'],
    immunityBypass: {
      ignoreWaterImmunities: true,
    },
  },
  {
    id: 'spade-telluriche',
    aliases: ['precipice-blades'],
    immunityBypass: {
      ignoreGroundImmunities: true,
    },
  },
  {
    id: 'mille-frecce',
    aliases: ['thousand-arrows'],
    immunityBypass: {
      ignoreGroundImmunities: true,
      removesDefenderGroundImmunity: true,
    },
    resolvePostMove: (input, result) => {
      if (!input.defender) return;
      result.removeDefenderGroundImmunity = true;
      result.eventsIt.push(
        `Mille Frecce rimuove l'immunità al Tipo Terra di ${input.defender.nickname} per l'intera Scena!`,
      );
    },
  },
  {
    id: 'astrocarica',
    aliases: ['sunsteel-strike'],
    bypassesScreens: true,
    bypassesShields: true,
    immunityBypass: {
      ignoreTypeImmunities: true,
      ignoreDefensiveAbilities: true,
      ignoreWeatherBlocks: true,
    },
  },
  {
    id: 'raggio-dombra',
    aliases: ['raggio-d-ombra', 'moongeist-beam'],
    bypassesScreens: true,
    bypassesShields: true,
    immunityBypass: {
      ignoreTypeImmunities: true,
      ignoreDefensiveAbilities: true,
      ignoreWeatherBlocks: true,
    },
  },

  // --- Weather & Terrain type-shifting + bonus moves ---
  {
    id: 'palla-clima',
    resolveType: ({ move, weather }) => {
      if (weather && weather !== 'none') {
        if (weather === 'sunny' || weather === 'harsh-sunlight') return 'Fire';
        if (weather === 'rain' || weather === 'heavy-rain') return 'Water';
        if (weather === 'sandstorm') return 'Rock';
        if (weather === 'hail' || weather === 'snow') return 'Ice';
      }
      return move.type;
    },
    resolveDynamicBonus: (input) =>
      input.weather && input.weather !== 'none'
        ? { bonusDice: 2, notes: ['Palla Clima (+2 Meteo)'] }
        : null,
  },
  {
    id: 'campopulsar',
    resolveType: ({ move, terrain }) => {
      if (terrain === 'electric') return 'Electric';
      if (terrain === 'grassy') return 'Grass';
      if (terrain === 'psychic') return 'Psychic';
      if (terrain === 'misty') return 'Fairy';
      return move.type;
    },
    resolveDynamicBonus: (input) =>
      input.terrain && input.terrain !== 'none'
        ? { bonusDice: 2, notes: ['Campopulsar (+2 Campo attivo)'] }
        : null,
  },
  // --- Terastallization type-shifting moves (Corebook v3.0 ITA [p. 520, 624]) ---
  {
    id: 'terascoppio',
    aliases: ['tera-blast'],
    resolveType: ({ move, attackerTransform }) =>
      attackerTransform?.kind === 'terastallize' && attackerTransform.teraType
        ? attackerTransform.teraType
        : move.type,
  },
  {
    id: 'teracluster',
    aliases: ['tera-starstorm'],
    resolveType: ({ move, attackerTransform }) =>
      attackerTransform?.kind === 'terastallize' && attackerTransform.teraType
        ? attackerTransform.teraType
        : move.type,
  },

  // --- Fixed, Fractional, Rank, Endeavor & OHKO formulas ---
  {
    id: 'sonicboom',
    resolveSpecialDamage: () => ({
      kind: 'fixed',
      fixedDamage: 1,
      ignoreDefenses: true,
      ignoreAllImmunities: true,
      labelIt:
        'Sonicboom: 1 danno neutrale fisso (ignora Difese, Ripari e Immunità)',
    }),
  },
  {
    id: 'ira-di-drago',
    resolveSpecialDamage: () => ({
      kind: 'fixed',
      fixedDamage: 2,
      ignoreDefenses: true,
      labelIt: 'Ira di Drago: 2 danni fissi di Tipo Drago',
    }),
  },
  { id: 'movimento-sismico', resolveSpecialDamage: resolveRankScaledFormula },
  { id: 'ombra-notturna', resolveSpecialDamage: resolveRankScaledFormula },
  { id: 'psiconda', resolveSpecialDamage: resolveRankScaledFormula },
  {
    id: 'superzanna',
    resolveSpecialDamage: (input) => {
      const pool = Math.min(
        10,
        Math.max(1, Math.floor(Math.max(0, input.defender.currentHp) / 2)),
      );
      return {
        kind: 'fractional',
        dicePoolOverride: pool,
        ignoreDefenses: true,
        labelIt: `${input.move.nameIt}: ${pool} d6 Tipo Normale (½ PS rimanenti, max 10, ignora Difese)`,
      };
    },
  },
  {
    id: 'ira-della-natura',
    resolveSpecialDamage: (input) => {
      if (input.defender.currentHp <= 1) {
        return {
          kind: 'fractional',
          fixedDamage: 0,
          ignoreDefenses: true,
          labelIt: `${input.move.nameIt} — Fallisce: il bersaglio ha ${input.defender.currentHp <= 0 ? '0' : '1'} PS rimanente.`,
        };
      }
      const pool = Math.min(10, Math.floor(input.defender.currentHp / 2));
      return {
        kind: 'fractional',
        dicePoolOverride: pool,
        ignoreDefenses: true,
        labelIt: `${input.move.nameIt}: ${pool} d6 (½ PS rimanenti per difetto, max 10, ignora Difese)`,
      };
    },
  },
  {
    id: 'catastrofe',
    resolveSpecialDamage: (input, { resolvedDefenderMaxHp }) => {
      const alreadyHit = Boolean(
        input.alreadyHitByRuination ?? input.defender.hitByCatastrofeThisBattle,
      );
      if (alreadyHit && !input.ignoreRuinationLimit) {
        return {
          kind: 'fractional',
          fixedDamage: 0,
          ignoreDefenses: true,
          labelIt: `${input.move.nameIt} — Fallisce: il bersaglio è già stato colpito da Catastrofe in questa lotta.`,
        };
      }
      const pool = Math.max(1, resolvedDefenderMaxHp);
      const warningIt =
        alreadyHit && input.ignoreRuinationLimit
          ? '⚠️ Override Master: bersaglio già colpito da Catastrofe in questa lotta.'
          : undefined;
      return {
        kind: 'fractional',
        dicePoolOverride: pool,
        ignoreDefenses: true,
        ...(warningIt ? { warningIt } : {}),
        labelIt: `${input.move.nameIt}: ${pool} d6 (PS totali del bersaglio, ignora Difese)${warningIt ? ` [${warningIt}]` : ''}`,
      };
    },
    resolvePostMove: (_input, result) => {
      result.markDefenderHitByCatastrofe = true;
    },
  },
  {
    id: 'rimonta',
    resolveSpecialDamage: (input, { resolvedDefenderMaxHp }) => {
      const pool = Math.min(
        10,
        Math.max(
          0,
          resolvedDefenderMaxHp - Math.max(0, input.attacker.currentHp),
        ),
      );
      const maxDamageCap = Math.max(
        0,
        Math.max(0, input.defender.currentHp) -
          Math.max(0, input.attacker.currentHp),
      );
      if (pool <= 0) {
        return {
          kind: 'endeavor',
          fixedDamage: 0,
          maxDamageCap: 0,
          ignoreDefenses: true,
          labelIt: `Rimonta — Fallisce: i PS attuali dell'attaccante sono pari o superiori ai PS massimi del bersaglio.`,
        };
      }
      return {
        kind: 'endeavor',
        dicePoolOverride: pool,
        maxDamageCap,
        ignoreDefenses: true,
        labelIt: `Rimonta: ${pool} d6 Tipo Normale (PS max bersaglio − PS attaccante, max 10, cap ${maxDamageCap} danni, ignora Difese)`,
      };
    },
  },
  { id: 'ghigliottina', resolveSpecialDamage: resolveOhkoFormula },
  { id: 'perforcorno', resolveSpecialDamage: resolveOhkoFormula },
  { id: 'abisso', resolveSpecialDamage: resolveOhkoFormula },
  { id: 'purogelo', resolveSpecialDamage: resolveOhkoFormula },

  // --- Counter / Reaction pool moves (with attackerId === defender.instanceId check) ---
  {
    id: 'contrattacco',
    resolveSpecialDamage: (input) =>
      resolveCounterReactionFormula(input, 'physical'),
  },
  {
    id: 'specchiovelo',
    resolveSpecialDamage: (input) =>
      resolveCounterReactionFormula(input, 'special'),
  },
  {
    id: 'metalscoppio',
    resolveSpecialDamage: (input) =>
      resolveCounterReactionFormula(input, 'both'),
  },
  {
    id: 'ritorsione',
    resolveSpecialDamage: (input) =>
      resolveCounterReactionFormula(input, 'both'),
  },

  // --- Support neutral damage / heal formula: Malcomune [p. 511] ---
  {
    id: 'malcomune',
    resolveSpecialDamage: (input, { resolvedAttackerMaxHp }) => {
      const res = resolvePainSplitEffect(
        input.attacker,
        input.defender,
        resolvedAttackerMaxHp,
        input.masterOverride,
      );
      return {
        kind: 'fixed',
        fixedDamage: res.dealt,
        healAttackerHp: res.heal,
        ignoreDefenses: true,
        ignoreAllImmunities: true,
        ...(res.warningIt ? { warningIt: res.warningIt } : {}),
        labelIt: res.labelIt,
      };
    },
    resolvePostMove: (input, result, { resolvedAttackerMaxHp }) => {
      const res = resolvePainSplitEffect(
        input.attacker,
        input.defender,
        resolvedAttackerMaxHp,
        input.masterOverride,
      );
      result.defenderNeutralDamage = res.dealt;
      result.attackerHealHp = res.heal;
      if (res.warningIt) {
        result.warningIt = res.warningIt;
      }
      result.eventsIt.push(res.labelIt);
    },
  },

  // --- HP-scaled dynamic power moves (Corebook pp. 458, 464, 473, 489, 498, 508, 517, 519) ---
  {
    id: 'eruzione',
    resolveDynamicBonus: (input, { resolvedAttackerMaxHp }) =>
      resolveHpMissingScaledBonus(input, resolvedAttackerMaxHp, 'decrease'),
  },
  {
    id: 'zampillo',
    resolveDynamicBonus: (input, { resolvedAttackerMaxHp }) =>
      resolveHpMissingScaledBonus(input, resolvedAttackerMaxHp, 'decrease'),
  },
  {
    id: 'pressa-dacciaio',
    resolveDynamicBonus: (input, { resolvedAttackerMaxHp }) =>
      resolveHpMissingScaledBonus(input, resolvedAttackerMaxHp, 'decrease'),
  },
  {
    id: 'dragoenergia',
    resolveDynamicBonus: (input, { resolvedAttackerMaxHp }) =>
      resolveHpMissingScaledBonus(input, resolvedAttackerMaxHp, 'decrease'),
  },
  {
    id: 'strizzata',
    resolveDynamicBonus: (input, { resolvedDefenderMaxHp }) => {
      const missingHp = Math.max(
        0,
        resolvedDefenderMaxHp - Math.max(0, input.defender.currentHp),
      );
      const penalty = Math.min(4, missingHp);
      if (penalty <= 0) return null;
      return {
        bonusDice: -penalty,
        notes: [
          `Strizzata (−${penalty} per ${missingHp} PS mancanti del bersaglio)`,
        ],
      };
    },
  },
  {
    id: 'sbriciolmano',
    resolveDynamicBonus: (input) => {
      const currentHp = Math.max(0, Math.floor(input.defender.currentHp));
      const excessHp = Math.max(0, currentHp - 4);
      const bonus = Math.min(9, excessHp);
      if (bonus <= 0) return null;
      return {
        bonusDice: bonus,
        notes: [
          `Sbriciolmano (+${bonus} per ${currentHp} PS bersaglio oltre 4)`,
        ],
      };
    },
  },
  {
    id: 'asso',
    resolveDynamicBonus: (input) => {
      const maxWill = resolvePokemonMaxWill(
        input.attacker,
        input.attackerMaxWill,
        input.attackerSpecies,
        input.defenseMode,
      );
      const currentWill = Math.max(0, Math.floor(input.attacker.currentWill ?? 0));
      if (currentWill === 0) {
        return {
          bonusDice: 8,
          notes: ['Asso (+8 Punti Volontà esauriti: 0 PV)'],
        };
      }
      if (currentWill * 2 <= maxWill) {
        return {
          bonusDice: 2,
          notes: [
            `Asso (+2 Punti Volontà a metà o meno: ${currentWill}/${maxWill})`,
          ],
        };
      }
      return null;
    },
  },
  {
    id: 'flagello',
    resolveDynamicBonus: (input, { resolvedAttackerMaxHp }) =>
      resolveHpMissingScaledBonus(input, resolvedAttackerMaxHp, 'increase'),
  },
  {
    id: 'contropiede',
    resolveDynamicBonus: (input, { resolvedAttackerMaxHp }) =>
      resolveHpMissingScaledBonus(input, resolvedAttackerMaxHp, 'increase'),
  },

  // --- Pre-evolution Happiness moves (Corebook pp. 478, 507) ---
  {
    id: 'eeveempatto',
    resolveDynamicBonus: resolvePreEvoHappinessBonus,
  },
  {
    id: 'pikasaetta',
    resolveDynamicBonus: resolvePreEvoHappinessBonus,
  },

  // --- Defender active status bonus moves (Corebook pp. 531-532, 539) ---
  {
    id: 'livore',
    resolveDynamicBonus: resolveDefenderStatusBonus,
  },
  {
    id: 'mille-fielespine',
    resolveDynamicBonus: resolveDefenderStatusBonus,
  },
  {
    id: 'corteo-spettrale',
    resolveDynamicBonus: resolveDefenderStatusBonus,
  },

  // --- Terrain conditional bonus moves (Corebook pp. 476, 487, 527, 528) ---
  {
    id: 'psicolama',
    resolveDynamicBonus: (input) =>
      input.terrain === 'electric'
        ? { bonusDice: 2, notes: ['Psicolama (+2 Campo Elettrico)'] }
        : null,
  },
  {
    id: 'elettroimpennata',
    resolveDynamicBonus: (input) =>
      input.terrain === 'electric'
        ? { bonusDice: 3, notes: ['Elettroimpennata (+3 Campo Elettrico)'] }
        : null,
  },
  {
    id: 'nebbioscoppio',
    resolveDynamicBonus: (input) =>
      input.terrain === 'misty'
        ? { bonusDice: 4, notes: ['Nebbioscoppio (+4 Campo Nebbioso)'] }
        : null,
  },
  {
    id: 'vastenergia',
    resolveDynamicBonus: (input) =>
      input.terrain === 'psychic'
        ? {
            bonusDice: 2,
            notes: [
              'Vastenergia (+2 Campo Psichico; puoi aggiungere un secondo bersaglio)',
            ],
          }
        : null,
  },

  // --- Anti-Dynamax/Gigantamax conditional bonus & lethality moves (Corebook pp. 457, 459, 472) ---
  {
    id: 'cannone-dynamax',
    resolveDynamicBonus: resolveAntiDynamaxBonus,
  },
  {
    id: 'colpo-maestoso',
    resolveDynamicBonus: resolveAntiDynamaxBonus,
  },
  {
    id: 'taglio-maestoso',
    resolveDynamicBonus: resolveAntiDynamaxBonus,
  },

  // --- Multi-hit per-hit escalating damage moves (Corebook pp. 496, 501) ---
  {
    id: 'triplo-axel',
    resolveDynamicBonus: (input) => {
      if (input.hitIndex === 2) {
        return {
          bonusDice: 1,
          notes: ['Triplo Axel (+1 Danno 2° colpo)'],
        };
      }
      if (input.hitIndex !== undefined && input.hitIndex >= 3) {
        return {
          bonusDice: 2,
          notes: ['Triplo Axel (+2 Danno 3° colpo)'],
        };
      }
      return null;
    },
  },
  {
    id: 'triplocalcio',
    resolveDynamicBonus: (input) => {
      if (input.hitIndex !== undefined && input.hitIndex >= 3) {
        return {
          bonusDice: 1,
          notes: ['Triplocalcio (+1 Danno 3° colpo)'],
        };
      }
      return null;
    },
  },

  // --- Type weakness conditional bonus moves (Corebook pp. 477, 501) ---
  {
    id: 'turboschianto',
    resolveDynamicBonus: (input) =>
      (input.typeEffectivenessModifier ?? 0) > 0
        ? {
            bonusDice: 4,
            notes: ['Turboschianto (+4 bersaglio debole a Lotta)'],
          }
        : null,
  },
  {
    id: 'fulmiscatto',
    resolveDynamicBonus: (input) =>
      (input.typeEffectivenessModifier ?? 0) > 0
        ? {
            bonusDice: 4,
            notes: ['Fulmiscatto (+4 bersaglio debole a Elettro)'],
          }
        : null,
  },

  // --- Screen-breaking moves (Corebook v3.0 ITA pp. 497, 527) ---
  {
    id: 'breccia',
    aliases: ['brick-break'],
    resolveDynamicBonus: (input) =>
      (input.defenderScreens?.length ?? 0) > 0
        ? {
            bonusDice: 2,
            notes: ['Breccia (+2 Schermo distrutto sul lato bersaglio)'],
          }
        : null,
    resolvePostMove: (_input, result) => {
      result.clearDefenderScreens = true;
      result.eventsIt.push(
        'Breccia distrugge gli Schermi attivi sul lato del bersaglio [p. 497]!',
      );
    },
  },
  {
    id: 'psicozanna',
    aliases: ['psychic-fangs'],
    resolvePostMove: (_input, result) => {
      result.clearDefenderScreens = true;
      result.eventsIt.push(
        'Psicozanna distrugge gli Schermi attivi sul lato del bersaglio [p. 527]!',
      );
    },
  },

  // --- First action of round bonus moves (Corebook pp. 460, 475) ---
  {
    id: 'beccoshock',
    resolveDynamicBonus: resolveFirstActionBonus,
  },
  {
    id: 'branchiomorso',
    resolveDynamicBonus: resolveFirstActionBonus,
  },

  // --- Fainted allies scaling move (Corebook p. 532) ---
  {
    id: 'omaggio-ai-ko',
    resolveDynamicBonus: (input) => {
      const fainted = Math.max(0, Math.floor(input.faintedAlliesCount ?? 0));
      if (fainted <= 0) return null;
      const bonus = Math.min(8, fainted * 2);
      return {
        bonusDice: bonus,
        notes: [
          `Omaggio ai KO (+${bonus} per ${fainted} ${fainted === 1 ? 'alleato svenuto' : 'alleati svenuti'})`,
        ],
      };
    },
  },

  // --- Conditional, Status, Happiness, Random & Multi-battle dynamic bonuses ---
  {
    id: 'acquadisale',
    resolveDynamicBonus: (input, { resolvedDefenderMaxHp }) => {
      if (
        resolvedDefenderMaxHp > 0 &&
        input.defender.currentHp <= Math.floor(resolvedDefenderMaxHp / 2)
      ) {
        return {
          bonusDice: 3,
          notes: ['Acquadisale (+3 bersaglio ≤ ½ PS)'],
        };
      }
      return null;
    },
  },
  {
    id: 'svegliopacca',
    resolveDynamicBonus: (input) =>
      hasEffectiveSleepStatus(input.defender)
        ? {
            bonusDice: 2,
            notes: ['Svegliopacca (+2 bersaglio Addormentato)'],
          }
        : null,
    resolvePostMove: (input, result) => {
      if (input.defender?.statuses.some((s) => s.id === 'sleep')) {
        result.cureDefenderStatuses = [
          ...(result.cureDefenderStatuses ?? []),
          'sleep',
        ];
        result.eventsIt.push(
          `Svegliopacca sveglia ${input.defender.nickname} dal Sonno!`,
        );
      }
    },
  },
  {
    id: 'maniereforti',
    resolveDynamicBonus: (input) =>
      input.defender.statuses.some((s) => s.id === 'paralysis')
        ? {
            bonusDice: 2,
            notes: ['Maniereforti (+2 bersaglio Paralizzato)'],
          }
        : null,
    resolvePostMove: (input, result) => {
      if (input.defender?.statuses.some((s) => s.id === 'paralysis')) {
        result.cureDefenderStatuses = [
          ...(result.cureDefenderStatuses ?? []),
          'paralysis',
        ];
        result.eventsIt.push(
          `Maniereforti cura ${input.defender.nickname} dalla Paralisi!`,
        );
      }
    },
  },
  {
    id: 'ritorno',
    resolveDynamicBonus: (input) => {
      const bonus = Math.max(
        0,
        Math.min(5, Math.floor(input.attacker.happiness ?? 0)),
      );
      return bonus > 0
        ? { bonusDice: bonus, notes: [`Ritorno (+${bonus} Felicità)`] }
        : null;
    },
  },
  {
    id: 'frustrazione',
    resolveDynamicBonus: (input) => {
      const missingHappiness = Math.max(
        0,
        Math.min(5, 5 - Math.max(0, Math.floor(input.attacker.happiness ?? 0))),
      );
      return missingHappiness > 0
        ? {
            bonusDice: missingHappiness,
            notes: [`Frustrazione (+${missingHappiness} Felicità mancante)`],
          }
        : null;
    },
  },
  {
    id: 'nemesi',
    resolveDynamicBonus: (input) => {
      if (!input.allyFaintedRecently) return null;
      const bonus = Math.max(
        0,
        Math.min(5, Math.floor(input.attacker.loyalty ?? 0)),
      );
      return bonus > 0
        ? {
            bonusDice: bonus,
            notes: [`Nemesi (+${bonus} Lealtà, alleato svenuto)`],
          }
        : null;
    },
  },
  {
    id: 'rivincita',
    resolveDynamicBonus: (input) =>
      resolveTargetDamageTakenBonus(input, 'danno subito dal bersaglio nel Round'),
  },
  {
    id: 'garanzia',
    resolveDynamicBonus: (input) => {
      if (input.defenderDamagedByAttackerThisRound) {
        return {
          bonusDice: 2,
          notes: ['Garanzia (+2 bersaglio già danneggiato nel Round)'],
        };
      }
      const defLast = input.defender.lastDamageTakenThisRound;
      if (!defLast || defLast.amount <= 0) return null;
      const attackerMismatch = Boolean(
        defLast.attackerId && defLast.attackerId !== input.attacker.instanceId,
      );
      if (attackerMismatch && !input.masterOverride) {
        const warningIt = `⚠️ Garanzia: il bersaglio ha subito danni in questo Round ma non da ${input.attacker.nickname} (attivabile con Override Master).`;
        return {
          bonusDice: 0,
          notes: [warningIt],
          warningIt,
        };
      }
      const warningIt =
        attackerMismatch && input.masterOverride
          ? `⚠️ Override Master: bonus di Garanzia applicato nonostante il danno precedente al bersaglio non provenisse da ${input.attacker.nickname}.`
          : undefined;
      return {
        bonusDice: 2,
        notes: [
          'Garanzia (+2 bersaglio già danneggiato nel Round)',
          ...(warningIt ? [warningIt] : []),
        ],
        ...(warningIt ? { warningIt } : {}),
      };
    },
  },
  {
    id: 'sfogarabbia',
    resolveDynamicBonus: (input) =>
      input.statLoweredThisRound
        ? {
            bonusDice: 3,
            notes: ['Sfogarabbia (+3 statistica abbassata nel Round)'],
          }
        : null,
  },
  {
    id: 'picchia-duro',
    resolveDynamicBonus: (input) => {
      const allies = Math.max(
        0,
        Math.min(3, Math.floor(input.assistingAlliesCount ?? 0)),
      );
      if (allies <= 0) return null;
      const bonus = allies * 2;
      return {
        bonusDice: bonus,
        notes: [
          `Picchia Duro (+${bonus} per ${allies} ${allies === 1 ? 'alleato' : 'alleati'})`,
        ],
      };
    },
  },
  {
    id: 'irregolaser',
    resolveDynamicBonus: (input) => {
      if (input.terrain === 'misty') {
        return {
          bonusDice: 0,
          notes: ['Irregolaser (Potenza 0 per Campo Nebbioso)'],
        };
      }
      const rng = input.rng ?? Math.random;
      const rolledPower = Math.max(1, Math.min(6, Math.floor(rng() * 6) + 1));
      return {
        bonusDice: rolledPower,
        notes: [`Irregolaser (Potenza casuale: ${rolledPower} da 1d6)`],
      };
    },
  },
  {
    id: 'magnitudo',
    resolveDynamicBonus: (input) => {
      const rng = input.rng ?? Math.random;
      const rolledPower = Math.max(1, Math.min(6, Math.floor(rng() * 6) + 1));
      return {
        bonusDice: rolledPower,
        notes: [`Magnitudo (Potenza casuale: ${rolledPower} da 1d6)`],
      };
    },
  },

  // --- Existing dynamic bonus formulas ---
  {
    id: 'facciata',
    resolveDynamicBonus: (input) =>
      hasPermanentStatusProblem(input.attacker.statuses)
        ? {
            bonusDice: 3,
            ignoreBurnPenalty: true,
            notes: ['Facciata (+3 Stato alterato)'],
          }
        : null,
  },
  {
    id: 'sciagura',
    resolveDynamicBonus: (input) =>
      hasPermanentStatusProblem(input.defender.statuses)
        ? {
            bonusDice: 2,
            notes: ['Sciagura (+2 bersaglio con Stato alterato)'],
          }
        : null,
  },
  {
    id: 'velenoshock',
    resolveDynamicBonus: (input) =>
      input.defender.statuses.some(
        (s) => s.id === 'poison' || s.id === 'badlyPoisoned',
      )
        ? {
            bonusDice: 2,
            notes: ['Velenoshock (+2 bersaglio Avvelenato)'],
          }
        : null,
  },
  {
    id: 'acrobazia',
    resolveDynamicBonus: (input) =>
      isHeldItemActive(input.attacker)
        ? {
            bonusDice: -2,
            notes: ['Acrobazia (−2 strumento attivo)'],
          }
        : null,
  },
  {
    id: 'vortexpalla',
    resolveDynamicBonus: (input) => {
      const bonus = Math.min(
        5,
        Math.max(0, input.defenderDexterity - input.attackerDexterity),
      );
      return bonus > 0
        ? {
            bonusDice: bonus,
            notes: [`Vortexpalla (+${bonus} Destrezza avversaria)`],
          }
        : null;
    },
  },
  {
    id: 'energisfera',
    aliases: ['elettrobolla'],
    resolveDynamicBonus: (input) => {
      const bonus = Math.min(
        4,
        Math.max(0, input.attackerDexterity - input.defenderDexterity),
      );
      return bonus > 0
        ? {
            bonusDice: bonus,
            notes: [
              `${input.move.nameIt || 'Energisfera'} (+${bonus} vantaggio Destrezza)`,
            ],
          }
        : null;
    },
  },
  {
    id: 'laccioerboso',
    isWeightMove: true,
    resolveDynamicBonus: (input) => {
      if (!input.defenderSpecies) return null;
      const bonus = Math.min(
        4,
        Math.floor(Math.max(0, input.defenderSpecies.weightKg) / 50),
      );
      return bonus > 0
        ? {
            bonusDice: bonus,
            notes: [
              `Laccioerboso (+${bonus} peso bersaglio ${input.defenderSpecies.weightKg} kg)`,
            ],
          }
        : null;
    },
  },
  {
    id: 'colpo-basso',
    isWeightMove: true,
    resolveDynamicBonus: resolveWeightDiffBonus,
  },
  {
    id: 'pesobomba',
    isWeightMove: true,
    resolveDynamicBonus: resolveWeightDiffBonus,
  },
  {
    id: 'marchiafuoco',
    isWeightMove: true,
    resolveDynamicBonus: resolveWeightDiffBonus,
  },
  {
    id: 'veicolaforza',
    aliases: ['tracotanza'],
    resolveDynamicBonus: (input) => {
      const bonus = Math.min(7, sumPositiveStatModifiers(input.attackerModifiers));
      return bonus > 0
        ? {
            bonusDice: bonus,
            notes: [`${input.move.nameIt} (+${bonus} aumenti statistiche)`],
          }
        : null;
    },
  },
  {
    id: 'punizione',
    resolveDynamicBonus: (input) => {
      const bonus = Math.min(7, sumPositiveStatModifiers(input.defenderModifiers));
      return bonus > 0
        ? {
            bonusDice: bonus,
            notes: [`Punizione (+${bonus} aumenti avversari)`],
          }
        : null;
    },
  },
  {
    id: 'privazione',
    resolveDynamicBonus: (input) =>
      isHeldItemActive(input.defender) &&
      isItemRemovableByKnockOff(input.defender.heldItem, input.itemsMap)
        ? {
            bonusDice: 2,
            knockOffDefenderItem: true,
            notes: ['Privazione (+2 strumento rimovibile)'],
          }
        : null,
  },
  {
    id: 'slavina',
    resolveDynamicBonus: (input) => {
      let bonusDice = 0;
      const notes: string[] = [];
      let warningIt: string | undefined;

      if (input.weather === 'snow') {
        bonusDice += 2;
        notes.push(`${input.move.nameIt || 'Slavina'} (+2 Neve)`);
      }

      const dmgBonus = resolveTargetDamageTakenBonus(
        input,
        'danno subito nel Round',
      );
      if (dmgBonus.bonusDice) {
        bonusDice += dmgBonus.bonusDice;
      }
      if (dmgBonus.notes && dmgBonus.notes.length > 0) {
        notes.push(...dmgBonus.notes);
      }
      if (dmgBonus.warningIt) {
        warningIt = dmgBonus.warningIt;
      }

      return {
        bonusDice,
        notes,
        ...(warningIt ? { warningIt } : {}),
      };
    },
  },
  {
    id: 'vendetta',
    resolveDynamicBonus: (input) => {
      const last =
        input.lastDamageTaken ??
        (input.attacker.lastDamageTakenThisRound as
          | LastDamageTakenRecord
          | undefined);
      return last && last.amount > 0
        ? {
            bonusDice: 2,
            notes: [`${input.move.nameIt} (+2 danno subito nel Round)`],
          }
        : null;
    },
  },

  // --- Post-move field cleanup, persistent effects & special setups ---
  {
    id: 'rapigiro',
    resolvePostMove: (input, result) => {
      result.clearAttackerHazards = true;
      result.clearTerrain = true;
      result.clearAttackerTrapped = true;
      result.clearAttackerLeechSeed = true;
      result.attackerStatChanges = { dexterity: 1 };
      result.eventsIt.push(
        `Rapigiro rimuove Trappole, Campi (Terrain), Intrappolamento e Parassiseme dal lato di ${input.attacker.nickname} (+1 Destrezza).`,
      );
    },
  },
  {
    id: 'scacciabruma',
    aliases: ['defog'],
    resolvePostMove: (_input, result) => {
      result.clearAllHazards = true;
      result.clearAllScreens = true;
      result.clearTerrain = true;
      result.eventsIt.push(
        'Scacciabruma rimuove tutti gli Schermi, le Trappole e i Campi (Terrain) dal Campo di Lotta.',
      );
    },
  },
  {
    id: 'glitturbine',
    aliases: ['mortal-spin'],
    resolvePostMove: (input, result) => {
      result.clearAttackerHazards = true;
      result.clearTerrain = true;
      result.clearAttackerTrapped = true;
      result.clearAttackerLeechSeed = true;
      result.eventsIt.push(
        `Glitturbine rimuove Trappole, Campi (Terrain), Danno Continuo/Intrappolamento e Parassiseme dal lato di ${input.attacker.nickname} [p. 539].`,
      );
    },
  },
  {
    id: 'pulizie',
    aliases: ['tidy-up'],
    resolvePostMove: (_input, result) => {
      result.clearAllHazards = true;
      result.clearAllSubstitutes = true;
      result.eventsIt.push(
        'Pulizie rimuove tutte le Trappole all’Entrata in Campo e i Sostituti dal Campo di Lotta [p. 514].',
      );
    },
  },
  {
    id: 'ferrorullo',
    aliases: ['steel-roller'],
    resolveDynamicBonus: (input) => {
      const hasTerrain = Boolean(input.terrain && input.terrain !== 'none');
      if (!hasTerrain && !input.masterOverride) {
        const warningIt =
          '⚠️ Ferrorullo fallisce: nessun Campo attivo (Terrain) sul Campo di Lotta [p. 457] (attivabile con Override Master).';
        return {
          bonusDice: 0,
          notes: [warningIt],
          warningIt,
          moveFailed: true,
        };
      }
      if (!hasTerrain && input.masterOverride) {
        const warningIt =
          '⚠️ Override Master: Ferrorullo consentita nonostante non vi sia alcun Campo attivo [p. 457].';
        return {
          bonusDice: 0,
          notes: [warningIt],
          warningIt,
        };
      }
      return null;
    },
    resolvePostMove: (input, result) => {
      const hasTerrain = Boolean(input.terrain && input.terrain !== 'none');
      if (!hasTerrain && !input.masterOverride) {
        const warningIt =
          '⚠️ Ferrorullo fallisce: nessun Campo attivo (Terrain) sul Campo di Lotta [p. 457] (attivabile con Override Master).';
        result.warningIt = warningIt;
        result.eventsIt.push(warningIt);
        return;
      }
      result.clearTerrain = true;
      if (!hasTerrain && input.masterOverride) {
        const warningIt =
          '⚠️ Override Master: Ferrorullo rimuove i Campi nonostante nessun Campo attivo [p. 457].';
        result.warningIt = warningIt;
        result.eventsIt.push(warningIt);
        return;
      }
      result.eventsIt.push(
        'Ferrorullo rimuove ogni Campo (Terrain) attivo sul Campo di Lotta [p. 457].',
      );
    },
  },
  {
    id: 'vortighiaccio',
    aliases: ['ice-spinner'],
    resolvePostMove: (_input, result) => {
      result.clearTerrain = true;
      result.clearAllHazards = true;
      result.clearAllScreens = true;
      result.eventsIt.push(
        'Vortighiaccio rimuove ogni Effetto di Campo e Campo (Terrain) attivo sul Campo di Lotta [p. 496].',
      );
    },
  },
  {
    id: 'nube',
    resolvePostMove: (_input, result) => {
      result.resetAllStatModifiers = true;
      result.eventsIt.push(
        'Nube azzera tutti gli aumenti e le riduzioni delle statistiche in Campo.',
      );
    },
  },
  {
    id: 'pulifumo',
    resolvePostMove: (input, result) => {
      result.resetDefenderStatModifiers = true;
      result.eventsIt.push(
        `Pulifumo azzera i modificatori statistici di ${input.defender?.nickname ?? 'il bersaglio'}.`,
      );
    },
  },
  {
    id: 'ventoincoda',
    resolvePostMove: (input, result) => {
      result.setAttackerTailwindRounds = 4;
      result.eventsIt.push(
        `Ventoincoda attiva un vento favorevole sul lato di ${input.attacker.nickname} (+2 Destrezza per 4 Round).`,
      );
    },
  },
  {
    id: 'leech-seed',
    aliases: ['parassiseme'],
    resolvePostMove: (input, result, { effDefenderTypes }) => {
      if (effDefenderTypes.includes('Grass')) {
        result.eventsIt.push(
          `${input.defender?.nickname ?? 'Il bersaglio'} (Tipo Erba) è immune a Parassiseme!`,
        );
      } else {
        result.applyLeechSeedToDefender = true;
        result.eventsIt.push(
          `${input.defender?.nickname ?? 'Il bersaglio'} è infettato da Parassiseme!`,
        );
      }
    },
  },
  {
    id: 'panciamburo',
    resolvePostMove: (input, result, { resolvedAttackerMaxHp }) => {
      const damageDicePool = Math.max(1, Math.floor(resolvedAttackerMaxHp / 2));
      const selfDamageRoll = rollDicePool(
        damageDicePool,
        input.rng ?? Math.random,
      );
      result.attackerSelfHpCost = selfDamageRoll.successes;
      result.attackerStatChanges = { strength: 3 };
      result.eventsIt.push(
        `Panciamburo: ${input.attacker.nickname} tira ${damageDicePool} d6 di danno neutrale a sé stesso (${selfDamageRoll.successes} ${selfDamageRoll.successes === 1 ? 'danno subito' : 'danni subiti'}) e aumenta la Forza di +3!`,
      );
    },
  },
  {
    id: 'gettaguscio',
    resolvePostMove: (input, result) => {
      result.attackerStatChanges = {
        strength: 2,
        special: 2,
        dexterity: 2,
        defense: -2,
        spDefense: -2,
      };
      result.eventsIt.push(
        `Gettaguscio: ${input.attacker.nickname} ottiene +2 Forza/Speciale/Destrezza e −2 Difesa/Dif. Sp.!`,
      );
    },
  },
  {
    id: 'maledizione',
    aliases: ['maledizione-non-spettro'],
    resolvePostMove: (
      input,
      result,
      { resolvedAttackerMaxHp, effAttackerTypes },
    ) => {
      const id = normMoveId(input.move.id);
      const isGhostCurse =
        id === 'maledizione' && effAttackerTypes.includes('Ghost');
      if (isGhostCurse) {
        const damageDicePool = Math.max(
          1,
          Math.floor(resolvedAttackerMaxHp / 2),
        );
        const selfDamageRoll = rollDicePool(
          damageDicePool,
          input.rng ?? Math.random,
        );
        result.attackerSelfHpCost = selfDamageRoll.successes;
        result.applyCurseToDefender = true;
        result.eventsIt.push(
          `Maledizione (Spettro): ${input.attacker.nickname} tira ${damageDicePool} d6 di danno neutrale (${selfDamageRoll.successes} ${selfDamageRoll.successes === 1 ? 'danno subito' : 'danni subiti'}) e maledice ${input.defender?.nickname ?? 'il bersaglio'} (−1 successo a tutti i tiri finché non viene rimossa)!`,
        );
      } else {
        result.attackerStatChanges = {
          strength: 1,
          defense: 1,
          dexterity: -1,
        };
        result.eventsIt.push(
          `Maledizione: ${input.attacker.nickname} ottiene +1 Forza, +1 Difesa e −1 Destrezza.`,
        );
      }
    },
  },
];

export const MOVE_FORMULA_CANONICAL_IDS: ReadonlySet<string> = new Set(
  REGISTRY_ENTRIES.map((spec) => spec.id),
);

// Declarative post-move clear move-ID allowlists shared with Live Room validation
// (`src/services/roomHelpers/combatValidation.ts`).
export const CLEAR_ALL_HAZARDS_MOVE_IDS: ReadonlySet<string> = new Set([
  'scacciabruma',
  'defog',
  'pulizie',
  'tidy-up',
  'vortighiaccio',
  'ice-spinner',
]);

export const CLEAR_ALL_SCREENS_CANONICAL_MOVE_IDS: ReadonlySet<string> = new Set([
  'scacciabruma',
  'vortighiaccio',
  'breccia',
  'psicozanna',
  'scatenatoro',
]);

/**
 * Legacy and English aliases for screen-clearing moves preserved for backward
 * compatibility with older saved rooms and unit tests. Canonical dataset IDs
 * live in `CLEAR_ALL_SCREENS_CANONICAL_MOVE_IDS`.
 */
export const CLEAR_ALL_SCREENS_LEGACY_ALIASES: ReadonlySet<string> = new Set([
  'defog',
  'ice-spinner',
  'brick-break',
  'psychic-fangs',
  'ira-funesta',
  'raging-bull',
]);

export const CLEAR_ALL_SCREENS_MOVE_IDS: ReadonlySet<string> = new Set([
  ...CLEAR_ALL_SCREENS_CANONICAL_MOVE_IDS,
  ...CLEAR_ALL_SCREENS_LEGACY_ALIASES,
]);

export const CLEAR_DEFENDER_SCREENS_CANONICAL_MOVE_IDS: ReadonlySet<string> =
  new Set(['breccia', 'psicozanna', 'scatenatoro']);

export const CLEAR_DEFENDER_SCREENS_LEGACY_ALIASES: ReadonlySet<string> =
  new Set(['brick-break', 'psychic-fangs', 'ira-funesta', 'raging-bull']);

export const CLEAR_DEFENDER_SCREENS_MOVE_IDS: ReadonlySet<string> = new Set([
  ...CLEAR_DEFENDER_SCREENS_CANONICAL_MOVE_IDS,
  ...CLEAR_DEFENDER_SCREENS_LEGACY_ALIASES,
]);

export const CLEAR_ATTACKER_HAZARDS_MOVE_IDS: ReadonlySet<string> = new Set([
  'rapigiro',
  'rapid-spin',
  'glitturbine',
  'mortal-spin',
]);

export const CLEAR_TERRAIN_MOVE_IDS: ReadonlySet<string> = new Set([
  'rapigiro',
  'rapid-spin',
  'scacciabruma',
  'defog',
  'glitturbine',
  'mortal-spin',
  'ferrorullo',
  'steel-roller',
  'vortighiaccio',
  'ice-spinner',
]);

export const CLEAR_ALL_SUBSTITUTES_MOVE_IDS: ReadonlySet<string> = new Set([
  'pulizie',
  'tidy-up',
]);

export const CLEAR_DEFENDER_SHIELD_MOVE_IDS: ReadonlySet<string> = new Set([
  'fintoattacco',
  'feint',
]);

export const MOVE_FORMULA_REGISTRY: Readonly<Record<string, MoveFormulaSpec>> =
  Object.freeze(
    REGISTRY_ENTRIES.reduce<Record<string, MoveFormulaSpec>>((acc, spec) => {
      acc[spec.id] = spec;
      if (spec.aliases) {
        for (const alias of spec.aliases) {
          acc[alias] = spec;
        }
      }
      return acc;
    }, {}),
  );

export function getMoveFormulaSpec(moveId: string): MoveFormulaSpec | undefined {
  return MOVE_FORMULA_REGISTRY[normMoveId(moveId)];
}

export function resolveSpecialDamageFormula(
  input: SpecialDamageFormulaInput,
): SpecialFixedDamageResult | null {
  const spec = getMoveFormulaSpec(input.move.id);
  if (!spec?.resolveSpecialDamage) return null;

  const resolvedAttackerMaxHp = resolvePokemonMaxHp(
    input.attacker,
    input.attackerMaxHp,
    input.attackerSpecies,
    input.defenseMode,
  );
  const resolvedDefenderMaxHp = resolvePokemonMaxHp(
    input.defender,
    input.defenderMaxHp,
    input.defenderSpecies,
    input.defenseMode,
  );

  return spec.resolveSpecialDamage(input, {
    resolvedAttackerMaxHp,
    resolvedDefenderMaxHp,
  });
}

// ---------------------------------------------------------------------------
// 4. Bonus / Malus Dinamici alla Riserva Danni
// ---------------------------------------------------------------------------

export function resolveDynamicMoveBonus(
  input: DynamicMoveBonusInput,
): DynamicMoveBonusResult {
  const { move, attacker, defender } = input;
  const spec = getMoveFormulaSpec(move.id);
  let bonusDice = 0;
  const notes: string[] = [];
  let knockOffDefenderItem = false;
  let ignoreBurnPenalty = false;
  let moveFailed = false;
  let applyLethalDamage: number | undefined;
  let warningIt: string | undefined;

  if (spec?.isWeightMove) {
    const maxWeightCheck = checkMaxImmunity(
      input.defenderTransform,
      'weight_move',
      {
        masterOverride: input.masterOverride,
        targetName: defender.nickname,
        moveName: move.nameIt,
      },
    );
    if (maxWeightCheck.blocked) {
      const reason =
        maxWeightCheck.reasonIt ??
        `${defender.nickname} in forma Max è immune alle mosse basate sul peso (${move.nameIt}).`;
      return {
        bonusDice: 0,
        notes: [reason],
        knockOffDefenderItem: false,
        ignoreBurnPenalty: false,
        blockedByMaxImmunity: true,
        blockedReasonIt: reason,
      };
    }
    if (maxWeightCheck.overriddenByMaster && maxWeightCheck.warningIt) {
      warningIt = maxWeightCheck.warningIt;
      notes.push(maxWeightCheck.warningIt);
    }
  }

  if (spec?.resolveDynamicBonus) {
    const resolvedAttackerMaxHp = resolvePokemonMaxHp(
      attacker,
      input.attackerMaxHp,
      input.attackerSpecies,
      input.defenseMode,
    );
    const resolvedDefenderMaxHp = resolvePokemonMaxHp(
      defender,
      input.defenderMaxHp,
      input.defenderSpecies,
      input.defenseMode,
    );
    const delta = spec.resolveDynamicBonus(input, {
      resolvedAttackerMaxHp,
      resolvedDefenderMaxHp,
    });
    if (delta) {
      if (typeof delta.bonusDice === 'number') {
        bonusDice += delta.bonusDice;
      }
      if (delta.notes && delta.notes.length > 0) {
        notes.push(...delta.notes);
      }
      if (delta.knockOffDefenderItem) {
        knockOffDefenderItem = true;
      }
      if (delta.ignoreBurnPenalty) {
        ignoreBurnPenalty = true;
      }
      if (delta.moveFailed) {
        moveFailed = true;
      }
      if (delta.applyLethalDamage) {
        applyLethalDamage = Math.max(
          applyLethalDamage ?? 0,
          delta.applyLethalDamage,
        );
      }
      if (delta.warningIt) {
        warningIt = warningIt ? `${warningIt} ${delta.warningIt}` : delta.warningIt;
      }
    }
  }

  return {
    bonusDice,
    notes,
    knockOffDefenderItem,
    ignoreBurnPenalty,
    ...(moveFailed ? { moveFailed: true } : {}),
    ...(applyLethalDamage ? { applyLethalDamage } : {}),
    ...(warningIt ? { warningIt } : {}),
  };
}

// ---------------------------------------------------------------------------
// 5. Pulizia Campo, Effetti Persistenti & Setup Speciali
// ---------------------------------------------------------------------------

export function resolveSpecialPostMoveEffects(
  input: SpecialPostMoveInput,
): SpecialPostMoveFieldResult {
  const {
    move,
    attacker,
    attackerMaxHp,
    attackerSpecies,
    attackerTransform,
    defenderTransform,
  } = input;

  const resolvedAttackerMaxHp = resolvePokemonMaxHp(
    attacker,
    attackerMaxHp,
    attackerSpecies,
    input.defenseMode,
  );

  const effAttackerTypes: PokemonType[] =
    attackerTransform?.kind === 'terastallize' && attackerTransform.teraType
      ? [attackerTransform.teraType]
      : (input.attackerTypes ?? []);

  const effDefenderTypes: PokemonType[] =
    defenderTransform?.kind === 'terastallize' && defenderTransform.teraType
      ? [defenderTransform.teraType]
      : (input.defenderTypes ?? []);

  const result: SpecialPostMoveFieldResult = {
    clearAttackerHazards: false,
    clearAllHazards: false,
    clearAllScreens: false,
    clearDefenderScreens: false,
    clearTerrain: false,
    clearAllSubstitutes: false,
    clearDefenderShield: false,
    clearAttackerTrapped: false,
    clearAttackerLeechSeed: false,
    resetAllStatModifiers: false,
    resetDefenderStatModifiers: false,
    setAttackerTailwindRounds: 0,
    applyLeechSeedToDefender: false,
    applyCurseToDefender: false,
    markDefenderHitByCatastrofe: false,
    removeDefenderGroundImmunity: false,
    attackerSelfHpCost: 0,
    attackerStatChanges: {},
    eventsIt: [],
  };

  const spec = getMoveFormulaSpec(move.id);
  if (spec?.resolvePostMove) {
    spec.resolvePostMove(input, result, {
      resolvedAttackerMaxHp,
      effAttackerTypes,
      effDefenderTypes,
    });
  }

  return result;
}

export function tickTailwindRounds(battlefield: BattlefieldState): BattlefieldState {
  const nextAtk = Math.max(0, (battlefield.attackerTailwindRounds ?? 0) - 1);
  const nextDef = Math.max(0, (battlefield.defenderTailwindRounds ?? 0) - 1);
  return {
    ...battlefield,
    attackerTailwindRounds: nextAtk,
    defenderTailwindRounds: nextDef,
  };
}

// ---------------------------------------------------------------------------
// 5. v3.0.0 Blocco 3.0-A: Sostituto, Staffetta, Ultimocanto, Trasformazione
// ---------------------------------------------------------------------------

const SUBSTITUTE_MOVE_IDS = new Set(['sostituto', 'substitute']);
const BATON_PASS_MOVE_IDS = new Set(['staffetta', 'baton-pass']);
const PERISH_SONG_MOVE_IDS = new Set(['ultimocanto', 'perish-song']);
const TRANSFORM_MOVE_IDS = new Set(['trasformazione', 'transform']);

/** Corebook 3.0 ITA (sostituto): "Infligge 2 Danni all'Utilizzatore. Crea un Sostituto diversivo con 2 PS". */
const SUBSTITUTE_HP_COST = 2;
const SUBSTITUTE_DOLL_HP = 2;

export function isSubstituteMove(move: Pick<MoveData, 'id'>): boolean {
  return SUBSTITUTE_MOVE_IDS.has(move.id.trim().toLowerCase());
}

export function isBatonPassMove(move: Pick<MoveData, 'id'>): boolean {
  return BATON_PASS_MOVE_IDS.has(move.id.trim().toLowerCase());
}

export function isPerishSongMove(move: Pick<MoveData, 'id'>): boolean {
  return PERISH_SONG_MOVE_IDS.has(move.id.trim().toLowerCase());
}

export function isTransformMove(move: Pick<MoveData, 'id'>): boolean {
  return TRANSFORM_MOVE_IDS.has(move.id.trim().toLowerCase());
}

/**
 * Checks whether a move bypasses an active Substitute doll.
 * Sound moves, Infiltrator (Intrapasso, honoring Gas Reagente via `fieldContext`),
 * and self/battlefield moves bypass Substitute.
 */
export function doesMoveBypassSubstitute(
  move: Pick<MoveData, 'id' | 'target' | 'isSound' | 'isPunch' | 'isBullet' | 'isWind'>,
  attacker?: Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId'>,
  attackerAbilityId?: string,
  fieldContext?: AbilityFieldContext,
): boolean {
  if (move.target === 'self' || move.target === 'battlefield') {
    return true;
  }
  if (getMoveFormulaSpec(move.id)?.bypassesSubstitute) {
    return true;
  }
  if (getEffectiveMoveFlags(move).isSound) {
    return true;
  }
  if (attacker && getEffectiveAbilityId(attacker, fieldContext) === 'infiltrator') {
    return true;
  }
  if (
    attackerAbilityId &&
    getEffectiveAbilityId({ abilityId: attackerAbilityId }, fieldContext) ===
      'infiltrator'
  ) {
    return true;
  }
  return false;
}

export interface CreateSubstituteResult {
  ok: boolean;
  updatedPokemon: PokemonInstance;
  substituteHp: number;
  hpSpent: number;
  noteIt: string;
}

/**
 * Creates a Substitute doll according to Pokérole 3.0 ITA:
 * spends 2 HP (must leave creator with at least 1 HP) and sets substituteHp = 2.
 */
export function createSubstituteForPokemon(
  pokemon: PokemonInstance,
  maxHp?: number,
): CreateSubstituteResult {
  if ((pokemon.substituteHp ?? 0) > 0) {
    return {
      ok: false,
      updatedPokemon: pokemon,
      substituteHp: pokemon.substituteHp ?? 0,
      hpSpent: 0,
      noteIt: `${pokemon.nickname} ha già un Sostituto attivo (${pokemon.substituteHp} PS).`,
    };
  }
  if (
    pokemon.currentHp <= SUBSTITUTE_HP_COST ||
    (maxHp !== undefined && maxHp <= SUBSTITUTE_HP_COST)
  ) {
    return {
      ok: false,
      updatedPokemon: pokemon,
      substituteHp: 0,
      hpSpent: 0,
      noteIt: `${pokemon.nickname} non ha abbastanza PS per creare un Sostituto (richiede più di ${SUBSTITUTE_HP_COST} PS).`,
    };
  }
  const updatedPokemon: PokemonInstance = {
    ...pokemon,
    currentHp: pokemon.currentHp - SUBSTITUTE_HP_COST,
    substituteHp: SUBSTITUTE_DOLL_HP,
  };
  return {
    ok: true,
    updatedPokemon,
    substituteHp: SUBSTITUTE_DOLL_HP,
    hpSpent: SUBSTITUTE_HP_COST,
    noteIt: `${pokemon.nickname} sacrifica ${SUBSTITUTE_HP_COST} PS e crea un Sostituto da ${SUBSTITUTE_DOLL_HP} PS!`,
  };
}

export interface AbsorbSubstituteDamageResult {
  absorbedBySubstitute: boolean;
  substituteBroken: boolean;
  remainingSubstituteHp: number;
  damageToRealPokemon: number;
  updatedDefender: PokemonInstance;
  noteIt?: string;
}

export function absorbDamageWithSubstitute(
  defender: PokemonInstance,
  incomingDamage: number,
  options?: { bypassSubstitute?: boolean },
): AbsorbSubstituteDamageResult {
  const currentSubHp = Math.max(0, defender.substituteHp ?? 0);
  const safeDamage = Math.max(0, Math.floor(incomingDamage));

  if (currentSubHp <= 0 || options?.bypassSubstitute) {
    return {
      absorbedBySubstitute: false,
      substituteBroken: false,
      remainingSubstituteHp: currentSubHp,
      damageToRealPokemon: safeDamage,
      updatedDefender: defender,
    };
  }

  const nextSubHp = Math.max(0, currentSubHp - safeDamage);
  const broken = nextSubHp === 0;
  const updatedDefender: PokemonInstance = { ...defender };
  if (broken) {
    delete updatedDefender.substituteHp;
  } else {
    updatedDefender.substituteHp = nextSubHp;
  }

  return {
    absorbedBySubstitute: true,
    substituteBroken: broken,
    remainingSubstituteHp: nextSubHp,
    damageToRealPokemon: 0,
    updatedDefender,
    noteIt: broken
      ? `Il Sostituto di ${defender.nickname} assorbe ${safeDamage} ${safeDamage === 1 ? 'danno' : 'danni'} e va in frantumi!`
      : `Il Sostituto di ${defender.nickname} assorbe ${safeDamage} ${safeDamage === 1 ? 'danno' : 'danni'} (${nextSubHp} PS rimasti).`,
  };
}

// --- Staffetta (Baton Pass) ---

export interface BatonPassPayload {
  outgoingPokemonId?: string;
  statModifiers: StatModifiers;
  modifierChannels?: DetailedStatModifiers;
  substituteHp?: number;
  isSeeded?: boolean;
  perishSongRounds?: number;
  summaryNotesIt: string[];
}

const MAX_BATON_PASS_STAT_STAGE = 6;
const MAX_BATON_PASS_STAT_CHANNEL = 3;

function collectBatonPassBoosts(
  modifiers: StatModifiers | undefined,
  channels: DetailedStatModifiers | undefined,
): { statModifiers: StatModifiers; modifierChannels: DetailedStatModifiers } {
  const statModifiers: StatModifiers = {};
  const modifierChannels: DetailedStatModifiers = {};

  if (channels) {
    for (const [k, ch] of Object.entries(channels) as Array<
      [keyof StatModifiers, DetailedStatModifiers[keyof StatModifiers]]
    >) {
      const buff = ch?.buff;
      if (typeof buff === 'number' && Number.isFinite(buff) && buff > 0) {
        const clamped = Math.min(MAX_BATON_PASS_STAT_CHANNEL, Math.trunc(buff));
        if (clamped > 0) {
          modifierChannels[k] = { buff: clamped, debuff: 0 };
          statModifiers[k] = clamped;
        }
      }
    }
  }

  for (const [k, v] of Object.entries(modifiers ?? {}) as Array<
    [keyof StatModifiers, number | undefined]
  >) {
    if (
      typeof v === 'number' &&
      Number.isFinite(v) &&
      v > 0 &&
      statModifiers[k] === undefined
    ) {
      const clampedStage = Math.min(MAX_BATON_PASS_STAT_STAGE, Math.trunc(v));
      if (clampedStage > 0) {
        statModifiers[k] = clampedStage;
        if (channels) {
          modifierChannels[k] = {
            buff: Math.min(MAX_BATON_PASS_STAT_CHANNEL, clampedStage),
            debuff: 0,
          };
        }
      }
    }
  }

  return { statModifiers, modifierChannels };
}

export function extractBatonPassPayload(
  outgoingPokemon: PokemonInstance,
  outgoingModifiers: StatModifiers = {},
  outgoingChannels?: DetailedStatModifiers,
): BatonPassPayload {
  const { statModifiers, modifierChannels } = collectBatonPassBoosts(
    outgoingModifiers,
    outgoingChannels,
  );

  const summaryNotesIt: string[] = [];
  const modEntries = Object.entries(statModifiers).filter(([, v]) => (v ?? 0) > 0);
  if (modEntries.length > 0) {
    summaryNotesIt.push(
      `Incrementi attributi trasferiti (${modEntries
        .map(([k, v]) => `${k} +${v}`)
        .join(', ')})`,
    );
  }

  return {
    ...(outgoingPokemon?.instanceId
      ? { outgoingPokemonId: outgoingPokemon.instanceId }
      : {}),
    statModifiers,
    ...(Object.keys(modifierChannels).length > 0
      ? { modifierChannels }
      : {}),
    summaryNotesIt,
  };
}

export interface ApplyBatonPassResult {
  updatedPokemon: PokemonInstance;
  updatedOutgoingPokemon?: PokemonInstance;
  outgoingBoostLockRecipientId: string;
  nextModifiers: StatModifiers;
  nextModifierChannels?: DetailedStatModifiers;
  logNotesIt: string[];
}

export function applyBatonPassPayload(
  incomingPokemon: PokemonInstance,
  payload: BatonPassPayload,
  outgoingPokemon?: PokemonInstance,
): ApplyBatonPassResult {
  const updatedPokemon: PokemonInstance = {
    ...incomingPokemon,
  };
  const updatedOutgoingPokemon: PokemonInstance | undefined = outgoingPokemon
    ? {
        ...outgoingPokemon,
        batonPassBoostLockRecipientId: incomingPokemon.instanceId,
      }
    : undefined;

  const { statModifiers: nextModifiers, modifierChannels: nextModifierChannels } =
    collectBatonPassBoosts(payload.statModifiers, payload.modifierChannels);

  const logNotesIt =
    payload.summaryNotesIt.length > 0
      ? [`Staffetta -> ${incomingPokemon.nickname}: ${payload.summaryNotesIt.join('; ')}.`]
      : [`Staffetta -> ${incomingPokemon.nickname}: nessun incremento di attributi da trasferire.`];
  if (updatedOutgoingPokemon) {
    logNotesIt.push(
      `Vincolo Staffetta attivo su ${updatedOutgoingPokemon.nickname}: non può incrementare i propri Attributi finché ${incomingPokemon.nickname} non sviene o non termina la scena.`,
    );
  }

  return {
    updatedPokemon,
    ...(updatedOutgoingPokemon ? { updatedOutgoingPokemon } : {}),
    outgoingBoostLockRecipientId: incomingPokemon.instanceId,
    nextModifiers,
    ...(Object.keys(nextModifierChannels).length > 0
      ? { nextModifierChannels }
      : {}),
    logNotesIt,
  };
}

export interface BatonPassBoostLockCheckResult {
  locked: boolean;
  blocked: boolean;
  overriddenByMaster: boolean;
  recipientId?: string;
  warningIt?: string;
}

/**
 * Corebook v3.0 ITA [p. 519] (Staffetta):
 * "L'Utilizzatore non può incrementare i propri Attributi fino alla fine della scena
 * o fino a quando il Pokémon sostituito non sviene."
 * Supports Master override with a clear Italian soft warning.
 */
export function checkBatonPassSelfBoostLock(
  pokemon: Pick<PokemonInstance, 'nickname' | 'batonPassBoostLockRecipientId'>,
  options?: {
    isSelfInflicted?: boolean;
    statDelta?: number;
    changes?: Partial<StatModifiers>;
    masterOverride?: boolean;
  },
): BatonPassBoostLockCheckResult {
  const recipientId = pokemon.batonPassBoostLockRecipientId;
  if (!recipientId) {
    return { locked: false, blocked: false, overriddenByMaster: false };
  }

  const isSelfInflicted = options?.isSelfInflicted ?? true;
  const hasPositiveDelta =
    options?.statDelta !== undefined
      ? options.statDelta > 0
      : options?.changes !== undefined
        ? Object.values(options.changes).some(
            (v) => typeof v === 'number' && v > 0,
          )
        : true;

  if (!isSelfInflicted || !hasPositiveDelta) {
    return {
      locked: true,
      blocked: false,
      overriddenByMaster: false,
      recipientId,
    };
  }

  if (options?.masterOverride) {
    return {
      locked: true,
      blocked: false,
      overriddenByMaster: true,
      recipientId,
      warningIt: `⚠️ Override Master: ignorato il vincolo Staffetta di ${pokemon.nickname} sugli auto-incrementi di Attributi.`,
    };
  }

  return {
    locked: true,
    blocked: true,
    overriddenByMaster: false,
    recipientId,
    warningIt: `⚠️ Vincolo Staffetta: ${pokemon.nickname} non può incrementare i propri Attributi finché il Pokémon sostituito non sviene o non termina la scena (override Master disponibile).`,
  };
}

/** Clears `batonPassBoostLockRecipientId` by key deletion (Firestore-safe) when the recipient faints. */
export function clearBatonPassBoostLockOnRecipientFaint(
  pokemon: PokemonInstance,
  faintedRecipientId: string,
): PokemonInstance {
  if (pokemon.batonPassBoostLockRecipientId !== faintedRecipientId) {
    return pokemon;
  }
  const unlocked: PokemonInstance = { ...pokemon };
  delete unlocked.batonPassBoostLockRecipientId;
  return unlocked;
}

/** Clears `batonPassBoostLockRecipientId` by key deletion (Firestore-safe) when the scene ends. */
export function clearBatonPassBoostLockOnSceneEnd(
  pokemon: PokemonInstance,
): PokemonInstance {
  if (!('batonPassBoostLockRecipientId' in pokemon)) {
    return pokemon;
  }
  const unlocked: PokemonInstance = { ...pokemon };
  delete unlocked.batonPassBoostLockRecipientId;
  return unlocked;
}

// --- Ultimocanto (Perish Song) ---

export interface ApplyPerishSongResult {
  applied: boolean;
  immuneReasonIt?: string;
  updatedPokemon: PokemonInstance;
  noteIt: string;
}

export function applyPerishSongToCombatant(
  pokemon: PokemonInstance,
  actor?: Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId'>,
  actorAbilityId?: string,
  fieldContext?: AbilityFieldContext,
  actorFieldContext?: AbilityFieldContext,
): ApplyPerishSongResult {
  if (pokemon.currentHp <= 0) {
    return {
      applied: false,
      updatedPokemon: pokemon,
      noteIt: `${pokemon.nickname} è già KO e non può essere colpito da Ultimocanto.`,
    };
  }

  const actorIgnoresAbility =
    (actor ? isFullEffectBypassAbility(actor, actorFieldContext) : false) ||
    (actorAbilityId
      ? isFullEffectBypassAbility({ abilityId: actorAbilityId }, actorFieldContext)
      : false);

  if (
    !actorIgnoresAbility &&
    getEffectiveAbilityId(pokemon, fieldContext) === 'soundproof'
  ) {
    return {
      applied: false,
      immuneReasonIt: 'Antisuono',
      updatedPokemon: pokemon,
      noteIt: `${pokemon.nickname} è immune a Ultimocanto grazie ad Antisuono!`,
    };
  }

  if ((pokemon.perishSongRounds ?? 0) > 0) {
    return {
      applied: false,
      updatedPokemon: pokemon,
      noteIt: `${pokemon.nickname} è già sotto l'effetto di Ultimocanto (${pokemon.perishSongRounds} Round rimasti).`,
    };
  }

  return {
    applied: true,
    updatedPokemon: {
      ...pokemon,
      perishSongRounds: 3,
    },
    noteIt: `⏳ ${pokemon.nickname} è colpito da Ultimocanto! Cadrà KO tra 3 Round se non viene sostituito.`,
  };
}

// --- Trasformazione (Transform) ---

export interface ApplyTransformInput {
  actor: PokemonInstance;
  target: PokemonInstance;
  targetSpecies: PokemonSpecies;
  sourceSpecies?: PokemonSpecies;
  actorSpecies?: PokemonSpecies;
  targetModifiers?: StatModifiers;
}

export interface ApplyTransformResult {
  ok: boolean;
  updatedActor: PokemonInstance;
  copiedModifiers?: StatModifiers;
  noteIt: string;
}

export function applyTransformToPokemon(
  input: ApplyTransformInput,
): ApplyTransformResult {
  const { actor, target, targetSpecies, targetModifiers } = input;
  const actorSourceSpecies = input.sourceSpecies ?? input.actorSpecies;

  if (actor.transformedState) {
    return {
      ok: false,
      updatedActor: actor,
      noteIt: `${actor.nickname} è già trasformato in ${actor.transformedState.copiedName}.`,
    };
  }
  if ((target.substituteHp ?? 0) > 0) {
    return {
      ok: false,
      updatedActor: actor,
      noteIt: `Trasformazione fallisce: ${target.nickname} è protetto da un Sostituto.`,
    };
  }
  if (target.transformedState) {
    return {
      ok: false,
      updatedActor: actor,
      noteIt: `Trasformazione fallisce: ${target.nickname} è già trasformato.`,
    };
  }

  const copiedAbilityId = getEffectiveAbilityId(target) || undefined;
  const snapshot: PokemonTransformSnapshot = {
    copiedSpeciesId: targetSpecies.id,
    copiedName: targetSpecies.name || target.nickname,
    copiedTypes: [...targetSpecies.types],
    ...(copiedAbilityId ? { copiedAbilityId } : {}),
    originalSpeciesId: actor.speciesId,
    ...(actorSourceSpecies ? { originalBaseHp: actorSourceSpecies.baseHp } : {}),
    originalAbilityId: actor.abilityId,
    originalMoves: [...actor.knownMoveIds],
    originalAttributes: { ...actor.attributes },
  };

  // Corebook 3.0 ITA [p. 520]: mantiene speciesId e PS massimi originali (via originalAttributes.vitality); copia Attributi, Abilità e Mosse
  const copiedMoves = [...target.knownMoveIds];
  if (
    !copiedMoves.some((m) => TRANSFORM_MOVE_IDS.has(m.trim().toLowerCase())) &&
    actor.knownMoveIds.some((m) => TRANSFORM_MOVE_IDS.has(m.trim().toLowerCase()))
  ) {
    const ownTransform = actor.knownMoveIds.find((m) =>
      TRANSFORM_MOVE_IDS.has(m.trim().toLowerCase()),
    );
    if (ownTransform) copiedMoves.push(ownTransform);
  }

  const updatedActor: PokemonInstance = {
    ...actor,
    knownMoveIds: copiedMoves,
    attributes: {
      ...target.attributes,
    },
    transformedState: snapshot,
  };
  if (copiedAbilityId) {
    updatedActor.volatileAbilityId = copiedAbilityId;
  } else {
    delete updatedActor.volatileAbilityId;
  }

  return {
    ok: true,
    updatedActor,
    ...(targetModifiers ? { copiedModifiers: { ...targetModifiers } } : {}),
    noteIt: `${actor.nickname} si trasforma in ${snapshot.copiedName} (${snapshot.copiedTypes.join('/')}) copiando mosse, abilità e attributi!`,
  };
}

export function revertTransformOnPokemon(pokemon: PokemonInstance): PokemonInstance {
  const snap = pokemon.transformedState;
  if (!snap) return pokemon;
  const reverted: PokemonInstance = {
    ...pokemon,
    speciesId: snap.originalSpeciesId,
    abilityId: snap.originalAbilityId,
    knownMoveIds: [...snap.originalMoves],
    attributes: { ...snap.originalAttributes },
  };
  delete reverted.volatileAbilityId;
  delete reverted.transformedState;
  return reverted;
}

export interface ClearSwitchVolatilesOptions {
  preserveBatonPass?: boolean;
}

/**
 * Resets volatile conditions that clear on switch-out via key deletion
 * (Firestore-safe, zero literal `: undefined`), optionally preserving
 * Baton Pass fields and never touching `sturdyUsedThisScene`.
 */
export function clearSwitchResetVolatiles(
  pokemon: PokemonInstance,
  options?: ClearSwitchVolatilesOptions,
): PokemonInstance {
  const reverted = revertTransformOnPokemon(pokemon);
  const cleaned: PokemonInstance = {
    ...reverted,
    statuses: Array.isArray(reverted.statuses)
      ? reverted.statuses.filter((s) => !isTemporaryStatus(s.id))
      : [],
  };
  const preserveBatonPass = Boolean(options?.preserveBatonPass);

  delete cleaned.flinched;
  delete cleaned.trappedRounds;
  delete cleaned.choiceLockedMoveId;
  delete cleaned.chargingMove;
  delete cleaned.outOfRange;
  delete cleaned.isInfatuated;
  delete cleaned.tauntedRounds;
  delete cleaned.encoreRounds;
  delete cleaned.transformedState;
  delete cleaned.volatileAbilityId;
  delete cleaned.bladeFormeActive;
  delete cleaned.emergencyExitTriggered;
  delete cleaned.lastDamageTakenThisRound;
  delete cleaned.dynamaxExtraHp;
  delete cleaned.groundImmunityRemoved;

  if (!preserveBatonPass) {
    delete cleaned.isSeeded;
    delete cleaned.substituteHp;
    delete cleaned.perishSongRounds;
  }

  return cleaned;
}

