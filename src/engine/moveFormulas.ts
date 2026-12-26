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
  StatModifiers,
  WeatherId,
} from '../types';
import {
  getEffectiveAbilityId,
  hasAbility,
  isFullEffectBypassAbility,
} from './abilities';
import { rollDicePool } from './dice';
import { getHeldItemEffect, isHeldItemActive } from './heldItems';
import { calculateDerivedStats } from './ranks';
import { hasPermanentStatusProblem, isTemporaryStatus } from './statuses';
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

const SOUND_FALLBACK_IDS = new Set([
  'granvoce',
  'ronzio',
  'boato',
  'ultimocanto',
  'coro',
  'eco',
  'ipervoce',
  'psicorumore',
  'canto',
  'strepito',
  'ruggito',
  'supersonico',
  'stridio',
  'ondaboato',
  'voce-incantata',
  'urlo',
]);

const PUNCH_FALLBACK_IDS = new Set([
  'fuocopugno',
  'tuonopugno',
  'gelopugno',
  'centripugno',
  'megapugno',
  'assorbipugno',
  'pugnodombra',
  'martelpugno',
  'meteorpugno',
  'crescipugno',
  'dinamipugno',
  'pugnorapido',
  'stordipugno',
  'cometapugno',
  'palmoforza',
  'pugni-plasma',
  'pugno-furibondo',
  'pugnojet',
  'martelgelo',
  'pugnoscarica',
  'pugnotenebra',
  'pugni-corazzati',
]);

const BULLET_FALLBACK_IDS = new Set([
  'palla-clima',
  'vortexpalla',
  'energipalla',
  'palla-ombra',
  'fangobomba',
  'semebomba',
  'semitraglia',
  'cadutamassi',
  'acidobomba',
  'bombagnete',
  'sferapolline',
  'sferapulsar',
  'focalcolpo',
  'octazooka',
  'uovobomba',
  'pantanobomba',
  'palla-infuocata',
  'palla-gelo',
  'cannonbecco',
  'bomba-sciroppata',
]);

const WIND_FALLBACK_IDS = new Set([
  'ventoincoda',
  'tailwind',
  'raffica',
  'gust',
  'ventargenteo',
  'silver-wind',
  'ventogelato',
  'icy-wind',
  'ventofuoco',
  'ventofuria',
  'tifone',
  'hurricane',
  'tornado',
  'twister',
  'bufera',
  'blizzard',
  'uragano',
  'ondacalda',
  'heat-wave',
  'turbosabbia',
  'sandsear-storm',
  'tempesta-di-sabbia',
  'vortice-sabbia',
  'foglie-tempesta',
  'tempesta-di-petali',
  'petal-blizzard',
  'vento-magico',
  'fairy-wind',
  'scacciabruma',
  'defog',
  'aeroblast',
  'ventoforte',
  'turbine',
  'whirlwind',
  'ventogelido',
  'bleakwind-storm',
  'tempesta-primaverile',
  'springtide-storm',
  'tempesta-elettrica',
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
    isWind: Boolean(move.isWind) || WIND_FALLBACK_IDS.has(id),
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
): PokemonType {
  const id = normMoveId(move.id);
  if (id === 'palla-clima' && weather && weather !== 'none') {
    if (weather === 'sunny' || weather === 'harsh-sunlight') return 'Fire';
    if (weather === 'rain' || weather === 'heavy-rain') return 'Water';
    if (weather === 'sandstorm') return 'Rock';
    if (weather === 'hail' || weather === 'snow') return 'Ice';
  }
  return move.type;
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
// 3. Danno Fisso, Frazionario, Rango & OHKO (Corebook 3.0 ITA)
// ---------------------------------------------------------------------------

export interface SpecialFixedDamageResult {
  kind: 'fixed' | 'fractional' | 'endeavor' | 'ohko' | 'rank-pool' | 'reaction-pool';
  fixedDamage?: number;
  dicePoolOverride?: number;
  maxDamageCap?: number;
  ignoreDefenses: boolean;
  ignoreAllImmunities?: boolean;
  blockedByMaxImmunity?: boolean;
  applyLethalDamage?: number;
  warningIt?: string;
  labelIt: string;
}

const OHKO_MOVE_IDS = new Set([
  'ghigliottina',
  'perforcorno',
  'abisso',
  'purogelo',
]);

const RANK_SCALED_MOVE_IDS = new Set([
  'movimento-sismico',
  'ombra-notturna',
  'psiconda',
]);

export interface LastDamageTakenRecord {
  amount: number;
  category: 'physical' | 'special';
  attackerId?: string;
  damagePoolRolled?: number;
}

function getReactionBaseDamagePool(record?: LastDamageTakenRecord): number {
  if (!record) return 0;
  if (
    typeof record.damagePoolRolled === 'number' &&
    Number.isFinite(record.damagePoolRolled) &&
    record.damagePoolRolled > 0
  ) {
    return Math.floor(record.damagePoolRolled);
  }
  return record.amount > 0 ? Math.floor(record.amount) : 0;
}

export function resolveSpecialDamageFormula(input: {
  move: MoveData;
  attacker: PokemonInstance;
  defender: PokemonInstance;
  defenderMaxHp?: number;
  defenderSpecies?: PokemonSpecies;
  defenseMode?: DefenseRuleMode;
  alreadyHitByRuination?: boolean;
  ignoreRuinationLimit?: boolean;
  lastDamageTaken?: LastDamageTakenRecord;
  defenderTransform?: ActiveTransformation;
  masterOverride?: boolean;
}): SpecialFixedDamageResult | null {
  const id = normMoveId(input.move.id);
  const { attacker, defender } = input;

  const resolvedDefenderMaxHp =
    typeof input.defenderMaxHp === 'number' &&
    Number.isFinite(input.defenderMaxHp) &&
    input.defenderMaxHp > 0
      ? Math.floor(input.defenderMaxHp)
      : input.defenderSpecies
        ? calculateDerivedStats(
            defender,
            input.defenderSpecies,
            input.defenseMode ?? 'videogame',
          ).maxHp
        : Math.max(0, defender.currentHp);

  if (id === 'sonicboom') {
    return {
      kind: 'fixed',
      fixedDamage: 1,
      ignoreDefenses: true,
      ignoreAllImmunities: true,
      labelIt: 'Sonicboom: 1 danno neutrale fisso (ignora Difese, Ripari e Immunità)',
    };
  }

  if (id === 'ira-di-drago') {
    return {
      kind: 'fixed',
      fixedDamage: 2,
      ignoreDefenses: true,
      labelIt: 'Ira di Drago: 2 danni fissi di Tipo Drago',
    };
  }

  if (RANK_SCALED_MOVE_IDS.has(id)) {
    const dice = RANK_FIXED_DAMAGE_DICE[attacker.rank] ?? 1;
    return {
      kind: 'rank-pool',
      dicePoolOverride: dice,
      ignoreDefenses: true,
      labelIt: `${input.move.nameIt}: ${dice} d6 per Rango (ignora Difese)`,
    };
  }

  if (id === 'superzanna') {
    const pool = Math.min(
      10,
      Math.max(1, Math.floor(Math.max(0, defender.currentHp) / 2)),
    );
    return {
      kind: 'fractional',
      dicePoolOverride: pool,
      ignoreDefenses: true,
      labelIt: `${input.move.nameIt}: ${pool} d6 Tipo Normale (½ PS rimanenti, max 10, ignora Difese)`,
    };
  }

  if (id === 'ira-della-natura') {
    if (defender.currentHp <= 1) {
      return {
        kind: 'fractional',
        fixedDamage: 0,
        ignoreDefenses: true,
        labelIt: `${input.move.nameIt} — Fallisce: il bersaglio ha ${defender.currentHp <= 0 ? '0' : '1'} PS rimanente.`,
      };
    }
    const pool = Math.min(10, Math.floor(defender.currentHp / 2));
    return {
      kind: 'fractional',
      dicePoolOverride: pool,
      ignoreDefenses: true,
      labelIt: `${input.move.nameIt}: ${pool} d6 (½ PS rimanenti per difetto, max 10, ignora Difese)`,
    };
  }

  if (id === 'catastrofe') {
    const alreadyHit = Boolean(
      input.alreadyHitByRuination ?? defender.hitByCatastrofeThisBattle,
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
  }

  if (id === 'rimonta') {
    const pool = Math.min(
      10,
      Math.max(0, resolvedDefenderMaxHp - Math.max(0, attacker.currentHp)),
    );
    const maxDamageCap = Math.max(
      0,
      Math.max(0, defender.currentHp) - Math.max(0, attacker.currentHp),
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
  }

  if (OHKO_MOVE_IDS.has(id)) {
    const maxCheck = checkMaxImmunity(input.defenderTransform, 'ohko', {
      masterOverride: input.masterOverride,
      targetName: defender.nickname,
      moveName: input.move.nameIt,
    });
    if (maxCheck.blocked) {
      return {
        kind: 'fixed',
        fixedDamage: 0,
        ignoreDefenses: true,
        blockedByMaxImmunity: true,
        labelIt:
          maxCheck.reasonIt ??
          `${input.move.nameIt} — Fallisce: bersaglio Dynamax/Gigamax immune alle mosse OHKO.`,
      };
    }
    const dmg = Math.max(0, defender.currentHp);
    return {
      kind: 'ohko',
      fixedDamage: dmg,
      ignoreDefenses: true,
      applyLethalDamage: 1,
      ...(maxCheck.warningIt ? { warningIt: maxCheck.warningIt } : {}),
      labelIt: `${input.move.nameIt} (OHKO/Letale): ${dmg} danni + 1 Danno Letale${
        maxCheck.warningIt ? ` [${maxCheck.warningIt}]` : ''
      }`,
    };
  }

  if (id === 'contrattacco') {
    const last =
      input.lastDamageTaken ??
      (attacker.lastDamageTakenThisRound as LastDamageTakenRecord | undefined);
    const basePool =
      last && last.category === 'physical'
        ? getReactionBaseDamagePool(last)
        : 0;
    if (basePool > 0) {
      const pool = basePool + 2;
      return {
        kind: 'reaction-pool',
        dicePoolOverride: pool,
        ignoreDefenses: true,
        labelIt: `Contrattacco: ${pool} d6 (${basePool} riserva subita + 2, ignora Difese)`,
      };
    }
    return {
      kind: 'fixed',
      fixedDamage: 0,
      ignoreDefenses: true,
      labelIt: 'Contrattacco — Fallisce: nessun attacco compatibile subito in questo Round.',
    };
  }

  if (id === 'specchiovelo') {
    const last =
      input.lastDamageTaken ??
      (attacker.lastDamageTakenThisRound as LastDamageTakenRecord | undefined);
    const basePool =
      last && last.category === 'special'
        ? getReactionBaseDamagePool(last)
        : 0;
    if (basePool > 0) {
      const pool = basePool + 2;
      return {
        kind: 'reaction-pool',
        dicePoolOverride: pool,
        ignoreDefenses: true,
        labelIt: `Specchiovelo: ${pool} d6 (${basePool} riserva subita + 2, ignora Difese)`,
      };
    }
    return {
      kind: 'fixed',
      fixedDamage: 0,
      ignoreDefenses: true,
      labelIt: 'Specchiovelo — Fallisce: nessun attacco compatibile subito in questo Round.',
    };
  }

  if (id === 'metalscoppio') {
    const last =
      input.lastDamageTaken ??
      (attacker.lastDamageTakenThisRound as LastDamageTakenRecord | undefined);
    const basePool = getReactionBaseDamagePool(last);
    if (basePool > 0) {
      const pool = basePool + 2;
      return {
        kind: 'reaction-pool',
        dicePoolOverride: pool,
        ignoreDefenses: true,
        labelIt: `Metalscoppio: ${pool} d6 (${basePool} riserva subita + 2, ignora Difese)`,
      };
    }
    return {
      kind: 'fixed',
      fixedDamage: 0,
      ignoreDefenses: true,
      labelIt: 'Metalscoppio — Fallisce: nessun attacco compatibile subito in questo Round.',
    };
  }

  return null;
}

// ---------------------------------------------------------------------------
// 4. Bonus / Malus Dinamici alla Riserva Danni
// ---------------------------------------------------------------------------

export interface DynamicMoveBonusResult {
  bonusDice: number;
  notes: string[];
  knockOffDefenderItem: boolean;
  ignoreBurnPenalty: boolean;
  blockedByMaxImmunity?: boolean;
  blockedReasonIt?: string;
  warningIt?: string;
}

const WEIGHT_MOVE_IDS = new Set([
  'laccioerboso',
  'colpo-basso',
  'pesobomba',
  'marchiafuoco',
]);

export function resolveDynamicMoveBonus(input: {
  move: MoveData;
  attacker: PokemonInstance;
  defender: PokemonInstance;
  attackerSpecies?: PokemonSpecies;
  defenderSpecies?: PokemonSpecies;
  attackerDexterity: number;
  defenderDexterity: number;
  attackerModifiers?: StatModifiers;
  defenderModifiers?: StatModifiers;
  weather?: WeatherId;
  itemsMap?: Record<string, ItemData>;
  defenderTransform?: ActiveTransformation;
  masterOverride?: boolean;
}): DynamicMoveBonusResult {
  const {
    move,
    attacker,
    defender,
    attackerSpecies,
    defenderSpecies,
    attackerDexterity,
    defenderDexterity,
    attackerModifiers,
    defenderModifiers,
    weather,
    itemsMap,
  } = input;

  const id = normMoveId(move.id);
  let bonusDice = 0;
  const notes: string[] = [];
  let knockOffDefenderItem = false;
  let ignoreBurnPenalty = false;
  let warningIt: string | undefined;

  if (WEIGHT_MOVE_IDS.has(id)) {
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

  if (id === 'palla-clima' && weather && weather !== 'none') {
    bonusDice += 2;
    notes.push('Palla Clima (+2 Meteo)');
  }

  if (id === 'facciata') {
    const hasAilment = hasPermanentStatusProblem(attacker.statuses);
    if (hasAilment) {
      bonusDice += 3;
      ignoreBurnPenalty = true;
      notes.push('Facciata (+3 Stato alterato)');
    }
  }

  if (id === 'sciagura' && hasPermanentStatusProblem(defender.statuses)) {
    bonusDice += 2;
    notes.push('Sciagura (+2 bersaglio con Stato alterato)');
  }

  if (id === 'velenoshock') {
    const isPoisoned = defender.statuses.some(
      (s) => s.id === 'poison' || s.id === 'badlyPoisoned',
    );
    if (isPoisoned) {
      bonusDice += 2;
      notes.push('Velenoshock (+2 bersaglio Avvelenato)');
    }
  }

  if (id === 'acrobazia') {
    if (isHeldItemActive(attacker)) {
      bonusDice -= 2;
      notes.push('Acrobazia (−2 strumento attivo)');
    }
  }

  if (id === 'vortexpalla') {
    const diff = Math.max(0, defenderDexterity - attackerDexterity);
    const bonus = Math.min(5, diff);
    if (bonus > 0) {
      bonusDice += bonus;
      notes.push(`Vortexpalla (+${bonus} Destrezza avversaria)`);
    }
  }

  if (id === 'energisfera' || id === 'elettrobolla') {
    const diff = Math.max(0, attackerDexterity - defenderDexterity);
    const bonus = Math.min(4, diff);
    if (bonus > 0) {
      bonusDice += bonus;
      notes.push(`${move.nameIt || 'Energisfera'} (+${bonus} vantaggio Destrezza)`);
    }
  }

  if (id === 'laccioerboso' && defenderSpecies) {
    const bonus = Math.min(4, Math.floor(Math.max(0, defenderSpecies.weightKg) / 50));
    if (bonus > 0) {
      bonusDice += bonus;
      notes.push(`Laccioerboso (+${bonus} peso bersaglio ${defenderSpecies.weightKg} kg)`);
    }
  }

  if (
    (id === 'colpo-basso' || id === 'pesobomba' || id === 'marchiafuoco') &&
    attackerSpecies &&
    defenderSpecies
  ) {
    const weightDiff = Math.max(0, attackerSpecies.weightKg - defenderSpecies.weightKg);
    const bonus = Math.min(4, Math.floor(weightDiff / 50));
    if (bonus > 0) {
      bonusDice += bonus;
      notes.push(`${move.nameIt} (+${bonus} differenza peso)`);
    }
  }

  if (id === 'veicolaforza' || id === 'tracotanza') {
    const bonus = Math.min(7, sumPositiveStatModifiers(attackerModifiers));
    if (bonus > 0) {
      bonusDice += bonus;
      notes.push(`${move.nameIt} (+${bonus} aumenti statistiche)`);
    }
  }

  if (id === 'punizione') {
    const bonus = Math.min(7, sumPositiveStatModifiers(defenderModifiers));
    if (bonus > 0) {
      bonusDice += bonus;
      notes.push(`Punizione (+${bonus} aumenti avversari)`);
    }
  }

  if (id === 'privazione') {
    if (
      isHeldItemActive(defender) &&
      isItemRemovableByKnockOff(defender.heldItem, itemsMap)
    ) {
      bonusDice += 2;
      knockOffDefenderItem = true;
      notes.push('Privazione (+2 strumento rimovibile)');
    }
  }

  if (id === 'slavina') {
    if (weather === 'snow') {
      bonusDice += 2;
      notes.push(`${move.nameIt || 'Slavina'} (+2 Neve)`);
    }
  }

  if (id === 'vendetta' || id === 'slavina') {
    if (attacker.lastDamageTakenThisRound && attacker.lastDamageTakenThisRound.amount > 0) {
      bonusDice += 2;
      notes.push(`${move.nameIt} (+2 danno subito nel Round)`);
    }
  }

  return {
    bonusDice,
    notes,
    knockOffDefenderItem,
    ignoreBurnPenalty,
    ...(warningIt ? { warningIt } : {}),
  };
}

// ---------------------------------------------------------------------------
// 5. Pulizia Campo, Effetti Persistenti & Setup Speciali
// ---------------------------------------------------------------------------

export interface SpecialPostMoveFieldResult {
  clearAttackerHazards: boolean;
  clearAllHazards: boolean;
  clearAllScreens: boolean;
  clearTerrain: boolean;
  clearAttackerTrapped: boolean;
  clearAttackerLeechSeed: boolean;
  resetAllStatModifiers: boolean;
  resetDefenderStatModifiers: boolean;
  setAttackerTailwindRounds: number;
  applyLeechSeedToDefender: boolean;
  applyCurseToDefender: boolean;
  markDefenderHitByCatastrofe: boolean;
  attackerSelfHpCost: number;
  attackerStatChanges: Partial<StatModifiers>;
  eventsIt: string[];
}

export function resolveSpecialPostMoveEffects(input: {
  move: MoveData;
  attacker: PokemonInstance;
  defender?: PokemonInstance;
  attackerTypes?: PokemonType[];
  defenderTypes?: PokemonType[];
  attackerMaxHp?: number;
  attackerSpecies?: PokemonSpecies;
  attackerTransform?: ActiveTransformation;
  defenderTransform?: ActiveTransformation;
  rng?: () => number;
}): SpecialPostMoveFieldResult {
  const {
    move,
    attacker,
    defender,
    attackerMaxHp,
    attackerSpecies,
    attackerTransform,
    defenderTransform,
  } = input;
  const id = normMoveId(move.id);

  const resolvedAttackerMaxHp =
    typeof attackerMaxHp === 'number' &&
    Number.isFinite(attackerMaxHp) &&
    attackerMaxHp > 0
      ? Math.floor(attackerMaxHp)
      : attackerSpecies
        ? calculateDerivedStats(attacker, attackerSpecies, 'videogame').maxHp
        : attacker.currentHp;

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
    clearTerrain: false,
    clearAttackerTrapped: false,
    clearAttackerLeechSeed: false,
    resetAllStatModifiers: false,
    resetDefenderStatModifiers: false,
    setAttackerTailwindRounds: 0,
    applyLeechSeedToDefender: false,
    applyCurseToDefender: false,
    markDefenderHitByCatastrofe: false,
    attackerSelfHpCost: 0,
    attackerStatChanges: {},
    eventsIt: [],
  };

  if (id === 'rapigiro') {
    result.clearAttackerHazards = true;
    result.clearTerrain = true;
    result.clearAttackerTrapped = true;
    result.clearAttackerLeechSeed = true;
    result.attackerStatChanges = { dexterity: 1 };
    result.eventsIt.push(
      `Rapigiro rimuove Trappole, Campi (Terrain), Intrappolamento e Parassiseme dal lato di ${attacker.nickname} (+1 Destrezza).`,
    );
  } else if (id === 'scacciabruma') {
    result.clearAllHazards = true;
    result.clearAllScreens = true;
    result.clearTerrain = true;
    result.eventsIt.push(
      'Scacciabruma rimuove tutti gli Schermi, le Trappole e i Campi (Terrain) dal Campo di Lotta.',
    );
  } else if (id === 'catastrofe') {
    result.markDefenderHitByCatastrofe = true;
  } else if (id === 'nube') {
    result.resetAllStatModifiers = true;
    result.eventsIt.push(
      'Nube azzera tutti gli aumenti e le riduzioni delle statistiche in Campo.',
    );
  } else if (id === 'pulifumo') {
    result.resetDefenderStatModifiers = true;
    result.eventsIt.push(
      `Pulifumo azzera i modificatori statistici di ${defender?.nickname ?? 'il bersaglio'}.`,
    );
  } else if (id === 'ventoincoda') {
    result.setAttackerTailwindRounds = 4;
    result.eventsIt.push(
      `Ventoincoda attiva un vento favorevole sul lato di ${attacker.nickname} (+2 Destrezza per 4 Round).`,
    );
  } else if (id === 'parassiseme' || id === 'leech-seed') {
    if (effDefenderTypes.includes('Grass')) {
      result.eventsIt.push(
        `${defender?.nickname ?? 'Il bersaglio'} (Tipo Erba) è immune a Parassiseme!`,
      );
    } else {
      result.applyLeechSeedToDefender = true;
      result.eventsIt.push(
        `${defender?.nickname ?? 'Il bersaglio'} è infettato da Parassiseme!`,
      );
    }
  } else if (id === 'panciamburo') {
    const damageDicePool = Math.max(1, Math.floor(resolvedAttackerMaxHp / 2));
    const selfDamageRoll = rollDicePool(
      damageDicePool,
      input.rng ?? Math.random,
    );
    result.attackerSelfHpCost = selfDamageRoll.successes;
    result.attackerStatChanges = { strength: 3 };
    result.eventsIt.push(
      `Panciamburo: ${attacker.nickname} tira ${damageDicePool} d6 di danno neutrale a sé stesso (${selfDamageRoll.successes} ${selfDamageRoll.successes === 1 ? 'danno subito' : 'danni subiti'}) e aumenta la Forza di +3!`,
    );
  } else if (id === 'gettaguscio') {
    result.attackerStatChanges = {
      strength: 2,
      special: 2,
      dexterity: 2,
      defense: -2,
      spDefense: -2,
    };
    result.eventsIt.push(
      `Gettaguscio: ${attacker.nickname} ottiene +2 Forza/Speciale/Destrezza e −2 Difesa/Dif. Sp.!`,
    );
  } else if (id === 'maledizione' || id === 'maledizione-non-spettro') {
    const isGhostCurse =
      id === 'maledizione' && effAttackerTypes.includes('Ghost');
    if (isGhostCurse) {
      const damageDicePool = Math.max(1, Math.floor(resolvedAttackerMaxHp / 2));
      const selfDamageRoll = rollDicePool(
        damageDicePool,
        input.rng ?? Math.random,
      );
      result.attackerSelfHpCost = selfDamageRoll.successes;
      result.applyCurseToDefender = true;
      result.eventsIt.push(
        `Maledizione (Spettro): ${attacker.nickname} tira ${damageDicePool} d6 di danno neutrale (${selfDamageRoll.successes} ${selfDamageRoll.successes === 1 ? 'danno subito' : 'danni subiti'}) e maledice ${defender?.nickname ?? 'il bersaglio'} (−1 successo a tutti i tiri finché non viene rimossa)!`,
      );
    } else {
      result.attackerStatChanges = {
        strength: 1,
        defense: 1,
        dexterity: -1,
      };
      result.eventsIt.push(
        `Maledizione: ${attacker.nickname} ottiene +1 Forza, +1 Difesa e −1 Destrezza.`,
      );
    }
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
 * Sound moves, Infiltrator (Intrapasso), and self/battlefield moves bypass Substitute.
 */
export function doesMoveBypassSubstitute(
  move: Pick<MoveData, 'id' | 'target' | 'isSound' | 'isPunch' | 'isBullet' | 'isWind'>,
  attacker?: Pick<PokemonInstance, 'abilityId' | 'volatileAbilityId'>,
  attackerAbilityId?: string,
): boolean {
  if (move.target === 'self' || move.target === 'battlefield') {
    return true;
  }
  if (getEffectiveMoveFlags(move).isSound) {
    return true;
  }
  if (attacker && hasAbility(attacker, 'infiltrator', 'intrapasso')) {
    return true;
  }
  if (
    attackerAbilityId &&
    hasAbility({ abilityId: attackerAbilityId }, 'infiltrator', 'intrapasso')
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
  statModifiers: StatModifiers;
  modifierChannels?: DetailedStatModifiers;
  substituteHp?: number;
  isSeeded?: boolean;
  perishSongRounds?: number;
  summaryNotesIt: string[];
}

export function extractBatonPassPayload(
  _outgoingPokemon: PokemonInstance,
  outgoingModifiers: StatModifiers = {},
  outgoingChannels?: DetailedStatModifiers,
): BatonPassPayload {
  const statModifiers: StatModifiers = {};
  const modifierChannels: DetailedStatModifiers = {};

  if (outgoingChannels) {
    for (const [k, ch] of Object.entries(outgoingChannels) as Array<
      [keyof StatModifiers, DetailedStatModifiers[keyof StatModifiers]]
    >) {
      if (ch && ch.buff > 0) {
        modifierChannels[k] = { buff: ch.buff, debuff: 0 };
        statModifiers[k] = ch.buff;
      }
    }
  }

  for (const [k, v] of Object.entries(outgoingModifiers) as Array<
    [keyof StatModifiers, number | undefined]
  >) {
    if (typeof v === 'number' && v > 0 && statModifiers[k] === undefined) {
      statModifiers[k] = v;
      if (outgoingChannels) {
        modifierChannels[k] = { buff: v, debuff: 0 };
      }
    }
  }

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
    statModifiers,
    ...(Object.keys(modifierChannels).length > 0
      ? { modifierChannels }
      : {}),
    summaryNotesIt,
  };
}

export interface ApplyBatonPassResult {
  updatedPokemon: PokemonInstance;
  nextModifiers: StatModifiers;
  nextModifierChannels?: DetailedStatModifiers;
  logNotesIt: string[];
}

export function applyBatonPassPayload(
  incomingPokemon: PokemonInstance,
  payload: BatonPassPayload,
): ApplyBatonPassResult {
  const updatedPokemon: PokemonInstance = {
    ...incomingPokemon,
  };

  const nextModifiers: StatModifiers = {};
  const nextModifierChannels: DetailedStatModifiers = {};

  if (payload.modifierChannels) {
    for (const [k, ch] of Object.entries(payload.modifierChannels) as Array<
      [keyof StatModifiers, DetailedStatModifiers[keyof StatModifiers]]
    >) {
      if (ch && ch.buff > 0) {
        nextModifierChannels[k] = { buff: ch.buff, debuff: 0 };
        nextModifiers[k] = ch.buff;
      }
    }
  }

  for (const [k, v] of Object.entries(payload.statModifiers ?? {}) as Array<
    [keyof StatModifiers, number | undefined]
  >) {
    if (typeof v === 'number' && v > 0 && nextModifiers[k] === undefined) {
      nextModifiers[k] = v;
      if (payload.modifierChannels) {
        nextModifierChannels[k] = { buff: v, debuff: 0 };
      }
    }
  }

  const logNotesIt =
    payload.summaryNotesIt.length > 0
      ? [`Staffetta -> ${incomingPokemon.nickname}: ${payload.summaryNotesIt.join('; ')}.`]
      : [`Staffetta -> ${incomingPokemon.nickname}: nessun incremento di attributi da trasferire.`];

  return {
    updatedPokemon,
    nextModifiers,
    ...(Object.keys(nextModifierChannels).length > 0
      ? { nextModifierChannels }
      : {}),
    logNotesIt,
  };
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
): ApplyPerishSongResult {
  if (pokemon.currentHp <= 0) {
    return {
      applied: false,
      updatedPokemon: pokemon,
      noteIt: `${pokemon.nickname} è già KO e non può essere colpito da Ultimocanto.`,
    };
  }

  const actorIgnoresAbility =
    (actor ? isFullEffectBypassAbility(actor) : false) ||
    (actorAbilityId ? isFullEffectBypassAbility({ abilityId: actorAbilityId }) : false);

  if (!actorIgnoresAbility && hasAbility(pokemon, 'soundproof', 'antisuono')) {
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

  if (!preserveBatonPass) {
    delete cleaned.isSeeded;
    delete cleaned.substituteHp;
    delete cleaned.perishSongRounds;
  }

  return cleaned;
}

