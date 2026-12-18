import type {
  ActiveTransformation,
  BattlefieldState,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  RankId,
  StatModifiers,
  WeatherId,
} from '../types';
import { getHeldItemEffect, isHeldItemActive } from './heldItems';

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
  'raffica',
  'ventargenteo',
  'ventogelato',
  'ventofuoco',
  'ventofuria',
  'tifone',
  'tornado',
  'bufera',
  'uragano',
  'ondacalda',
  'turbosabbia',
  'foglie-tempesta',
  'vento-magico',
  'scacciabruma',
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

export const RANK_FIXED_DAMAGE_DICE: Record<RankId, number> = {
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
    item?.zCrystalType ||
    effect?.zCrystalType ||
    id.includes('megapietra') ||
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
    if (weather === 'sunny') return 'Fire';
    if (weather === 'rain') return 'Water';
    if (weather === 'sandstorm') return 'Rock';
    if (weather === 'hail') return 'Ice';
  }
  return move.type;
}

export function sumPositiveStatModifiers(modifiers?: StatModifiers): number {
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
  ignoreDefenses: boolean;
  ignoreAllImmunities?: boolean;
  applyLethalDamage?: number;
  labelIt: string;
}

const OHKO_MOVE_IDS = new Set([
  'ghigliottina',
  'perforcorno',
  'abisso',
  'purogelo',
]);

const FRACTIONAL_HALF_MOVE_IDS = new Set([
  'superzanna',
  'ira-della-natura',
  'catastrofe',
]);

const RANK_SCALED_MOVE_IDS = new Set([
  'movimento-sismico',
  'ombra-notturna',
]);

export function resolveSpecialDamageFormula(input: {
  move: MoveData;
  attacker: PokemonInstance;
  defender: PokemonInstance;
}): SpecialFixedDamageResult | null {
  const id = normMoveId(input.move.id);
  const { attacker, defender } = input;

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

  if (FRACTIONAL_HALF_MOVE_IDS.has(id)) {
    const half = Math.max(1, Math.floor(Math.max(0, defender.currentHp) / 2));
    return {
      kind: 'fractional',
      fixedDamage: half,
      ignoreDefenses: true,
      labelIt: `${input.move.nameIt}: ${half} danni fissi (½ PS attuali)`,
    };
  }

  if (id === 'rimonta') {
    const diff = Math.max(0, defender.currentHp - attacker.currentHp);
    return {
      kind: 'endeavor',
      fixedDamage: diff,
      ignoreDefenses: true,
      labelIt: `Rimonta: ${diff} danni (porta i PS del bersaglio pari a quelli dell'attaccante)`,
    };
  }

  if (OHKO_MOVE_IDS.has(id)) {
    const dmg = Math.max(0, defender.currentHp);
    return {
      kind: 'ohko',
      fixedDamage: dmg,
      ignoreDefenses: true,
      applyLethalDamage: 1,
      labelIt: `${input.move.nameIt} (OHKO/Letale): ${dmg} danni + 1 Danno Letale`,
    };
  }

  if (id === 'contrattacco') {
    const last = attacker.lastDamageTakenThisRound;
    if (last && last.category === 'physical' && last.amount > 0) {
      const pool = last.amount + 2;
      return {
        kind: 'reaction-pool',
        dicePoolOverride: pool,
        ignoreDefenses: true,
        labelIt: `Contrattacco: ${pool} d6 (${last.amount} subiti + 2, ignora Difese)`,
      };
    }
    return null;
  }

  if (id === 'specchiovelo') {
    const last = attacker.lastDamageTakenThisRound;
    if (last && last.category === 'special' && last.amount > 0) {
      const pool = last.amount + 2;
      return {
        kind: 'reaction-pool',
        dicePoolOverride: pool,
        ignoreDefenses: true,
        labelIt: `Specchiovelo: ${pool} d6 (${last.amount} subiti + 2, ignora Difese)`,
      };
    }
    return null;
  }

  if (id === 'metalscoppio') {
    const last = attacker.lastDamageTakenThisRound;
    if (last && last.amount > 0) {
      const pool = last.amount + 2;
      return {
        kind: 'reaction-pool',
        dicePoolOverride: pool,
        ignoreDefenses: true,
        labelIt: `Metalscoppio: ${pool} d6 (${last.amount} subiti + 2, ignora Difese)`,
      };
    }
    return null;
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
}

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

  if (id === 'palla-clima' && weather && weather !== 'none') {
    bonusDice += 2;
    notes.push('Palla Clima (+2 Meteo)');
  }

  if (id === 'facciata') {
    const hasAilment = attacker.statuses.some((s) => s.id !== 'confusion');
    if (hasAilment) {
      bonusDice += 3;
      ignoreBurnPenalty = true;
      notes.push('Facciata (+3 Stato alterato)');
    }
  }

  if (id === 'sciagura' && defender.statuses.length > 0) {
    bonusDice += 2;
    notes.push('Sciagura (+2 bersaglio con Stato)');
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

  if (id === 'elettrobolla') {
    const diff = Math.max(0, attackerDexterity - defenderDexterity);
    const bonus = Math.min(5, diff);
    if (bonus > 0) {
      bonusDice += bonus;
      notes.push(`Elettrobolla (+${bonus} vantaggio Destrezza)`);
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

  if (id === 'vendetta' || id === 'valanga') {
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
  };
}

// ---------------------------------------------------------------------------
// 5. Pulizia Campo, Effetti Persistenti & Setup Speciali
// ---------------------------------------------------------------------------

export interface SpecialPostMoveFieldResult {
  clearAttackerHazards: boolean;
  clearAllHazards: boolean;
  clearAllScreens: boolean;
  clearAttackerTrapped: boolean;
  clearAttackerLeechSeed: boolean;
  resetAllStatModifiers: boolean;
  resetDefenderStatModifiers: boolean;
  setAttackerTailwindRounds: number;
  applyLeechSeedToDefender: boolean;
  applyCurseToDefender: boolean;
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
  attackerTransform?: ActiveTransformation;
  defenderTransform?: ActiveTransformation;
}): SpecialPostMoveFieldResult {
  const {
    move,
    attacker,
    defender,
    attackerMaxHp,
    attackerTransform,
    defenderTransform,
  } = input;
  const id = normMoveId(move.id);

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
    clearAttackerTrapped: false,
    clearAttackerLeechSeed: false,
    resetAllStatModifiers: false,
    resetDefenderStatModifiers: false,
    setAttackerTailwindRounds: 0,
    applyLeechSeedToDefender: false,
    applyCurseToDefender: false,
    attackerSelfHpCost: 0,
    attackerStatChanges: {},
    eventsIt: [],
  };

  if (id === 'rapigiro') {
    result.clearAttackerHazards = true;
    result.clearAttackerTrapped = true;
    result.clearAttackerLeechSeed = true;
    result.attackerStatChanges = { dexterity: 1 };
    result.eventsIt.push(
      `Rapigiro rimuove Trappole, Intrappolamento e Parassiseme dal lato di ${attacker.nickname} (+1 Destrezza).`,
    );
  } else if (id === 'scacciabruma') {
    result.clearAllHazards = true;
    result.clearAllScreens = true;
    result.eventsIt.push(
      'Scacciabruma rimuove tutti gli Schermi e le Trappole dal Campo di Lotta.',
    );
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
    const maxHp = attackerMaxHp ?? attacker.currentHp;
    const cost = Math.floor(maxHp / 2);
    if (attacker.currentHp > cost) {
      result.attackerSelfHpCost = cost;
      result.attackerStatChanges = { strength: 3 };
      result.eventsIt.push(
        `Panciamburo: ${attacker.nickname} sacrifica ${cost} PS e aumenta la Forza di +3!`,
      );
    } else {
      result.eventsIt.push(
        `Panciamburo fallisce: ${attacker.nickname} non ha PS sufficienti.`,
      );
    }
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
  } else if (id === 'maledizione') {
    if (effAttackerTypes.includes('Ghost')) {
      const maxHp = attackerMaxHp ?? attacker.currentHp;
      const cost = Math.floor(maxHp / 2);
      result.attackerSelfHpCost = cost;
      result.applyCurseToDefender = true;
      result.eventsIt.push(
        `Maledizione (Spettro): ${attacker.nickname} sacrifica ${cost} PS e maledice ${defender?.nickname ?? 'il bersaglio'}!`,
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
