import { hasAbility } from './abilities';
import {
  DEFAULT_SCENE_CLOCK,
  SCENE_ENVIRONMENT_LABELS_IT,
  TIME_OF_DAY_LABELS_IT,
  getNarrativeAbilityReminders,
  normalizeSceneClock,
  type NarrativeAbilityReminder,
} from './sceneClock';
import { rollDicePool, rollDie, type DiceRollResult } from './dice';
import { adjustInventory, getInventoryCount } from './items';
import { createPokemonFromSpecies, getLearnableMovesForRank } from './leveling';
import { getDisobedienceStatus, type DisobedienceLevel } from './maneuvers';
import { clampFiniteInt, finiteOr } from './numericGuards';
import {
  calculateDerivedStats,
  getPainPenalization,
  getRankConfig,
  getRankIndex,
} from './ranks';
import { MAX_MEGA_KEYSTONE_CHARGES } from './transformations';
import {
  calculateTrainerDerivedStats,
  normalizeTrainer,
  rollTrainerSkillCheck,
} from './trainer';
import {
  DEFAULT_EGG_TOTAL_DAYS,
  MAX_EGG_INCUBATION_DAYS,
  MIN_EGG_TOTAL_DAYS,
  normalizePokemonEgg,
  normalizePokemonEggs,
} from './trainerNormalize';
import type {
  DefenseRuleMode,
  ExtendedCheckContribution,
  ExtendedCheckState,
  GroupRestMode,
  ItemData,
  ManualNewDayOptions,
  ManualNewDayReport,
  ManualNewDayTrainerOutcome,
  MoveData,
  PhysicalAttributeKey,
  PokemonEgg,
  PokemonInstance,
  PokemonSkillKey,
  PokemonSpecies,
  RankId,
  SceneClock,
  SocialAttributeKey,
  Trainer,
  TrainerSkillKey,
} from '../types';

// ---------------------------------------------------------------------------
// Sessione di Allenamento (Corebook 3.0 ITA p. 109)
// ---------------------------------------------------------------------------

export type PokemonTrainingAttributeKey =
  | PhysicalAttributeKey
  | SocialAttributeKey;

const PHYSICAL_TRAINING_ATTRIBUTES: ReadonlySet<string> = new Set<PhysicalAttributeKey>([
  'strength',
  'dexterity',
  'vitality',
  'special',
  'insight',
]);

export type TrainerTrainingAttributeKey =
  | 'strength'
  | 'dexterity'
  | 'vitality'
  | 'insight'
  | SocialAttributeKey;

export interface TrainingSessionOptions {
  species?: PokemonSpecies;
  defenseMode?: DefenseRuleMode;
  maxHp?: number;
  maxWill?: number;
  trainerRank?: RankId;
  disobedienceLevel?: DisobedienceLevel;
  trainer?: Trainer;
  trainerAttribute?: TrainerTrainingAttributeKey;
  trainerSkill?: TrainerSkillKey | 'none';
  masterOverride?: boolean;
  /**
   * Optional Master roleplay override to grant/adjust Happiness during training.
   * Per Corebook v3.0 pp. 29, 109, training does not automatically modify Happiness (default 0).
   */
  roleplayHappinessDelta?: number;
  /**
   * Optional Master roleplay override to grant/adjust Loyalty during training.
   * Per Corebook v3.0 pp. 29, 109, training does not automatically modify Loyalty (default 0).
   */
  roleplayLoyaltyDelta?: number;
}

export interface TrainingSessionResult {
  dicePool: number;
  roll: DiceRollResult;
  firstRoll?: DiceRollResult;
  retried?: boolean;
  retryRoll?: DiceRollResult;
  succeeded: boolean;
  trainerDicePool?: number;
  trainerRoll?: DiceRollResult;
  trainerSuccesses?: number;
  tpGained: number;
  happinessDelta: number;
  loyaltyDelta: number;
  pokemonWillRecovered?: number;
  trainerWillRecovered?: number;
  updatedPokemon: PokemonInstance;
  updatedTrainer?: Trainer;
  warningsIt?: string[];
  summaryText: string;
  netSuccesses?: number;
  painPenalty?: number;
  confusionPenalty?: number;
  cursedPenalty?: number;
  disobedienceLevel?: DisobedienceLevel;
}

export function runTrainingSession(
  pokemon: PokemonInstance,
  attribute: PokemonTrainingAttributeKey,
  skill: PokemonSkillKey,
  difficulty = 2,
  rng: () => number = Math.random,
  options?: TrainingSessionOptions,
): TrainingSessionResult {
  const safeDifficulty = clampFiniteInt(
    difficulty,
    1,
    Number.MAX_SAFE_INTEGER,
    2,
  );
  const rankCfg = getRankConfig(pokemon.rank);
  const statuses = pokemon.statuses ?? [];
  const isParalyzed = statuses.some((s) => s.id === 'paralysis');
  const rawAttr = finiteOr(
    PHYSICAL_TRAINING_ATTRIBUTES.has(attribute)
      ? pokemon.attributes?.[attribute as PhysicalAttributeKey]
      : pokemon.socialAttributes?.[attribute as SocialAttributeKey],
    1,
  );
  const attrVal = Math.max(
    0,
    attribute === 'dexterity' && isParalyzed ? rawAttr - 2 : rawAttr,
  );
  const skillVal = Math.max(0, finiteOr(pokemon.skills?.[skill], 0));
  const foodBonusDice = Math.max(
    0,
    Math.floor(finiteOr(pokemon.trainingFoodBonusDice, 0)),
  );
  const dicePool = Math.max(
    0,
    attrVal + skillVal + rankCfg.skillRollBonusDice + foodBonusDice,
  );
  const painPenalty =
    attribute === 'vitality'
      ? 0
      : options?.species
        ? calculateDerivedStats(
            pokemon,
            options.species,
            options.defenseMode ?? 'videogame',
          ).pain.penalty
        : typeof options?.maxHp === 'number' &&
            Number.isFinite(options.maxHp) &&
            options.maxHp > 0
          ? getPainPenalization(pokemon.currentHp, options.maxHp).penalty
          : 0;
  const confusionPenalty = statuses.some((s) => s.id === 'confusion')
    ? rankCfg.tier <= 3
      ? 1
      : rankCfg.tier <= 6
        ? 2
        : 3
    : 0;
  const cursedPenalty = pokemon.isCursed ? 1 : 0;

  const effectiveTrainerRank = options?.trainerRank ?? options?.trainer?.rank;
  const disobedienceLevel: DisobedienceLevel =
    options?.disobedienceLevel ??
    (effectiveTrainerRank
      ? getDisobedienceStatus(pokemon, effectiveTrainerRank).level
      : 'none');
  const masterOverride = options?.masterOverride === true;

  // Disobbedienza Estrema (Corebook 3.0 pp. 109-110): il Pokémon rifiuta di allenarsi senza Override Master
  if (disobedienceLevel === 'high' && !masterOverride) {
    const emptyRoll: DiceRollResult = { dice: [], successes: 0, diceCount: 0 };
    const updatedPokemon: PokemonInstance = { ...pokemon };
    const updatedTrainer: Trainer | undefined = options?.trainer
      ? { ...options.trainer }
      : undefined;
    const trainerWillRecovered = options?.trainer ? 0 : undefined;
    return {
      dicePool,
      roll: emptyRoll,
      retried: false,
      succeeded: false,
      tpGained: 0,
      happinessDelta: 0,
      loyaltyDelta: 0,
      pokemonWillRecovered: 0,
      trainerWillRecovered,
      updatedPokemon,
      updatedTrainer,
      warningsIt: [
        "Disobbedienza Estrema (Corebook 3.0 p. 110): il Pokémon rifiuta di allenarsi (+2 o più Ranghi rispetto all'Allenatore). Attiva Override Master per consentire comunque la sessione in roleplay.",
      ],
      netSuccesses: 0,
      painPenalty,
      confusionPenalty,
      cursedPenalty,
      disobedienceLevel,
      summaryText: `🏋️ Allenamento di ${pokemon.nickname} rifiutato (Disobbedienza Estrema): +0 PA, nessun aumento di Felicità/Lealtà e nessun recupero di PV.`,
    };
  }

  // Passo 2 (Corebook 3.0 p. 109): tiro del Pokémon con 1 ritentativo automatico in caso di fallimento
  const firstRoll = rollDicePool(dicePool, rng);
  const firstNetSuccesses = Math.max(
    0,
    firstRoll.successes - painPenalty - confusionPenalty - cursedPenalty,
  );
  const firstSucceeded = firstNetSuccesses >= safeDifficulty;

  let retried = false;
  let retryRoll: DiceRollResult | undefined;
  let roll = firstRoll;
  let netSuccesses = firstNetSuccesses;
  let succeeded = firstSucceeded;

  if (!firstSucceeded) {
    retried = true;
    retryRoll = rollDicePool(dicePool, rng);
    const retryNetSuccesses = Math.max(
      0,
      retryRoll.successes - painPenalty - confusionPenalty - cursedPenalty,
    );
    roll = retryRoll;
    netSuccesses = retryNetSuccesses;
    succeeded = retryNetSuccesses >= safeDifficulty;
  }

  const critical = succeeded && netSuccesses >= safeDifficulty + 3;
  const warningsIt: string[] = [];

  if (disobedienceLevel === 'high' && masterOverride) {
    warningsIt.push(
      'Override Master: Disobbedienza Estrema ignorata per questa sessione di allenamento (Corebook 3.0 p. 110).',
    );
  }

  // Passo 3 (Corebook 3.0 p. 109): tiro Allenatore + difficoltà come successi bonus -> PA
  let trainerDicePool: number | undefined;
  let trainerRoll: DiceRollResult | undefined;
  let trainerSuccesses: number | undefined;
  let rawTp = 0;

  if (succeeded) {
    if (options?.trainer) {
      const trainerAttr: TrainerTrainingAttributeKey =
        options.trainerAttribute ?? 'clever';
      const trainerSkill: TrainerSkillKey | 'none' =
        options.trainerSkill ?? 'empathy';
      const trainerCheck = rollTrainerSkillCheck(
        {
          trainer: options.trainer,
          attribute: trainerAttr,
          skill: trainerSkill,
          requiredSuccesses: 1,
        },
        rng,
      );
      trainerDicePool = trainerCheck.dicePool;
      trainerRoll = trainerCheck.diceRoll;
      trainerSuccesses = trainerCheck.netSuccesses;
      rawTp = trainerSuccesses + safeDifficulty;
    } else {
      // Documented fallback when callers omit Trainer roll inputs
      rawTp = critical ? 3 : 2;
      warningsIt.push(
        'Tiro Allenatore (Passo 3 Corebook 3.0 p. 109) non specificato: applicato fallback PA basato sul tiro del Pokémon.',
      );
    }
  }

  const tpGained =
    disobedienceLevel === 'low' ? Math.floor(rawTp / 2) : rawTp;

  // Corebook v3.0 pp. 29, 109: Happiness & Loyalty are roleplay-driven (not auto-awarded by training)
  const rawHappinessDelta = Math.trunc(finiteOr(options?.roleplayHappinessDelta, 0));
  const rawLoyaltyDelta = Math.trunc(finiteOr(options?.roleplayLoyaltyDelta, 0));
  const nextHappiness = Math.min(5, Math.max(0, pokemon.happiness + rawHappinessDelta));
  const nextLoyalty = Math.min(5, Math.max(0, pokemon.loyalty + rawLoyaltyDelta));
  const happinessDelta = nextHappiness - pokemon.happiness;
  const loyaltyDelta = nextLoyalty - pokemon.loyalty;

  // Passo 5 (Corebook 3.0 p. 109): recupero di 2 Punti Volontà (clampati a maxWill) per Pokémon e Allenatore solo in caso di successo
  const pokemonMaxWill = options?.species
    ? calculateDerivedStats(
        pokemon,
        options.species,
        options.defenseMode ?? 'videogame',
      ).maxWill
    : typeof options?.maxWill === 'number' &&
        Number.isFinite(options.maxWill) &&
        options.maxWill > 0
      ? options.maxWill
      : Math.max(1, finiteOr(pokemon.attributes?.insight, 1)) +
        3 +
        rankCfg.flatStatBonus;
  const prevPokemonWill = pokemon.currentWill ?? 0;
  let nextPokemonWill = prevPokemonWill;
  let pokemonWillRecovered = 0;

  let updatedTrainer: Trainer | undefined;
  let trainerWillRecovered: number | undefined;
  const normTrainer = options?.trainer
    ? normalizeTrainer(options.trainer)
    : undefined;
  const trDerived = normTrainer
    ? calculateTrainerDerivedStats(
        normTrainer,
        options?.defenseMode ?? 'videogame',
      )
    : undefined;
  const prevTrWill =
    normTrainer && trDerived
      ? (normTrainer.currentWill ?? trDerived.maxWill)
      : undefined;

  if (succeeded) {
    nextPokemonWill = Math.min(pokemonMaxWill, prevPokemonWill + 2);
    pokemonWillRecovered = Math.max(0, nextPokemonWill - prevPokemonWill);

    if (normTrainer && trDerived && prevTrWill !== undefined) {
      const nextTrWill = Math.min(trDerived.maxWill, prevTrWill + 2);
      trainerWillRecovered = Math.max(0, nextTrWill - prevTrWill);
      updatedTrainer = {
        ...normTrainer,
        currentWill: nextTrWill,
      };
    }
  } else if (normTrainer && prevTrWill !== undefined) {
    trainerWillRecovered = 0;
    updatedTrainer = {
      ...normTrainer,
      currentWill: prevTrWill,
    };
  }

  const updatedPokemon: PokemonInstance = {
    ...pokemon,
    trainingPoints: pokemon.trainingPoints + tpGained,
    happiness: nextHappiness,
    loyalty: nextLoyalty,
    currentWill: nextPokemonWill,
  };
  if (foodBonusDice > 0) {
    delete updatedPokemon.trainingFoodBonusDice;
  }

  return {
    dicePool,
    roll,
    firstRoll,
    retried,
    retryRoll,
    succeeded,
    trainerDicePool,
    trainerRoll,
    trainerSuccesses,
    tpGained,
    happinessDelta,
    loyaltyDelta,
    pokemonWillRecovered,
    trainerWillRecovered,
    updatedPokemon,
    updatedTrainer,
    ...(warningsIt.length > 0 ? { warningsIt } : {}),
    netSuccesses,
    painPenalty,
    confusionPenalty,
    cursedPenalty,
    disobedienceLevel,
    summaryText: `🏋️ Allenamento di ${pokemon.nickname} (${dicePool} d6 vs diff. ${safeDifficulty}${
      foodBonusDice > 0 ? ` [+${foodBonusDice} dadi Cibo High-Performance]` : ''
    }${
      retried ? ' [ritentativo]' : ''
    }${cursedPenalty > 0 ? ' [Maledizione -1 succ.]' : ''} → ${netSuccesses} succ.${
      trainerSuccesses !== undefined
        ? `, tiro Allenatore ${trainerSuccesses} + ${safeDifficulty} diff.`
        : ''
    }): +${tpGained} PA${
      pokemonWillRecovered > 0 ? `, +${pokemonWillRecovered} PV` : ''
    }${
      trainerWillRecovered && trainerWillRecovered > 0
        ? `, +${trainerWillRecovered} PV All.`
        : ''
    }${happinessDelta !== 0 ? `, ${happinessDelta > 0 ? '+' : ''}${happinessDelta} Felicità` : ''}${
      loyaltyDelta !== 0 ? `, ${loyaltyDelta > 0 ? '+' : ''}${loyaltyDelta} Lealtà` : ''
    }!`,
  };
}

// ---------------------------------------------------------------------------
// Riposo / Accampamento (Corebook 3.0 ITA pp. 28, 65, 67, 127)
// ---------------------------------------------------------------------------

export interface CampRestOptions {
  hours?: number;
  days?: number;
  masterFullRecovery?: boolean;
}

export interface CampRestResult {
  updatedTrainer: Trainer;
  updatedTeam: PokemonInstance[];
  foodConsumed: number;
  summaryText: string;
  warningsIt?: string[];
}

export function runCampRest(
  trainerInput: Trainer,
  team: PokemonInstance[],
  speciesMap: Record<string, PokemonSpecies>,
  defenseMode: DefenseRuleMode,
  consumeFood = true,
  options?: CampRestOptions,
): CampRestResult {
  let trainer = normalizeTrainer(trainerInput);
  const trDerived = calculateTrainerDerivedStats(trainer, defenseMode);
  const warningsIt: string[] = [];

  const hours =
    typeof options?.hours === 'number' && Number.isFinite(options.hours)
      ? Math.max(0, Math.floor(options.hours))
      : typeof options?.days === 'number' && Number.isFinite(options.days)
        ? Math.max(0, Math.floor(options.days)) * 24
        : 8;

  let foodConsumed = 0;
  const availableFood = getInventoryCount(trainer, 'cibo-pokemon');
  if (consumeFood && availableFood > 0 && team.length > 0) {
    foodConsumed = Math.min(availableFood, team.length);
    trainer = adjustInventory(trainer, 'cibo-pokemon', -foodConsumed);
  }

  if (options?.masterFullRecovery) {
    warningsIt.push(
      'Override Master attivo: applicato recupero completo al campo (PS, PV, Stati e Danni Letali azzerati).',
    );
    const updatedTrainer: Trainer = {
      ...trainer,
      currentHp: trDerived.maxHp,
      currentWill: trDerived.maxWill,
      statuses: [],
      megaCharges: MAX_MEGA_KEYSTONE_CHARGES,
    };
    delete updatedTrainer.zMoveUsedToday;
    const updatedTeam = team.map((p) => {
      const sp = speciesMap[p.speciesId];
      if (!sp) return p;
      const d = calculateDerivedStats(p, sp, defenseMode);
      const nextPokemon: PokemonInstance = {
        ...p,
        currentHp: d.maxHp,
        currentWill: d.maxWill,
        statuses: [],
        lethalDamage: 0,
        lethalDamageStabilized: false,
      };
      delete nextPokemon.healLockedUntilNextDay;
      delete nextPokemon.gourmetFedToday;
      return nextPokemon;
    });
    return {
      updatedTrainer,
      updatedTeam,
      foodConsumed,
      warningsIt,
      summaryText: `⛺ Riposo / Accampamento (Override Master): PS, PV, Stati, Danni Letali (0) e Cariche Mega (10/10) ripristinati${
        consumeFood
          ? ` (${foodConsumed}/${team.length} razioni Cibo Pokémon consumate).`
          : ' (senza consumo razioni).'
      }`,
    };
  }

  // Corebook 3.0 pp. 28, 65, 67, 122, 127, 622:
  // - 1 PS ogni 8 ore di riposo naturale (bloccato se healLockedUntilNextDay e < 24h)
  // - 1 Danno Letale ogni 16 ore SOLO se stabilizzato (altrimenti avviso morbido: peggiora di 1/ora)
  // - Stati cronici preservati durante il riposo naturale
  // - Cariche Pietrachiave Mega (10/10) e reset blocco cure giornaliero solo con riposo >= 24 ore
  // - Volontà ripristinata solo dopo riposo multi-giorno (>= 48 ore / 2+ giorni)
  // - Cibo Pokémon essiccato: 0 bonus Felicità
  const hpHeal = Math.floor(hours / 8);
  const lethalHeal = Math.floor(hours / 16);
  const isFullDayRest = hours >= 24;
  const isMultiDayRest = hours >= 48;

  const prevTrHp = trainer.currentHp ?? trDerived.maxHp;
  const nextTrHp =
    prevTrHp >= trDerived.maxHp
      ? prevTrHp
      : Math.min(trDerived.maxHp, prevTrHp + hpHeal);

  const updatedTrainer: Trainer = {
    ...trainer,
    ...(trainerInput.zMoveUsedToday && !isFullDayRest
      ? { zMoveUsedToday: true }
      : {}),
    currentHp: nextTrHp,
    currentWill: isMultiDayRest
      ? trDerived.maxWill
      : (trainer.currentWill ?? trDerived.maxWill),
    statuses: trainer.statuses ?? [],
    megaCharges: isFullDayRest ? MAX_MEGA_KEYSTONE_CHARGES : trainer.megaCharges,
  };
  if (isFullDayRest) {
    delete updatedTrainer.zMoveUsedToday;
  }

  const updatedTeam = team.map((p) => {
    const sp = speciesMap[p.speciesId];
    if (!sp) return p;
    const d = calculateDerivedStats(p, sp, defenseMode);
    const isHealLocked = Boolean(p.healLockedUntilNextDay) && !isFullDayRest;
    let nextHp: number;
    if (isHealLocked) {
      nextHp = p.currentHp;
      warningsIt.push(
        `⚠️ ${p.nickname} ha già usato Pozione Max o Ricarica Totale oggi e non può recuperare PS col riposo naturale fino al giorno successivo (Corebook 3.0 p. 122 — Override Master disponibile).`,
      );
    } else {
      nextHp =
        p.currentHp >= d.maxHp ? p.currentHp : Math.min(d.maxHp, p.currentHp + hpHeal);
    }
    const prevLethal = p.lethalDamage ?? 0;
    let nextLethal = prevLethal;
    let nextStabilized = p.lethalDamageStabilized;

    if (prevLethal > 0) {
      if (p.lethalDamageStabilized) {
        nextLethal = Math.max(0, prevLethal - lethalHeal);
        if (nextLethal === 0) {
          nextStabilized = false;
        }
      } else {
        warningsIt.push(
          `⚠️ ${p.nickname} ha ${prevLethal} Danni Letali non stabilizzati: senza stabilizzazione medica peggiorano di 1 ogni ora (Corebook 3.0 p. 67) e non guariscono col riposo naturale.`,
        );
      }
    }

    const nextPokemon: PokemonInstance = {
      ...p,
      currentHp: nextHp,
      currentWill: isMultiDayRest ? d.maxWill : p.currentWill,
      statuses: p.statuses,
      lethalDamage: nextLethal,
      ...(nextStabilized !== undefined
        ? { lethalDamageStabilized: nextStabilized }
        : {}),
    };
    if (isFullDayRest) {
      delete nextPokemon.healLockedUntilNextDay;
      delete nextPokemon.gourmetFedToday;
    }
    return nextPokemon;
  });

  return {
    updatedTrainer,
    updatedTeam,
    foodConsumed,
    ...(warningsIt.length > 0 ? { warningsIt } : {}),
    summaryText: `⛺ Riposo / Accampamento (${hours}h): +${hpHeal} PS naturali${
      isMultiDayRest ? ', PV ripristinati (riposo multi-giorno)' : ''
    }${isFullDayRest ? ', Cariche Mega (10/10) ripristinate' : ''}${
      consumeFood
        ? ` (${foodConsumed}/${team.length} razioni Cibo Pokémon consumate).`
        : ' (senza consumo razioni).'
    }`,
  };
}

// ---------------------------------------------------------------------------
// Pensione Pokémon (Corebook 3.0 ITA p. 117)
// ---------------------------------------------------------------------------

export interface DaycareStayResult {
  days: number;
  dailyRolls: number[];
  tpGained: number;
  happinessDelta: number;
  loyaltyDelta: number;
  updatedPokemon: PokemonInstance;
  summaryText: string;
}

export interface DaycareStayOptions {
  resetAfterWithdraw?: boolean;
}

export function runDaycareStay(
  pokemon: PokemonInstance,
  days: number,
  rng: () => number = Math.random,
  options?: DaycareStayOptions,
): DaycareStayResult {
  if (!Number.isFinite(days) || Math.floor(days) <= 0) {
    return {
      days: 0,
      dailyRolls: [],
      tpGained: 0,
      happinessDelta: 0,
      loyaltyDelta: 0,
      updatedPokemon: pokemon,
      summaryText: `🏡 Pensione: durata non valida per ${pokemon.nickname} (nessun effetto applicato).`,
    };
  }
  const safeDays = Math.min(30, Math.floor(days));
  const prevDays =
    typeof pokemon.daycareStayDays === 'number' &&
    Number.isFinite(pokemon.daycareStayDays)
      ? Math.max(0, Math.floor(pokemon.daycareStayDays))
      : 0;
  const nextDays = prevDays + safeDays;
  const dailyRolls: number[] = [];
  let tpGained = 0;
  for (let i = 0; i < safeDays; i++) {
    const d6 = rollDie(rng);
    dailyRolls.push(d6);
    tpGained += d6;
  }
  const rawHappinessDelta = prevDays === 0 ? 1 : 0;
  const loyaltyLoss = Math.floor(nextDays / 5) - Math.floor(prevDays / 5);
  const rawLoyaltyDelta = loyaltyLoss > 0 ? -loyaltyLoss : 0;
  const nextHappiness = Math.min(5, Math.max(0, pokemon.happiness + rawHappinessDelta));
  const nextLoyalty = Math.min(5, Math.max(0, pokemon.loyalty + rawLoyaltyDelta));
  const happinessDelta = nextHappiness - pokemon.happiness;
  const loyaltyDelta = nextLoyalty - pokemon.loyalty;

  const updatedPokemon: PokemonInstance = {
    ...pokemon,
    trainingPoints: pokemon.trainingPoints + tpGained,
    happiness: nextHappiness,
    loyalty: nextLoyalty,
  };
  if (options?.resetAfterWithdraw) {
    delete updatedPokemon.daycareStayDays;
  } else {
    updatedPokemon.daycareStayDays = nextDays;
  }

  return {
    days: safeDays,
    dailyRolls,
    tpGained,
    happinessDelta,
    loyaltyDelta,
    updatedPokemon,
    summaryText: `🏡 Pensione (${safeDays} ${safeDays === 1 ? 'giorno' : 'giorni'}): ${pokemon.nickname} guadagna +${tpGained} PA (${dailyRolls.join('+')})${
      happinessDelta > 0 ? `, +${happinessDelta} Felicità` : ''
    }${loyaltyDelta < 0 ? `, ${loyaltyDelta} Lealtà (assenza prolungata)` : ''}.`,
  };
}

// ---------------------------------------------------------------------------
// Mosse Avanzate: Ricorda Mossa (PA), Insegnamosse (Tutor), MT/DT dallo Zaino
// ---------------------------------------------------------------------------

function getMaxKnownMoves(pokemon: PokemonInstance): number {
  return Math.max(4, pokemon.attributes.insight + 3);
}

const EVOLUTIVE_STAGE_INDEX: Record<PokemonSpecies['evolutiveStage'], number> = {
  First: 0,
  Second: 1,
  Final: 2,
  Unknown: 2,
};

const STAGE_MOVE_TP_COSTS: Record<
  PokemonSpecies['evolutiveStage'],
  { currentRank: number; previousRank: number }
> = {
  First: { currentRank: 2, previousRank: 1 },
  Second: { currentRank: 4, previousRank: 2 },
  Final: { currentRank: 6, previousRank: 3 },
  Unknown: { currentRank: 6, previousRank: 3 },
};

export interface LearnMoveCostOptions {
  preEvolutionStagesBack?: 1 | 2;
  preEvolutionSpecies?: PokemonSpecies[];
}

export interface LearnMoveCostResult {
  tpCost: number;
  source:
    | 'current-rank'
    | 'previous-rank'
    | 'pre-evolution-1'
    | 'pre-evolution-2'
    | 'unknown';
  moveRank?: RankId;
}

/**
 * Pure Corebook 3.0 (pp. 113-114) helper computing PA cost for learning
 * a rank move or pre-evolution move from species stage and move rank.
 */
export function getLearnsetMoveTpCost(
  pokemon: Pick<PokemonInstance, 'rank'>,
  species: PokemonSpecies,
  moveId: string,
  options?: LearnMoveCostOptions,
): LearnMoveCostResult {
  const currentRankIdx = getRankIndex(pokemon.rank);
  const matchingEntries = species.learnset.filter(
    (entry) =>
      entry.moveId === moveId && getRankIndex(entry.rank) <= currentRankIdx,
  );
  if (matchingEntries.length > 0) {
    // Use lowest rank entry if move appears multiple times
    const bestEntry = matchingEntries.reduce((lowest, cur) =>
      getRankIndex(cur.rank) < getRankIndex(lowest.rank) ? cur : lowest,
    );
    const stageCosts =
      STAGE_MOVE_TP_COSTS[species.evolutiveStage] ?? STAGE_MOVE_TP_COSTS.First;
    const isCurrentRank = getRankIndex(bestEntry.rank) === currentRankIdx;
    return {
      tpCost: isCurrentRank ? stageCosts.currentRank : stageCosts.previousRank,
      source: isCurrentRank ? 'current-rank' : 'previous-rank',
      moveRank: bestEntry.rank,
    };
  }

  // Corebook 3.0 p. 114: ricordare una mossa da una pre-evoluzione costa
  // 5 PA allo stadio intermedio (Second) e 10 PA allo stadio finale (Final).
  const preEvolutionTpCost =
    species.evolutiveStage === 'Final' || species.evolutiveStage === 'Unknown'
      ? 10
      : 5;

  if (options?.preEvolutionStagesBack === 1) {
    return { tpCost: preEvolutionTpCost, source: 'pre-evolution-1' };
  }
  if (options?.preEvolutionStagesBack === 2) {
    return { tpCost: preEvolutionTpCost, source: 'pre-evolution-2' };
  }

  if (options?.preEvolutionSpecies && options.preEvolutionSpecies.length > 0) {
    const curStageIdx = EVOLUTIVE_STAGE_INDEX[species.evolutiveStage] ?? 0;
    for (const preSp of options.preEvolutionSpecies) {
      const preEntry = preSp.learnset.find(
        (entry) =>
          entry.moveId === moveId && getRankIndex(entry.rank) <= currentRankIdx,
      );
      if (preEntry) {
        const preStageIdx = EVOLUTIVE_STAGE_INDEX[preSp.evolutiveStage] ?? 0;
        const stagesBack = Math.max(1, curStageIdx - preStageIdx);
        return {
          tpCost: preEvolutionTpCost,
          source: stagesBack >= 2 ? 'pre-evolution-2' : 'pre-evolution-1',
          moveRank: preEntry.rank,
        };
      }
    }
  }

  const stageCosts =
    STAGE_MOVE_TP_COSTS[species.evolutiveStage] ?? STAGE_MOVE_TP_COSTS.First;
  return { tpCost: stageCosts.currentRank, source: 'unknown' };
}

export interface RememberMoveOptions extends LearnMoveCostOptions {
  tpCost?: number;
  masterOverride?: boolean;
  replaceMoveId?: string;
}

export function rememberMoveWithTp(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  moveId: string,
  tpCostOrOptions?: number | RememberMoveOptions,
): {
  ok: boolean;
  errorIt?: string;
  warningsIt?: string[];
  tpCost?: number;
  updatedPokemon: PokemonInstance;
} {
  const opts: RememberMoveOptions =
    typeof tpCostOrOptions === 'number'
      ? { tpCost: tpCostOrOptions }
      : (tpCostOrOptions ?? {});
  const masterOverride = opts.masterOverride === true;
  const replaceMoveId = opts.replaceMoveId?.trim() || undefined;
  const warningsIt: string[] = [];

  const maxMoves = getMaxKnownMoves(pokemon);
  if (pokemon.knownMoveIds.includes(moveId)) {
    return {
      ok: false,
      errorIt: 'Il Pokémon conosce già questa mossa.',
      updatedPokemon: pokemon,
    };
  }
  if (replaceMoveId && !pokemon.knownMoveIds.includes(replaceMoveId)) {
    return {
      ok: false,
      errorIt: 'Mossa da sostituire non trovata tra le mosse conosciute.',
      updatedPokemon: pokemon,
    };
  }

  const baseKnown = replaceMoveId
    ? pokemon.knownMoveIds.filter((id) => id !== replaceMoveId)
    : [...pokemon.knownMoveIds];

  if (baseKnown.length >= maxMoves) {
    if (masterOverride) {
      warningsIt.push(
        `Override Master: superato il limite di ${maxMoves} mosse conosciute.`,
      );
    } else {
      return {
        ok: false,
        errorIt: `Limite mosse raggiunto (${maxMoves} = Percezione + 3). Dimentica prima una mossa.`,
        updatedPokemon: pokemon,
      };
    }
  }

  const computed = getLearnsetMoveTpCost(pokemon, species, moveId, opts);
  const learnable = getLearnableMovesForRank(species, pokemon.rank);
  const isKnownFromLearnsetOrPreEvo =
    learnable.includes(moveId) ||
    computed.source === 'pre-evolution-1' ||
    computed.source === 'pre-evolution-2';

  if (!isKnownFromLearnsetOrPreEvo) {
    if (masterOverride) {
      warningsIt.push(
        'Override Master: mossa non presente nel Learnset del Rango attuale o delle pre-evoluzioni.',
      );
    } else {
      return {
        ok: false,
        errorIt: 'Mossa non presente nel Learnset del Rango attuale.',
        updatedPokemon: pokemon,
      };
    }
  }

  const hasExplicitCost =
    typeof opts.tpCost === 'number' && Number.isFinite(opts.tpCost);
  const effectiveCost = hasExplicitCost
    ? Math.max(0, Math.floor(opts.tpCost!))
    : computed.tpCost;

  if (hasExplicitCost && effectiveCost !== computed.tpCost) {
    warningsIt.push(
      `Costo PA personalizzato (${effectiveCost} PA invece del costo Corebook 3.0 di ${computed.tpCost} PA).`,
    );
  }

  let tpSpent = effectiveCost;
  if (pokemon.trainingPoints < effectiveCost) {
    if (masterOverride) {
      tpSpent = Math.min(pokemon.trainingPoints, effectiveCost);
      warningsIt.push(
        `Override Master: PA insufficienti (${pokemon.trainingPoints}/${effectiveCost} PA), mossa appresa comunque.`,
      );
    } else {
      return {
        ok: false,
        errorIt: `PA insufficienti (servono ${effectiveCost} PA).`,
        updatedPokemon: pokemon,
      };
    }
  }

  const updatedPokemon: PokemonInstance = {
    ...pokemon,
    trainingPoints: pokemon.trainingPoints - tpSpent,
    knownMoveIds: [...baseKnown, moveId],
  };
  if (replaceMoveId && updatedPokemon.overcomeLimitMoveId === replaceMoveId) {
    delete updatedPokemon.overcomeLimitMoveId;
  }

  return {
    ok: true,
    tpCost: tpSpent,
    ...(warningsIt.length > 0 ? { warningsIt } : {}),
    updatedPokemon,
  };
}

export interface TeachMoveViaTutorOptions {
  tpCost?: number;
  replaceMoveId?: string;
  masterOverride?: boolean;
}

export function teachMoveViaTutor(
  pokemon: PokemonInstance,
  moveId: string,
  tpCostOrOptions: number | TeachMoveViaTutorOptions = 3,
  options?: TeachMoveViaTutorOptions,
): {
  ok: boolean;
  errorIt?: string;
  warningsIt?: string[];
  updatedPokemon: PokemonInstance;
} {
  const opts: TeachMoveViaTutorOptions =
    typeof tpCostOrOptions === 'number'
      ? { ...options, tpCost: tpCostOrOptions }
      : { ...tpCostOrOptions, ...options };
  const tpCost =
    typeof opts.tpCost === 'number' && Number.isFinite(opts.tpCost)
      ? Math.max(0, Math.floor(opts.tpCost))
      : 3;
  const masterOverride = opts.masterOverride === true;
  const replaceMoveId = opts.replaceMoveId?.trim() || undefined;
  const warningsIt: string[] = [];

  const maxMoves = getMaxKnownMoves(pokemon);
  if (pokemon.knownMoveIds.includes(moveId)) {
    return {
      ok: false,
      errorIt: 'Il Pokémon conosce già questa mossa.',
      updatedPokemon: pokemon,
    };
  }
  if (replaceMoveId && !pokemon.knownMoveIds.includes(replaceMoveId)) {
    return {
      ok: false,
      errorIt: 'Mossa da sostituire non trovata tra le mosse conosciute.',
      updatedPokemon: pokemon,
    };
  }

  const baseKnown = replaceMoveId
    ? pokemon.knownMoveIds.filter((id) => id !== replaceMoveId)
    : [...pokemon.knownMoveIds];

  if (baseKnown.length >= maxMoves) {
    if (masterOverride) {
      warningsIt.push(
        `Override Master: superato il limite di ${maxMoves} mosse conosciute.`,
      );
    } else {
      return {
        ok: false,
        errorIt: `Limite mosse raggiunto (${maxMoves} = Percezione + 3). Dimentica prima una mossa.`,
        updatedPokemon: pokemon,
      };
    }
  }

  let tpSpent = tpCost;
  if (pokemon.trainingPoints < tpCost) {
    if (masterOverride) {
      tpSpent = Math.min(Math.max(0, pokemon.trainingPoints), tpCost);
      warningsIt.push(
        `Override Master: PA insufficienti (${pokemon.trainingPoints}/${tpCost} PA), mossa appresa comunque.`,
      );
    } else {
      return {
        ok: false,
        errorIt: `PA insufficienti per l'Insegnamosse (servono ${tpCost} PA).`,
        updatedPokemon: pokemon,
      };
    }
  }

  const updatedPokemon: PokemonInstance = {
    ...pokemon,
    trainingPoints: pokemon.trainingPoints - tpSpent,
    knownMoveIds: [...baseKnown, moveId],
  };
  if (replaceMoveId && updatedPokemon.overcomeLimitMoveId === replaceMoveId) {
    delete updatedPokemon.overcomeLimitMoveId;
  }

  return {
    ok: true,
    ...(warningsIt.length > 0 ? { warningsIt } : {}),
    updatedPokemon,
  };
}

export interface ApplyTmOptions {
  tpCost?: number;
  masterOverride?: boolean;
}

function isSingleUseTmItem(item: ItemData): boolean {
  if (item.isSingleUse === true) return true;
  if (item.isSingleUse === false) return false;
  return /(?:^|\s)dt(?:\s|$)/i.test(item.nameIt ?? '');
}

export function applyTmItemToPokemon(
  trainerInput: Trainer,
  pokemon: PokemonInstance,
  item: ItemData,
  options?: ApplyTmOptions,
): {
  ok: boolean;
  errorIt?: string;
  warningsIt?: string[];
  tpSpent?: number;
  itemConsumed?: boolean;
  updatedTrainer: Trainer;
  updatedPokemon: PokemonInstance;
  summaryIt?: string;
} {
  const trainer = normalizeTrainer(trainerInput);
  const warningsIt: string[] = [];
  const masterOverride = options?.masterOverride === true;

  if (item.category !== 'tm' || !item.teachMoveId) {
    return {
      ok: false,
      errorIt: 'Questo oggetto non è una MT/DT valida.',
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
    };
  }
  if (getInventoryCount(trainer, item.id) <= 0) {
    return {
      ok: false,
      errorIt: `Non possiedi ${item.nameIt} nello Zaino.`,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
    };
  }
  const maxMoves = getMaxKnownMoves(pokemon);
  if (pokemon.knownMoveIds.includes(item.teachMoveId)) {
    return {
      ok: false,
      errorIt: `${pokemon.nickname} conosce già questa mossa.`,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
    };
  }
  if (pokemon.knownMoveIds.length >= maxMoves) {
    if (masterOverride) {
      warningsIt.push(
        `Override Master: superato il limite di ${maxMoves} mosse conosciute.`,
      );
    } else {
      return {
        ok: false,
        errorIt: `Limite mosse raggiunto (${maxMoves} = Percezione + 3). Dimentica prima una mossa.`,
        updatedTrainer: trainer,
        updatedPokemon: pokemon,
      };
    }
  }

  // Corebook 3.0 p. 114: MT e DT richiedono 5 PA; MT riutilizzabile, DT monouso
  const hasExplicitCost =
    typeof options?.tpCost === 'number' && Number.isFinite(options.tpCost);
  const requestedCost = hasExplicitCost
    ? Math.max(0, Math.floor(options!.tpCost!))
    : masterOverride
      ? 0
      : 5;

  if (hasExplicitCost && requestedCost !== 5) {
    warningsIt.push(
      `Costo PA personalizzato per ${item.nameIt} (${requestedCost} PA invece dei 5 PA del Corebook 3.0).`,
    );
  } else if (masterOverride && !hasExplicitCost) {
    warningsIt.push(
      `Override Master: costo di 5 PA condonato per ${item.nameIt}.`,
    );
  }

  let tpSpent = requestedCost;
  if (pokemon.trainingPoints < requestedCost) {
    if (masterOverride) {
      tpSpent = Math.min(pokemon.trainingPoints, requestedCost);
      warningsIt.push(
        `Override Master: PA insufficienti (${pokemon.trainingPoints}/${requestedCost} PA), ${item.nameIt} applicata comunque.`,
      );
    } else {
      return {
        ok: false,
        errorIt: `PA insufficienti per usare ${item.nameIt} (servono ${requestedCost} PA).`,
        updatedTrainer: trainer,
        updatedPokemon: pokemon,
      };
    }
  }

  const singleUse = isSingleUseTmItem(item);
  const updatedTrainer = singleUse
    ? adjustInventory(trainer, item.id, -1)
    : trainer;

  return {
    ok: true,
    tpSpent,
    itemConsumed: singleUse,
    ...(warningsIt.length > 0 ? { warningsIt } : {}),
    updatedTrainer,
    updatedPokemon: {
      ...pokemon,
      trainingPoints: pokemon.trainingPoints - tpSpent,
      knownMoveIds: [...pokemon.knownMoveIds, item.teachMoveId],
    },
    summaryIt: `${pokemon.nickname} impara la mossa da ${item.nameIt}${
      tpSpent > 0 ? ` (-${tpSpent} PA)` : ''
    }${singleUse ? ' [DT consumato]' : ' [MT riutilizzabile]'}!`,
  };
}

// ---------------------------------------------------------------------------
// Blocco 3 (alpha-1.1.S): Centro Pokémon / Riposo di Gruppo & SceneClock
// ---------------------------------------------------------------------------

export interface PokemonCenterRestOptions {
  allowMasterOverride?: boolean;
  nextDay?: boolean;
}

/**
 * Full medical heal at a Pokémon Center: restores all HP, Will, Statuses,
 * Mega Charges (10/10), and completely clears Lethal Damage (0) without consuming food.
 * Respects `healLockedUntilNextDay` (Corebook v3.0 p. 122) on the same day unless
 * `allowMasterOverride` or `nextDay` is true, and deletes `healLockedUntilNextDay`
 * when healing is permitted.
 */
export function runPokemonCenterRest(
  trainerInput: Trainer,
  team: PokemonInstance[],
  speciesMap: Record<string, PokemonSpecies>,
  defenseMode: DefenseRuleMode,
  options?: PokemonCenterRestOptions,
): CampRestResult {
  const trainer = normalizeTrainer(trainerInput);
  const trDerived = calculateTrainerDerivedStats(trainer, defenseMode);
  const allowMasterOverride = Boolean(options?.allowMasterOverride);
  const nextDay = Boolean(options?.nextDay);
  const warningsIt: string[] = [];

  const updatedTrainer: Trainer = {
    ...trainer,
    ...(trainerInput.openPotionUnits
      ? { openPotionUnits: { ...trainerInput.openPotionUnits } }
      : {}),
    ...(trainerInput.zMoveUsedToday && !nextDay
      ? { zMoveUsedToday: true }
      : {}),
    currentHp: trDerived.maxHp,
    currentWill: trDerived.maxWill,
    statuses: [],
    megaCharges: MAX_MEGA_KEYSTONE_CHARGES,
  };
  if (nextDay) {
    delete updatedTrainer.zMoveUsedToday;
  }

  let lockedCount = 0;
  const updatedTeam = team.map((p) => {
    const sp = speciesMap[p.speciesId];
    if (!sp) return p;
    const d = calculateDerivedStats(p, sp, defenseMode);
    const isHealLocked =
      Boolean(p.healLockedUntilNextDay) && !allowMasterOverride && !nextDay;
    const healed: PokemonInstance = {
      ...p,
      currentHp: isHealLocked ? p.currentHp : d.maxHp,
      currentWill: d.maxWill,
      statuses: [],
      lethalDamage: isHealLocked ? (p.lethalDamage ?? 0) : 0,
      ...(p.lethalDamageStabilized !== undefined
        ? {
            lethalDamageStabilized: isHealLocked
              ? p.lethalDamageStabilized
              : false,
          }
        : {}),
    };
    delete healed.isCursed;
    if (isHealLocked) {
      lockedCount += 1;
      warningsIt.push(
        `⚠️ ${p.nickname} ha già usato Pozione Max o Ricarica Totale oggi: il Centro Pokémon non può ripristinarne PS né Danni Letali fino al giorno successivo (Corebook 3.0 p. 122 — Override Master disponibile).`,
      );
    } else {
      if (p.healLockedUntilNextDay) {
        delete healed.healLockedUntilNextDay;
        if (allowMasterOverride && !nextDay) {
          warningsIt.push(
            `Override Master: ignorato il blocco cure giornaliero al Centro Pokémon per ${p.nickname} (PS e Danni Letali ripristinati e blocco rimosso).`,
          );
        }
      }
      if (nextDay) {
        delete healed.gourmetFedToday;
      }
    }
    return healed;
  });

  return {
    updatedTrainer,
    updatedTeam,
    foodConsumed: 0,
    ...(warningsIt.length > 0 ? { warningsIt } : {}),
    summaryText:
      lockedCount > 0
        ? `🏥 Centro Pokémon: PV, Stati e Cariche Mega (10/10) ripristinati (${lockedCount} Pokémon bloccati per PS e Danni Letali fino al giorno successivo).`
        : '🏥 Centro Pokémon: PS, PV, Stati, Danni Letali (0) e Cariche Mega (10/10) completamente ripristinati!',
  };
}

export function runPartyRest(
  trainerInput: Trainer,
  team: PokemonInstance[],
  speciesMap: Record<string, PokemonSpecies>,
  defenseMode: DefenseRuleMode,
  options: {
    mode?: GroupRestMode;
    consumeFood?: boolean;
    hours?: number;
    days?: number;
    masterFullRecovery?: boolean;
    allowMasterOverride?: boolean;
    nextDay?: boolean;
  } = {},
): CampRestResult {
  const mode = options.mode ?? 'camp';
  if (mode === 'pokecenter') {
    return runPokemonCenterRest(trainerInput, team, speciesMap, defenseMode, {
      allowMasterOverride:
        options.allowMasterOverride ?? options.masterFullRecovery,
      nextDay: options.nextDay,
    });
  }
  return runCampRest(
    trainerInput,
    team,
    speciesMap,
    defenseMode,
    options.consumeFood ?? true,
    {
      hours: options.hours,
      days: options.days,
      masterFullRecovery: options.masterFullRecovery,
    },
  );
}

export {
  DEFAULT_SCENE_CLOCK,
  SCENE_ENVIRONMENT_LABELS_IT,
  TIME_OF_DAY_LABELS_IT,
  getNarrativeAbilityReminders,
  normalizeSceneClock,
  type NarrativeAbilityReminder,
};

/**
 * Automatically maps SceneClock (`night`, `cave`, `water`) to Dusk Ball & Dive Ball
 * capture parameters while allowing explicit per-encounter overrides in Arena.
 */
export function deriveCaptureFlagsFromSceneClock(
  clockInput?: Partial<SceneClock> | null,
  overrides?: {
    isNight?: boolean | null;
    inCave?: boolean | null;
    inWater?: boolean | null;
  },
): {
  isNight: boolean;
  inCave: boolean;
  inWater: boolean;
  hasOverride: boolean;
} {
  const clock = normalizeSceneClock(clockInput);
  const isNight =
    typeof overrides?.isNight === 'boolean'
      ? overrides.isNight
      : clock.timeOfDay === 'night';
  const inCave =
    typeof overrides?.inCave === 'boolean'
      ? overrides.inCave
      : clock.environment === 'cave';
  const inWater =
    typeof overrides?.inWater === 'boolean'
      ? overrides.inWater
      : clock.environment === 'water';
  const hasOverride =
    typeof overrides?.isNight === 'boolean' ||
    typeof overrides?.inCave === 'boolean' ||
    typeof overrides?.inWater === 'boolean';

  return { isNight, inCave, inWater, hasOverride };
}

export function advanceSceneClock(
  currentInput: Partial<SceneClock> | null | undefined,
  action: 'next-scene' | 'toggle-time' | 'next-day',
): {
  nextClock: SceneClock;
  dayChanged: boolean;
  sceneChanged: boolean;
} {
  const cur = normalizeSceneClock(currentInput);
  if (action === 'next-scene') {
    return {
      nextClock: {
        ...cur,
        sceneCount: cur.sceneCount + 1,
      },
      dayChanged: false,
      sceneChanged: true,
    };
  }
  if (action === 'toggle-time') {
    if (cur.timeOfDay === 'day') {
      return {
        nextClock: {
          ...cur,
          timeOfDay: 'night',
          sceneCount: cur.sceneCount + 1,
        },
        dayChanged: false,
        sceneChanged: true,
      };
    }
    return {
      nextClock: {
        ...cur,
        day: cur.day + 1,
        timeOfDay: 'day',
        sceneCount: cur.sceneCount + 1,
      },
      dayChanged: true,
      sceneChanged: true,
    };
  }
  return {
    nextClock: {
      ...cur,
      day: cur.day + 1,
      timeOfDay: 'day',
      sceneCount: cur.sceneCount + 1,
    },
    dayChanged: true,
    sceneChanged: true,
  };
}

// NarrativeAbilityReminder & getNarrativeAbilityReminders are re-exported from ./sceneClock above.

export {
  parseEvolutionRequirement,
  resolveEvolutionItemConsumption,
  type EvolutionItemConsumptionResult,
  type EvolutionRequirement,
} from './leveling';

// ---------------------------------------------------------------------------
// v3.0.0 Blocco 3.0-B: Prove Estese di Gruppo Live
// ---------------------------------------------------------------------------

export interface CreateExtendedCheckInput {
  id?: string;
  title: string;
  description?: string;
  suggestedAttribute?: string;
  suggestedSkill?: string;
  targetSuccesses: number;
  maxRounds?: number;
  now?: number;
}

export function createExtendedCheck(input: CreateExtendedCheckInput): ExtendedCheckState {
  const now =
    typeof input.now === 'number' && Number.isFinite(input.now)
      ? input.now
      : Date.now();
  const targetSuccesses = Number.isFinite(input.targetSuccesses)
    ? Math.max(1, Math.floor(input.targetSuccesses))
    : 1;
  const safeMaxRounds =
    typeof input.maxRounds === 'number' &&
    Number.isFinite(input.maxRounds) &&
    input.maxRounds > 0
      ? Math.floor(input.maxRounds)
      : null;

  return {
    id: input.id?.trim() || `ext-${now}`,
    title: input.title.trim() || 'Prova Estesa',
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    ...(input.suggestedAttribute?.trim()
      ? { suggestedAttribute: input.suggestedAttribute.trim() }
      : {}),
    ...(input.suggestedSkill?.trim() ? { suggestedSkill: input.suggestedSkill.trim() } : {}),
    targetSuccesses,
    currentSuccesses: 0,
    ...(safeMaxRounds !== null ? { maxRounds: safeMaxRounds } : {}),
    currentRound: 1,
    status: 'active',
    contributions: [],
    createdAt: now,
  };
}

export const MAX_EXTENDED_CHECK_DICE = 30;

export function addExtendedCheckContribution(
  check: ExtendedCheckState,
  contribution: Omit<ExtendedCheckContribution, 'id' | 'round' | 'timestamp'> & {
    id?: string;
    round?: number;
    timestamp?: number;
  },
): ExtendedCheckState {
  if (check.status !== 'active') return check;
  const timestamp =
    typeof contribution.timestamp === 'number' && Number.isFinite(contribution.timestamp)
      ? contribution.timestamp
      : Date.now();
  const safeDiceRolled = Number.isFinite(contribution.diceRolled)
    ? Math.min(MAX_EXTENDED_CHECK_DICE, Math.max(0, Math.floor(contribution.diceRolled)))
    : 0;
  const maxAllowedSuccesses =
    safeDiceRolled === 0 ? MAX_EXTENDED_CHECK_DICE : safeDiceRolled;
  const safeSuccesses = Number.isFinite(contribution.successes)
    ? Math.min(maxAllowedSuccesses, Math.max(0, Math.floor(contribution.successes)))
    : 0;
  const safeRound =
    typeof contribution.round === 'number' && Number.isFinite(contribution.round)
      ? Math.max(1, Math.floor(contribution.round))
      : check.currentRound;
  const entry: ExtendedCheckContribution = {
    id: contribution.id?.trim() || `extc-${timestamp}-${check.contributions.length + 1}`,
    playerId: contribution.playerId,
    playerName: contribution.playerName,
    actorName: contribution.actorName,
    successes: safeSuccesses,
    diceRolled: safeDiceRolled,
    round: safeRound,
    ...(contribution.note?.trim() ? { note: contribution.note.trim() } : {}),
    timestamp,
  };

  const currentSuccesses = check.currentSuccesses + entry.successes;
  const reachedTarget = currentSuccesses >= check.targetSuccesses;
  const nextStatus = reachedTarget ? 'succeeded' : 'active';

  return {
    ...check,
    currentSuccesses,
    status: nextStatus,
    contributions: [...check.contributions, entry],
    ...(nextStatus !== 'active' && !check.closedAt ? { closedAt: timestamp } : {}),
  };
}

export function advanceExtendedCheckRound(
  check: ExtendedCheckState,
  now: number = Date.now(),
): ExtendedCheckState {
  if (check.status !== 'active') return check;
  const nextRound = check.currentRound + 1;
  const exceededMax =
    typeof check.maxRounds === 'number' &&
    check.maxRounds > 0 &&
    nextRound > check.maxRounds &&
    check.currentSuccesses < check.targetSuccesses;

  if (exceededMax) {
    return {
      ...check,
      currentRound: nextRound,
      status: 'failed',
      closedAt: now,
    };
  }
  return {
    ...check,
    currentRound: nextRound,
  };
}

export function closeExtendedCheck(
  check: ExtendedCheckState,
  forcedStatus?: 'succeeded' | 'failed',
  now: number = Date.now(),
): ExtendedCheckState {
  const nextStatus =
    forcedStatus ??
    (check.currentSuccesses >= check.targetSuccesses ? 'succeeded' : 'failed');
  return {
    ...check,
    status: nextStatus,
    closedAt: now,
  };
}

// ---------------------------------------------------------------------------
// v3.0.0 Blocco 3.0-B: Uova Pokémon
// ---------------------------------------------------------------------------

export {
  DEFAULT_EGG_TOTAL_DAYS,
  MAX_EGG_INCUBATION_DAYS,
  MIN_EGG_TOTAL_DAYS,
  normalizePokemonEgg,
  normalizePokemonEggs,
};

export function createPokemonEgg(input: {
  id?: string;
  speciesId?: string;
  label: string;
  totalDays?: number;
  notes?: string;
  now?: number;
}): PokemonEgg {
  const now =
    typeof input.now === 'number' && Number.isFinite(input.now)
      ? input.now
      : Date.now();
  const totalDays =
    typeof input.totalDays === 'number' && Number.isFinite(input.totalDays)
      ? Math.min(
          MAX_EGG_INCUBATION_DAYS,
          Math.max(MIN_EGG_TOTAL_DAYS, Math.floor(input.totalDays)),
        )
      : DEFAULT_EGG_TOTAL_DAYS;
  const id =
    typeof input.id === 'string' && input.id.trim().length > 0
      ? input.id.trim()
      : `egg-${now}`;
  const speciesId =
    typeof input.speciesId === 'string' && input.speciesId.trim().length > 0
      ? input.speciesId.trim()
      : undefined;
  const label =
    typeof input.label === 'string' && input.label.trim().length > 0
      ? input.label.trim()
      : 'Uovo Pokémon';
  const notes =
    typeof input.notes === 'string' && input.notes.trim().length > 0
      ? input.notes.trim()
      : undefined;
  return {
    id,
    ...(speciesId ? { speciesId } : {}),
    label,
    daysRemaining: totalDays,
    totalDays,
    ...(notes ? { notes } : {}),
    createdAt: now,
  };
}

export function advanceEggsByDays(
  eggs: readonly PokemonEgg[],
  days: number,
): {
  updatedEggs: PokemonEgg[];
  newlyReadyEggIds: string[];
  readyEggIds: string[];
} {
  const safeDays =
    typeof days === 'number' && Number.isFinite(days)
      ? Math.max(0, Math.floor(days))
      : 0;
  const newlyReadyEggIds: string[] = [];
  const readyEggIds: string[] = [];
  const normalizedEggs = normalizePokemonEggs(eggs);

  const updatedEggs = normalizedEggs.map((egg) => {
    const nextRemaining = Math.max(0, egg.daysRemaining - safeDays);
    if (egg.daysRemaining > 0 && nextRemaining === 0) {
      newlyReadyEggIds.push(egg.id);
    }
    if (nextRemaining === 0) {
      readyEggIds.push(egg.id);
    }
    return {
      ...egg,
      daysRemaining: nextRemaining,
    };
  });

  return { updatedEggs, newlyReadyEggIds, readyEggIds };
}

export function buildHatchedPokemonFromEgg(
  egg: PokemonEgg,
  species: PokemonSpecies,
  options: {
    nickname?: string;
    instanceId?: string;
    defenseMode?: DefenseRuleMode;
    movesMap?: Record<string, MoveData>;
  } = {},
): PokemonInstance {
  const created = createPokemonFromSpecies(
    species,
    'starter',
    options.movesMap ?? {},
    {
      nickname: options.nickname?.trim() || species.name,
      instanceId: options.instanceId?.trim() || `hatch-${egg.id}`,
      defenseMode: options.defenseMode ?? 'videogame',
      isWild: false,
    },
  );
  if (!options.movesMap && created.knownMoveIds.length === 0) {
    const fallbackMoves = getLearnableMovesForRank(species, 'starter').slice(
      0,
      Math.max(4, created.attributes.insight + 3),
    );
    return {
      ...created,
      knownMoveIds: fallbackMoves,
    };
  }
  return created;
}

// ---------------------------------------------------------------------------
// v3.0.0 Blocco 3.0-B: Abilità Giornaliere & Tick "Nuovo Giorno" Manuale
// ---------------------------------------------------------------------------

export type PickupValueTierId =
  | 'starter_rookie'
  | 'standard_advanced'
  | 'expert_plus';

export interface PickupValueTierConfig {
  id: PickupValueTierId;
  minValue: number;
  maxValue: number;
  labelIt: string;
  fallbackItemIds: readonly string[];
}

/**
 * Corebook v3.0 ITA p. 582 — Raccolta (Pickup):
 * Rango Iniziale e Principiante: 10 - 100
 * Rango Standard e Avanzato: 100 - 500
 * Rango Esperto e Più: 500 - 1000
 */
export const PICKUP_VALUE_TIERS: Readonly<
  Record<PickupValueTierId, PickupValueTierConfig>
> = {
  starter_rookie: {
    id: 'starter_rookie',
    minValue: 10,
    maxValue: 100,
    labelIt: 'Rango Iniziale e Principiante (₽10–100)',
    fallbackItemIds: ['antidoto', 'cibo-pokemon'],
  },
  standard_advanced: {
    id: 'standard_advanced',
    minValue: 100,
    maxValue: 500,
    labelIt: 'Rango Standard e Avanzato (₽100–500)',
    fallbackItemIds: [
      'poke-ball',
      'pozione',
      'antiparalisi',
      'acqua-fresca',
      'antigelo',
      'antiscottatura',
      'sveglia',
      'gassosa',
      'limonata',
      'latte-mumu',
    ],
  },
  expert_plus: {
    id: 'expert_plus',
    minValue: 500,
    maxValue: 1000,
    labelIt: 'Rango Esperto e Più (₽500–1000)',
    fallbackItemIds: ['great-ball', 'superpozione', 'cura-totale'],
  },
};

export function getPickupValueTierForRank(rank: RankId): PickupValueTierConfig {
  if (rank === 'starter' || rank === 'rookie') {
    return PICKUP_VALUE_TIERS.starter_rookie;
  }
  if (rank === 'standard' || rank === 'advanced') {
    return PICKUP_VALUE_TIERS.standard_advanced;
  }
  return PICKUP_VALUE_TIERS.expert_plus;
}

export function getPickupPoolForRank(
  rank: RankId,
  itemsMap?: Record<string, ItemData>,
): string[] {
  const tier = getPickupValueTierForRank(rank);
  if (itemsMap) {
    const tieredFromMap = Object.values(itemsMap)
      .filter(
        (item) =>
          typeof item.price === 'number' &&
          Number.isFinite(item.price) &&
          item.price >= tier.minValue &&
          item.price <= tier.maxValue,
      )
      .map((item) => item.id)
      .sort();
    if (tieredFromMap.length > 0) {
      return tieredFromMap;
    }
    const existingFallbacks = tier.fallbackItemIds.filter((id) =>
      Boolean(itemsMap[id]),
    );
    if (existingFallbacks.length > 0) {
      return existingFallbacks;
    }
  }
  return [...tier.fallbackItemIds];
}

export interface PickupSceneFind {
  pokemonId: string;
  pokemonName: string;
  rank: RankId;
  tier: PickupValueTierConfig;
  itemId: string;
  quantity: number;
}

export interface ResolvePickupEndOfSceneInput {
  team: readonly PokemonInstance[];
  /**
   * Optional list of instanceIds that remained outside their Poké Ball during the scene
   * (Corebook v3.0 p. 582). If omitted, all conscious team members with Raccolta are eligible.
   */
  outOfBallPokemonIds?: readonly string[];
  itemsMap?: Record<string, ItemData>;
  /** Probability [0, 1] per eligible Pokémon (default 0.5; Master override guarantees 1.0). */
  findChance?: number;
  allowMasterOverride?: boolean;
  rng?: () => number;
}

export interface ResolvePickupEndOfSceneResult {
  finds: PickupSceneFind[];
  notesIt: string[];
}

/**
 * Corebook v3.0 ITA p. 582 — Raccolta (Pickup) a Fine Scena:
 * risolve i ritrovamenti per i Pokémon rimasti fuori dalla Poké Ball,
 * scalando il pool di oggetti sul valore previsto per il Rango del Pokémon.
 */
export function resolvePickupEndOfScene(
  input: ResolvePickupEndOfSceneInput,
): ResolvePickupEndOfSceneResult {
  const rng = input.rng ?? Math.random;
  const allowOverride = Boolean(input.allowMasterOverride);
  const findChance = allowOverride
    ? 1
    : typeof input.findChance === 'number' && Number.isFinite(input.findChance)
      ? Math.max(0, Math.min(1, input.findChance))
      : 0.5;
  const outOfBallSet = input.outOfBallPokemonIds
    ? new Set(input.outOfBallPokemonIds)
    : null;

  const finds: PickupSceneFind[] = [];
  const notesIt: string[] = [];

  for (const p of input.team) {
    if (!hasAbility(p, 'raccolta', 'pickup')) continue;
    if (p.currentHp <= 0 && !allowOverride) continue;
    if (outOfBallSet && !outOfBallSet.has(p.instanceId) && !allowOverride) {
      continue;
    }

    if (rng() < findChance) {
      const tier = getPickupValueTierForRank(p.rank);
      const pool = getPickupPoolForRank(p.rank, input.itemsMap);
      const itemIdx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
      const itemId = pool[itemIdx] ?? tier.fallbackItemIds[0] ?? 'pozione';
      finds.push({
        pokemonId: p.instanceId,
        pokemonName: p.nickname,
        rank: p.rank,
        tier,
        itemId,
        quantity: 1,
      });
      notesIt.push(
        `${p.nickname} (Raccolta, fine scena — ${tier.labelIt}): trova 1x ${itemId}.`,
      );
    }
  }

  return { finds, notesIt };
}

export type RegeneratorHealMode = 'hp' | 'lethal';

export interface OutOfCombatDailyAbilitiesResult {
  updatedTeam: PokemonInstance[];
  honeyGatherPokedollars: number;
  regeneratorHealedByPokemonId: Record<string, number>;
  regeneratorLethalHealedByPokemonId?: Record<string, number>;
  pickupFinds: Array<{ pokemonId: string; pokemonName: string; itemId: string; quantity: number }>;
  notesIt: string[];
}

export const MAX_MANUAL_NEW_DAY_DAYS = 365;
export const MAX_TRAINER_MONEY = 999_999_999;
export const MAX_TRAINER_INVENTORY_KEYS = 300;

export function resolveOutOfCombatDailyAbilities(input: {
  team: readonly PokemonInstance[];
  speciesMap?: Record<string, PokemonSpecies>;
  defenseMode?: DefenseRuleMode;
  days: number;
  triggerHoneyGather: boolean;
  triggerRegenerator: boolean;
  triggerPickup: boolean;
  /**
   * Corebook v3.0 p. 583 — Rigenergia: choose whether to heal up to 4 HP ('hp')
   * or up to 2 Lethal Damage ('lethal') per day (global or per-instanceId map).
   */
  regeneratorMode?: RegeneratorHealMode | Record<string, RegeneratorHealMode>;
  itemsMap?: Record<string, ItemData>;
  rng?: () => number;
}): OutOfCombatDailyAbilitiesResult {
  if (!Number.isFinite(input.days) || Math.floor(input.days) <= 0) {
    return {
      updatedTeam: [...input.team],
      honeyGatherPokedollars: 0,
      regeneratorHealedByPokemonId: {},
      pickupFinds: [],
      notesIt: [],
    };
  }
  const safeDays = Math.min(MAX_MANUAL_NEW_DAY_DAYS, Math.floor(input.days));
  const rng = input.rng ?? Math.random;
  const defenseMode = input.defenseMode ?? 'videogame';
  let honeyGatherPokedollars = 0;
  const regeneratorHealedByPokemonId: Record<string, number> = {};
  const regeneratorLethalHealedByPokemonId: Record<string, number> = {};
  const pickupFinds: Array<{
    pokemonId: string;
    pokemonName: string;
    itemId: string;
    quantity: number;
  }> = [];
  const pickupFindByKey = new Map<
    string,
    {
      pokemonId: string;
      pokemonName: string;
      itemId: string;
      quantity: number;
    }
  >();
  const notesIt: string[] = [];

  const updatedTeam = input.team.map((p) => {
    let nextP = p;

    if (input.triggerHoneyGather && hasAbility(p, 'mielincetta', 'honey-gather')) {
      const gained = 200 * safeDays;
      honeyGatherPokedollars += gained;
      notesIt.push(
        `${p.nickname} (Mielincetta): +₽${gained} (${safeDays} vasett${safeDays === 1 ? 'o' : 'i'} di miele).`,
      );
    }

    if (input.triggerRegenerator && hasAbility(p, 'rigenergia', 'regenerator')) {
      const sp = input.speciesMap?.[p.speciesId];
      if (sp) {
        const maxHp = calculateDerivedStats(p, sp, defenseMode).maxHp;
        const hpMissing = Math.max(0, maxHp - p.currentHp);
        const lethal = p.lethalDamage ?? 0;
        const selectedMode: RegeneratorHealMode | undefined =
          typeof input.regeneratorMode === 'string'
            ? input.regeneratorMode
            : input.regeneratorMode?.[p.instanceId];

        const healLethal = () => {
          if (lethal <= 0) return;
          const lethalHeal = Math.min(lethal, 2 * safeDays);
          nextP = {
            ...nextP,
            lethalDamage: lethal - lethalHeal,
          };
          regeneratorHealedByPokemonId[p.instanceId] = lethalHeal;
          regeneratorLethalHealedByPokemonId[p.instanceId] = lethalHeal;
          notesIt.push(`${p.nickname} (Rigenergia): cura ${lethalHeal} Danni Letali.`);
        };

        const healHp = () => {
          if (hpMissing <= 0) return;
          const healAmount = Math.min(hpMissing, 4 * safeDays);
          nextP = {
            ...nextP,
            currentHp: nextP.currentHp + healAmount,
          };
          regeneratorHealedByPokemonId[p.instanceId] = healAmount;
          notesIt.push(`${p.nickname} (Rigenergia): recupera +${healAmount} PS.`);
        };

        if (selectedMode === 'lethal') {
          healLethal();
        } else if (selectedMode === 'hp') {
          healHp();
        } else if (hpMissing > 0) {
          healHp();
        } else if (lethal > 0) {
          healLethal();
        }
      }
    }

    if (input.triggerPickup && hasAbility(p, 'raccolta', 'pickup')) {
      const tier = getPickupValueTierForRank(p.rank);
      const pool = getPickupPoolForRank(p.rank, input.itemsMap);
      const pokemonPickupCounts = new Map<string, number>();
      for (let d = 0; d < safeDays; d++) {
        // 50% base chance per roll for a Pickup find (deterministic via injectable rng)
        if (rng() < 0.5) {
          const itemIdx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
          const itemId = pool[itemIdx] ?? tier.fallbackItemIds[0] ?? 'pozione';
          pokemonPickupCounts.set(itemId, (pokemonPickupCounts.get(itemId) ?? 0) + 1);
        }
      }
      for (const [itemId, quantity] of pokemonPickupCounts.entries()) {
        const key = `${p.instanceId}\0${itemId}`;
        const existing = pickupFindByKey.get(key);
        if (existing) {
          existing.quantity += quantity;
        } else {
          const entry = {
            pokemonId: p.instanceId,
            pokemonName: p.nickname,
            itemId,
            quantity,
          };
          pickupFindByKey.set(key, entry);
          pickupFinds.push(entry);
        }
        notesIt.push(
          `${p.nickname} (Raccolta — ${tier.labelIt}): trova ${quantity}x ${itemId}.`,
        );
      }
    }

    return nextP;
  });

  return {
    updatedTeam,
    honeyGatherPokedollars,
    regeneratorHealedByPokemonId,
    ...(Object.keys(regeneratorLethalHealedByPokemonId).length > 0
      ? { regeneratorLethalHealedByPokemonId }
      : {}),
    pickupFinds,
    notesIt,
  };
}

export function executeManualNewDayTick(input: {
  trainer: Trainer;
  team: readonly PokemonInstance[];
  pcBox?: readonly PokemonInstance[];
  daycareIds?: readonly string[];
  speciesMap: Record<string, PokemonSpecies>;
  itemsMap?: Record<string, ItemData>;
  defenseMode?: DefenseRuleMode;
  options: ManualNewDayOptions;
  rng?: () => number;
}): {
  trainer: Trainer;
  team: PokemonInstance[];
  pcBox: PokemonInstance[];
  report: ManualNewDayReport;
} {
  const rawDays = input.options.days;
  const safeDays =
    typeof rawDays === 'number' && Number.isFinite(rawDays)
      ? Math.max(0, Math.min(MAX_MANUAL_NEW_DAY_DAYS, Math.floor(rawDays)))
      : 1;
  const opts = input.options;
  const defenseMode = input.defenseMode ?? 'videogame';
  const rng = input.rng ?? Math.random;

  let trainer = normalizeTrainer(input.trainer);
  let team = input.team.map((p) => ({ ...p }));
  let pcBox = (input.pcBox ?? []).map((p) => ({ ...p }));

  const summaryLinesIt: string[] = [];
  const warningsIt: string[] = [];
  const daycarePaByPokemonId: Record<string, number> = {};
  const expiredVitamins: Array<{
    pokemonId: string;
    pokemonName: string;
    itemId: string;
    target: string;
  }> = [];
  let healLocksClearedCount = 0;
  let readyToHatchEggIds: string[] = [];
  let rationsConsumed = 0;
  let lethalHealedCount = 0;
  let restApplied = false;
  let keyStoneRecharged = false;

  // Corebook v3.0 [p. 122, 128, 626]: clear Pozione Max / Ricarica Totale heal lock,
  // daily Z-Move usage flag, and decrement 30-day active vitamin timers when at least 1 day passes.
  if (safeDays > 0) {
    if (trainer.zMoveUsedToday) {
      trainer = { ...trainer };
      delete trainer.zMoveUsedToday;
    }
    const advanceDailyItemTimers = (p: PokemonInstance): PokemonInstance => {
      let changed = false;
      let next: PokemonInstance = p;

      if (next.healLockedUntilNextDay) {
        changed = true;
        healLocksClearedCount += 1;
        next = { ...next };
        delete next.healLockedUntilNextDay;
      }

      if (next.gourmetFedToday) {
        changed = true;
        next = { ...next };
        delete next.gourmetFedToday;
      }

      if (next.activeVitamins && next.activeVitamins.length > 0) {
        changed = true;
        next = {
          ...next,
          attributes: { ...next.attributes },
          ...(next.vitaminBoosts ? { vitaminBoosts: { ...next.vitaminBoosts } } : {}),
        };
        const remaining: NonNullable<PokemonInstance['activeVitamins']> = [];
        const sp = input.speciesMap[next.speciesId];

        for (const vit of next.activeVitamins!) {
          const daysLeft = vit.daysRemaining - safeDays;
          if (daysLeft > 0) {
            remaining.push({ ...vit, daysRemaining: daysLeft });
            continue;
          }

          expiredVitamins.push({
            pokemonId: next.instanceId,
            pokemonName: next.nickname,
            itemId: vit.itemId,
            target: vit.target,
          });

          if (vit.target === 'hp') {
            const nextHpBonus = Math.max(0, (next.vitaminHpBonus ?? 0) - vit.amount);
            if (nextHpBonus > 0) {
              next.vitaminHpBonus = nextHpBonus;
            } else {
              delete next.vitaminHpBonus;
            }
          } else if (vit.target === 'defense') {
            const nextDef = Math.max(0, (next.vitaminDefenseBonus ?? 0) - vit.amount);
            if (nextDef > 0) {
              next.vitaminDefenseBonus = nextDef;
            } else {
              delete next.vitaminDefenseBonus;
            }
          } else if (vit.target === 'spDefense') {
            const nextSpDef = Math.max(0, (next.vitaminSpDefenseBonus ?? 0) - vit.amount);
            if (nextSpDef > 0) {
              next.vitaminSpDefenseBonus = nextSpDef;
            } else {
              delete next.vitaminSpDefenseBonus;
            }
          } else if (vit.target === 'will') {
            const nextWill = Math.max(0, (next.vitaminWillBonus ?? 0) - vit.amount);
            if (nextWill > 0) {
              next.vitaminWillBonus = nextWill;
            } else {
              delete next.vitaminWillBonus;
            }
          } else {
            const minAttr = sp ? sp.attributes[vit.target].min : 1;
            next.attributes[vit.target] = Math.max(
              minAttr,
              next.attributes[vit.target] - vit.amount,
            );
            if (next.vitaminBoosts) {
              const prevBoost = next.vitaminBoosts[vit.target] ?? 0;
              const nextBoost = Math.max(0, prevBoost - vit.amount);
              if (nextBoost > 0) {
                next.vitaminBoosts[vit.target] = nextBoost;
              } else {
                delete next.vitaminBoosts[vit.target];
              }
              if (Object.keys(next.vitaminBoosts).length === 0) {
                delete next.vitaminBoosts;
              }
            }
          }
        }

        if (remaining.length > 0) {
          next.activeVitamins = remaining;
        } else {
          delete next.activeVitamins;
        }

        if (sp) {
          const updatedDerived = calculateDerivedStats(next, sp, defenseMode);
          next.currentHp = Math.min(next.currentHp, updatedDerived.maxHp);
          next.currentWill = Math.min(next.currentWill, updatedDerived.maxWill);
        }
      }

      return changed ? next : p;
    };

    team = team.map(advanceDailyItemTimers);
    pcBox = pcBox.map(advanceDailyItemTimers);

    if (healLocksClearedCount > 0) {
      summaryLinesIt.push(
        `Blocco cure (Pozione Max / Ricarica Totale) rimosso per ${healLocksClearedCount} Pokémon.`,
      );
    }
    if (expiredVitamins.length > 0) {
      const labels = expiredVitamins.map((e) => {
        const itemName = input.itemsMap?.[e.itemId]?.nameIt ?? e.itemId;
        return `${e.pokemonName} (${itemName})`;
      });
      summaryLinesIt.push(`Vitamine scadute: ${labels.join(', ')}.`);
    }
  }

  const trDerived = calculateTrainerDerivedStats(trainer, defenseMode);

  // Valuta le abilità giornaliere (es. Rigenergia) PRIMA del riposo lungo,
  // così hpMissing riflette i danni reali della squadra.
  const dailyAb = resolveOutOfCombatDailyAbilities({
    team,
    speciesMap: input.speciesMap,
    defenseMode,
    days: safeDays,
    triggerHoneyGather: opts.triggerHoneyGather,
    triggerRegenerator: opts.triggerRegenerator,
    triggerPickup: opts.triggerPickup,
    itemsMap: input.itemsMap,
    rng,
  });
  team = dailyAb.updatedTeam;

  const restHours = safeDays * 24;
  const hpHeal = Math.floor(restHours / 8);
  const lethalHeal = Math.floor(restHours / 16);
  const isMultiDayRest = safeDays >= 2;

  if (opts.applyLongRest) {
    restApplied = true;
    if (opts.masterFullRecovery) {
      warningsIt.push(
        'Override Master attivo: applicato recupero completo nel tick giornaliero.',
      );
      trainer = {
        ...trainer,
        currentHp: trDerived.maxHp,
        currentWill: trDerived.maxWill,
        statuses: [],
      };
      team = team.map((p) => {
        const sp = input.speciesMap[p.speciesId];
        if (!sp) return p;
        const d = calculateDerivedStats(p, sp, defenseMode);
        return {
          ...p,
          currentHp: d.maxHp,
          currentWill: d.maxWill,
          statuses: [],
        };
      });
      summaryLinesIt.push(
        'Riposo lungo (Override Master): PS, PV e stati alterati ripristinati.',
      );
    } else {
      const prevTrHp = trainer.currentHp ?? trDerived.maxHp;
      const nextTrHp =
        prevTrHp >= trDerived.maxHp
          ? prevTrHp
          : Math.min(trDerived.maxHp, prevTrHp + hpHeal);
      trainer = {
        ...trainer,
        currentHp: nextTrHp,
        currentWill: isMultiDayRest
          ? trDerived.maxWill
          : (trainer.currentWill ?? trDerived.maxWill),
        statuses: trainer.statuses ?? [],
      };
      team = team.map((p) => {
        const sp = input.speciesMap[p.speciesId];
        if (!sp) return p;
        const d = calculateDerivedStats(p, sp, defenseMode);
        const nextHp =
          p.currentHp >= d.maxHp
            ? p.currentHp
            : Math.min(d.maxHp, p.currentHp + hpHeal);
        return {
          ...p,
          currentHp: nextHp,
          currentWill: isMultiDayRest ? d.maxWill : p.currentWill,
          statuses: p.statuses,
        };
      });
      summaryLinesIt.push(
        `Riposo naturale applicato (${restHours}h): +${hpHeal} PS${
          isMultiDayRest ? ', PV ripristinati (riposo multi-giorno)' : ''
        }.`,
      );
    }
  }

  if (opts.rechargeKeyStone) {
    keyStoneRecharged = true;
    trainer = {
      ...trainer,
      megaCharges: MAX_MEGA_KEYSTONE_CHARGES,
    };
    summaryLinesIt.push('Pietrachiave ricaricata (10/10 Cariche Mega).');
  }

  if (opts.healLethalDamage && safeDays > 0) {
    team = team.map((p) => {
      const prev = p.lethalDamage ?? 0;
      if (prev <= 0) return p;
      if (opts.masterFullRecovery) {
        lethalHealedCount += prev;
        return {
          ...p,
          lethalDamage: 0,
          ...(p.lethalDamageStabilized !== undefined
            ? { lethalDamageStabilized: false }
            : {}),
        };
      }
      if (!p.lethalDamageStabilized) {
        warningsIt.push(
          `⚠️ ${p.nickname} ha ${prev} Danni Letali non stabilizzati: senza stabilizzazione medica peggiorano di 1 ogni ora (Corebook 3.0 p. 67) e non guariscono col riposo naturale.`,
        );
        return p;
      }
      const healed = Math.min(prev, lethalHeal);
      lethalHealedCount += healed;
      const nextLethal = prev - healed;
      return {
        ...p,
        lethalDamage: nextLethal,
        ...(nextLethal === 0 ? { lethalDamageStabilized: false } : {}),
      };
    });
    if (lethalHealedCount > 0) {
      summaryLinesIt.push(
        `Guarigione naturale: recuperati ${lethalHealedCount} Danni Letali stabilizzati in squadra.`,
      );
    }
  }

  if (opts.consumeRations && team.length > 0 && safeDays > 0) {
    const available = getInventoryCount(trainer, 'cibo-pokemon');
    const desired = safeDays * team.length;
    rationsConsumed = Math.min(available, desired);
    if (rationsConsumed > 0) {
      trainer = adjustInventory(trainer, 'cibo-pokemon', -rationsConsumed);
      summaryLinesIt.push(`Razioni consumate: ${rationsConsumed}/${desired} Cibo Pokémon.`);
    }
    if (rationsConsumed < desired) {
      warningsIt.push(
        `Razioni insufficienti: consumate ${rationsConsumed} su ${desired} richieste (nessun blocco applicato).`,
      );
    }
  }

  if (opts.advanceDaycare && safeDays > 0) {
    const daycareSet = new Set(input.daycareIds ?? []);
    const applyStay = (p: PokemonInstance): PokemonInstance => {
      if (!daycareSet.has(p.instanceId)) {
        if (!('daycareStayDays' in p)) return p;
        const nextPokemon: PokemonInstance = { ...p };
        delete nextPokemon.daycareStayDays;
        return nextPokemon;
      }
      const stay = runDaycareStay(p, safeDays, rng);
      daycarePaByPokemonId[p.instanceId] = stay.tpGained;
      summaryLinesIt.push(stay.summaryText);
      return stay.updatedPokemon;
    };
    team = team.map(applyStay);
    pcBox = pcBox.map(applyStay);
  }

  if (opts.advanceEggs && safeDays > 0 && (trainer.eggs?.length ?? 0) > 0) {
    const eggRes = advanceEggsByDays(trainer.eggs ?? [], safeDays);
    trainer = {
      ...trainer,
      eggs: eggRes.updatedEggs,
    };
    readyToHatchEggIds = eggRes.readyEggIds;
    if (eggRes.newlyReadyEggIds.length > 0) {
      summaryLinesIt.push(
        `Uova pronte a schiudersi: ${eggRes.newlyReadyEggIds.length}!`,
      );
    } else {
      summaryLinesIt.push(`Avanzata incubazione uova di ${safeDays} giorni.`);
    }
  }

  const prevMoney =
    typeof trainer.money === 'number' && Number.isFinite(trainer.money)
      ? Math.max(0, Math.floor(trainer.money))
      : 0;
  let effectiveHoneyGatherPokedollars = 0;
  if (dailyAb.honeyGatherPokedollars > 0) {
    const unclampedMoney = prevMoney + dailyAb.honeyGatherPokedollars;
    const nextMoney = Math.min(MAX_TRAINER_MONEY, unclampedMoney);
    effectiveHoneyGatherPokedollars = Math.max(0, nextMoney - prevMoney);
    trainer = {
      ...trainer,
      money: nextMoney,
    };
    if (unclampedMoney > MAX_TRAINER_MONEY) {
      warningsIt.push(
        `Mielincetta limitata al tetto massimo di ₽${MAX_TRAINER_MONEY.toLocaleString('it-IT')} (accreditati +₽${effectiveHoneyGatherPokedollars.toLocaleString('it-IT')} su +₽${dailyAb.honeyGatherPokedollars.toLocaleString('it-IT')}).`,
      );
    }
  } else if (prevMoney > MAX_TRAINER_MONEY) {
    trainer = {
      ...trainer,
      money: MAX_TRAINER_MONEY,
    };
  }

  const appliedPickupFinds: ManualNewDayReport['pickupFinds'] = [];
  const skippedPickupByItem = new Map<string, number>();
  for (const find of dailyAb.pickupFinds) {
    const currentInv = trainer.inventory ?? {};
    const hasExistingKey = Object.prototype.hasOwnProperty.call(
      currentInv,
      find.itemId,
    );
    if (
      !hasExistingKey &&
      Object.keys(currentInv).length >= MAX_TRAINER_INVENTORY_KEYS
    ) {
      skippedPickupByItem.set(
        find.itemId,
        (skippedPickupByItem.get(find.itemId) ?? 0) + find.quantity,
      );
      continue;
    }
    trainer = adjustInventory(trainer, find.itemId, find.quantity);
    appliedPickupFinds.push(find);
  }
  if (skippedPickupByItem.size > 0) {
    const skippedLabels = Array.from(skippedPickupByItem.entries()).map(
      ([itemId, qty]) => {
        const itemName = input.itemsMap?.[itemId]?.nameIt ?? itemId;
        return `${qty}x ${itemName}`;
      },
    );
    warningsIt.push(
      `Raccolta: zaino pieno (limite ${MAX_TRAINER_INVENTORY_KEYS} oggetti distinti), oggetti scartati: ${skippedLabels.join(', ')}.`,
    );
  }
  summaryLinesIt.push(...dailyAb.notesIt);

  const trainerOutcome: ManualNewDayTrainerOutcome = {
    trainerName: trainer.name,
    restApplied,
    keyStoneRecharged,
    rationsConsumed,
    lethalHealedCount,
    honeyGatherPokedollars: effectiveHoneyGatherPokedollars,
    pickupFinds: appliedPickupFinds,
    daycarePaByPokemonId,
    readyToHatchEggIds,
    regeneratorHealedByPokemonId: dailyAb.regeneratorHealedByPokemonId,
    ...(expiredVitamins.length > 0 ? { expiredVitamins } : {}),
    ...(healLocksClearedCount > 0 ? { healLocksClearedCount } : {}),
    warningsIt,
  };

  return {
    trainer,
    team,
    pcBox,
    report: {
      daysAdvanced: safeDays,
      summaryLinesIt,
      readyToHatchEggIds,
      pickupFinds: appliedPickupFinds,
      honeyGatherPokedollars: effectiveHoneyGatherPokedollars,
      daycarePaByPokemonId,
      rationsConsumed,
      ...(expiredVitamins.length > 0 ? { expiredVitamins } : {}),
      ...(healLocksClearedCount > 0 ? { healLocksClearedCount } : {}),
      warningsIt,
      trainerOutcome,
    },
  };
}

// ---------------------------------------------------------------------------
// v3.0.0 Blocco 3.0-B: Centro Pokémon 1-clic, Medicina & Crafting Rapido
// ---------------------------------------------------------------------------

export function applyPokemonCenterHeal(input: {
  trainer: Trainer;
  team: readonly PokemonInstance[];
  pcBox?: readonly PokemonInstance[];
  speciesMap: Record<string, PokemonSpecies>;
  defenseMode?: DefenseRuleMode;
  includePcBox?: boolean;
  rechargeKeyStone?: boolean;
  allowMasterOverride?: boolean;
  nextDay?: boolean;
}): {
  trainer: Trainer;
  team: PokemonInstance[];
  pcBox: PokemonInstance[];
  healedCount: number;
  warningsIt?: string[];
  summaryIt: string;
} {
  const defenseMode = input.defenseMode ?? 'videogame';
  const rechargeKeyStone = input.rechargeKeyStone ?? true;
  const includePcBox = input.includePcBox ?? false;
  const allowMasterOverride = Boolean(input.allowMasterOverride);
  const nextDay = Boolean(input.nextDay);

  const baseRest = runPokemonCenterRest(
    input.trainer,
    [...input.team],
    input.speciesMap,
    defenseMode,
    { allowMasterOverride, nextDay },
  );
  const updatedTrainer: Trainer = rechargeKeyStone
    ? baseRest.updatedTrainer
    : { ...baseRest.updatedTrainer, megaCharges: input.trainer.megaCharges ?? 10 };

  const warningsIt = [...(baseRest.warningsIt ?? [])];
  let healedCount = input.team.reduce((acc, p) => {
    if (!input.speciesMap[p.speciesId]) return acc;
    const isHealLocked =
      Boolean(p.healLockedUntilNextDay) && !allowMasterOverride && !nextDay;
    return isHealLocked ? acc : acc + 1;
  }, 0);

  const pcBox = (input.pcBox ?? []).map((p) => {
    if (!includePcBox) return p;
    const sp = input.speciesMap[p.speciesId];
    if (!sp) return p;
    const d = calculateDerivedStats(p, sp, defenseMode);
    const isHealLocked =
      Boolean(p.healLockedUntilNextDay) && !allowMasterOverride && !nextDay;
    const healed: PokemonInstance = {
      ...p,
      currentHp: isHealLocked ? p.currentHp : d.maxHp,
      currentWill: d.maxWill,
      statuses: [],
      lethalDamage: isHealLocked ? (p.lethalDamage ?? 0) : 0,
      ...(p.lethalDamageStabilized !== undefined
        ? {
            lethalDamageStabilized: isHealLocked
              ? p.lethalDamageStabilized
              : false,
          }
        : {}),
    };
    delete healed.isCursed;
    if (isHealLocked) {
      warningsIt.push(
        `⚠️ ${p.nickname} (Box PC) ha già usato Pozione Max o Ricarica Totale oggi: il Centro Pokémon non può ripristinarne PS né Danni Letali fino al giorno successivo (Corebook 3.0 p. 122 — Override Master disponibile).`,
      );
    } else {
      healedCount += 1;
      if (p.healLockedUntilNextDay) {
        delete healed.healLockedUntilNextDay;
        if (allowMasterOverride && !nextDay) {
          warningsIt.push(
            `Override Master: ignorato il blocco cure giornaliero al Centro Pokémon per ${p.nickname} (Box PC; PS e Danni Letali ripristinati e blocco rimosso).`,
          );
        }
      }
      if (nextDay) {
        delete healed.gourmetFedToday;
      }
    }
    return healed;
  });

  return {
    trainer: updatedTrainer,
    team: baseRest.updatedTeam,
    pcBox,
    healedCount,
    ...(warningsIt.length > 0 ? { warningsIt } : {}),
    summaryIt: `Centro Pokémon: curati ${healedCount} Pokémon${
      rechargeKeyStone ? ' e ricaricata Pietrachiave (10/10)' : ''
    }.`,
  };
}

export function evaluateMedicineCheck(input: {
  trainer: Trainer;
  bonusDice?: number;
  difficulty?: number;
  defenseMode?: DefenseRuleMode;
  allowMasterOverride?: boolean;
  rng?: () => number;
}): {
  dicePool: number;
  roll: DiceRollResult;
  successes: number;
  netSuccesses: number;
  painPenalty: number;
  confusionPenalty: number;
  difficulty: number;
  succeeded: boolean;
  warningsIt?: string[];
  summaryIt: string;
} {
  const trainer = normalizeTrainer(input.trainer);
  const rankCfg = getRankConfig(trainer.rank, 'starter');
  const derived = calculateTrainerDerivedStats(
    trainer,
    input.defenseMode ?? 'videogame',
  );
  const clever = trainer.socialAttributes?.clever ?? 1;
  const medicineSkill = trainer.skills?.medicine ?? 0;
  const bonusDice =
    typeof input.bonusDice === 'number' && Number.isFinite(input.bonusDice)
      ? Math.floor(input.bonusDice)
      : 0;
  const difficulty =
    typeof input.difficulty === 'number' && Number.isFinite(input.difficulty)
      ? Math.max(1, Math.floor(input.difficulty))
      : 1;
  const dicePool = Math.max(
    1,
    clever + medicineSkill + rankCfg.skillRollBonusDice + bonusDice,
  );
  const rawPainPenalty = derived.pain.penalty;
  const rawConfusionPenalty = (trainer.statuses ?? []).some(
    (s) => s.id === 'confusion',
  )
    ? rankCfg.tier <= 3
      ? 1
      : rankCfg.tier <= 6
        ? 2
        : 3
    : 0;
  const allowOverride = Boolean(input.allowMasterOverride);
  const painPenalty = allowOverride ? 0 : rawPainPenalty;
  const confusionPenalty = allowOverride ? 0 : rawConfusionPenalty;

  const roll = rollDicePool(dicePool, input.rng ?? Math.random);
  const netSuccesses = Math.max(
    0,
    roll.successes - painPenalty - confusionPenalty,
  );
  const succeeded = netSuccesses >= difficulty;

  const warningsIt: string[] = [];
  if (allowOverride && (rawPainPenalty > 0 || rawConfusionPenalty > 0)) {
    warningsIt.push(
      `Override Master: ignorate penalità dell'Allenatore (Dolore -${rawPainPenalty}, Confusione -${rawConfusionPenalty}) sulla prova di Medicina.`,
    );
  }

  const penaltyNotes: string[] = [];
  if (painPenalty > 0) penaltyNotes.push(`Dolore -${painPenalty}`);
  if (confusionPenalty > 0) penaltyNotes.push(`Confusione -${confusionPenalty}`);
  const penaltySuffix =
    penaltyNotes.length > 0 ? ` [${penaltyNotes.join(', ')}]` : '';

  return {
    dicePool,
    roll,
    successes: netSuccesses,
    netSuccesses,
    painPenalty,
    confusionPenalty,
    difficulty,
    succeeded,
    ...(warningsIt.length > 0 ? { warningsIt } : {}),
    summaryIt: `Medicina (${dicePool} d6 vs diff. ${difficulty}${penaltySuffix} → ${netSuccesses} succ.): ${
      succeeded ? 'trattamento riuscito!' : 'nessun effetto senza supporto extra.'
    }`,
  };
}

export function applyMedicineTreatment(input: {
  targetPokemon: PokemonInstance;
  targetMaxHp: number;
  successes: number;
  mode: 'lethal' | 'status' | 'hp';
  consumedItemId?: string;
  trainerInventory?: Record<string, number>;
  allowMasterOverride?: boolean;
  isReviveItem?: boolean;
  isFullReviveItem?: boolean;
}): {
  ok: boolean;
  updatedPokemon: PokemonInstance;
  updatedInventory?: Record<string, number>;
  summaryIt: string;
} {
  const allowOverride = Boolean(input.allowMasterOverride);
  const updatedInventory = input.trainerInventory
    ? { ...input.trainerInventory }
    : undefined;

  if (
    !Number.isFinite(input.successes) ||
    !Number.isFinite(input.targetMaxHp) ||
    input.targetMaxHp <= 0
  ) {
    return {
      ok: false,
      updatedPokemon: input.targetPokemon,
      ...(updatedInventory ? { updatedInventory } : {}),
      summaryIt: 'Parametri non validi per il trattamento medico.',
    };
  }

  const successes = Math.max(0, Math.floor(input.successes));
  const consumedId = input.consumedItemId;

  if (consumedId && updatedInventory) {
    const qty = updatedInventory[consumedId] ?? 0;
    if (!Number.isFinite(qty) || (qty <= 0 && !allowOverride)) {
      return {
        ok: false,
        updatedPokemon: input.targetPokemon,
        updatedInventory,
        summaryIt: `Oggetto ${consumedId} mancante nell'inventario.`,
      };
    }
  }

  if (successes <= 0 && !allowOverride) {
    return {
      ok: false,
      updatedPokemon: input.targetPokemon,
      ...(updatedInventory ? { updatedInventory } : {}),
      summaryIt: 'Successi insufficienti per completare il trattamento medico.',
    };
  }

  const decrementConsumedItem = (): void => {
    if (!consumedId || !updatedInventory) return;
    const qty = updatedInventory[consumedId] ?? 0;
    if (qty > 0) {
      updatedInventory[consumedId] = qty - 1;
      if (updatedInventory[consumedId] === 0) {
        delete updatedInventory[consumedId];
      }
    }
  };

  const effectiveSuccesses = Math.max(1, successes);
  const hasHealLock = Boolean(input.targetPokemon.healLockedUntilNextDay);
  if (input.mode === 'lethal') {
    const prev = input.targetPokemon.lethalDamage ?? 0;
    if (prev <= 0) {
      return {
        ok: false,
        updatedPokemon: input.targetPokemon,
        ...(updatedInventory ? { updatedInventory } : {}),
        summaryIt: `${input.targetPokemon.nickname} non ha Danni Letali da curare.`,
      };
    }
    if (hasHealLock && !allowOverride) {
      return {
        ok: false,
        updatedPokemon: input.targetPokemon,
        ...(updatedInventory ? { updatedInventory } : {}),
        summaryIt: `${input.targetPokemon.nickname} ha già usato Pozione Max o Ricarica Totale oggi e non può ricevere altre cure fino al giorno successivo (Override Master disponibile).`,
      };
    }
    const healed = Math.min(prev, effectiveSuccesses);
    const nextLethal = prev - healed;
    decrementConsumedItem();
    return {
      ok: true,
      updatedPokemon: {
        ...input.targetPokemon,
        lethalDamage: nextLethal,
        lethalDamageStabilized: nextLethal > 0,
      },
      ...(updatedInventory ? { updatedInventory } : {}),
      summaryIt: `${input.targetPokemon.nickname}: curati ${healed} Danni Letali tramite Medicina${
        nextLethal > 0 ? ' (ferite residue stabilizzate)' : ''
      }${
        hasHealLock && allowOverride
          ? ' (Override Master: ignorato blocco cure fino al giorno successivo)'
          : ''
      }.`,
    };
  }

  if (input.mode === 'status') {
    const statuses = input.targetPokemon.statuses ?? [];
    if (statuses.length === 0) {
      return {
        ok: false,
        updatedPokemon: input.targetPokemon,
        ...(updatedInventory ? { updatedInventory } : {}),
        summaryIt: `${input.targetPokemon.nickname} non ha stati alterati da rimuovere.`,
      };
    }
    const nextStatuses = statuses.slice(1);
    decrementConsumedItem();
    return {
      ok: true,
      updatedPokemon: {
        ...input.targetPokemon,
        statuses: nextStatuses,
      },
      ...(updatedInventory ? { updatedInventory } : {}),
      summaryIt: `${input.targetPokemon.nickname}: stato alterato rimosso tramite Medicina.`,
    };
  }

  const isRevive =
    Boolean(input.isReviveItem) ||
    Boolean(input.isFullReviveItem) ||
    Boolean(consumedId && /revitalizz|revive/i.test(consumedId));
  const isFullRevive =
    Boolean(input.isFullReviveItem) ||
    Boolean(consumedId && /(?:revitalizzante-max|max-revive)/i.test(consumedId));
  if (input.targetPokemon.currentHp <= 0 && !isRevive) {
    return {
      ok: false,
      updatedPokemon: input.targetPokemon,
      ...(updatedInventory ? { updatedInventory } : {}),
      summaryIt: `${input.targetPokemon.nickname} è KO: serve un Revitalizzante per rianimarlo.`,
    };
  }
  if (hasHealLock && !allowOverride) {
    return {
      ok: false,
      updatedPokemon: input.targetPokemon,
      ...(updatedInventory ? { updatedInventory } : {}),
      summaryIt: `${input.targetPokemon.nickname} ha già usato Pozione Max o Ricarica Totale oggi e non può recuperare altri PS fino al giorno successivo (Override Master disponibile).`,
    };
  }
  if (input.targetPokemon.currentHp >= input.targetMaxHp) {
    return {
      ok: false,
      updatedPokemon: input.targetPokemon,
      ...(updatedInventory ? { updatedInventory } : {}),
      summaryIt: `${input.targetPokemon.nickname} è già al massimo dei PS.`,
    };
  }

  const missingHp = Math.max(0, input.targetMaxHp - input.targetPokemon.currentHp);
  const hpGain = isFullRevive
    ? missingHp
    : isRevive
      ? Math.min(missingHp, 1)
      : Math.min(missingHp, effectiveSuccesses * 2);
  const nextHp = Math.max(
    input.targetPokemon.currentHp,
    Math.min(input.targetMaxHp, input.targetPokemon.currentHp + hpGain),
  );
  const shouldStabilizeOnRevive =
    isRevive &&
    input.targetPokemon.currentHp <= 0 &&
    (input.targetPokemon.lethalDamage ?? 0) > 0;
  decrementConsumedItem();
  return {
    ok: true,
    updatedPokemon: {
      ...input.targetPokemon,
      currentHp: nextHp,
      ...(shouldStabilizeOnRevive ? { lethalDamageStabilized: true } : {}),
    },
    ...(updatedInventory ? { updatedInventory } : {}),
    summaryIt: `${input.targetPokemon.nickname}: recuperati +${hpGain} PS tramite Medicina${
      hasHealLock && allowOverride
        ? ' (Override Master: ignorato blocco cure fino al giorno successivo)'
        : ''
    }.`,
  };
}

export interface CraftingRecipe {
  id: string;
  nameIt: string;
  outputItemId: string;
  outputQuantity: number;
  pokedollarCost: number;
  ingredients: Array<{ itemId: string; quantity: number }>;
  difficulty: number;
  skillLabelIt: string;
  descriptionIt: string;
}

/**
 * Recipes reference real item IDs verified in public/data/items.json.
 */
export const CRAFTING_RECIPES: readonly CraftingRecipe[] = [
  {
    id: 'craft-poke-ball',
    nameIt: 'Poké Ball Artigianale',
    outputItemId: 'poke-ball',
    outputQuantity: 1,
    pokedollarCost: 100,
    ingredients: [],
    difficulty: 1,
    skillLabelIt: 'Artigianato',
    descriptionIt: 'Assembla una Poké Ball usando materiali da Ghicocche e componentistica base.',
  },
  {
    id: 'craft-pozione',
    nameIt: 'Pozione Base',
    outputItemId: 'pozione',
    outputQuantity: 1,
    pokedollarCost: 150,
    ingredients: [{ itemId: 'baccarancia', quantity: 1 }],
    difficulty: 1,
    skillLabelIt: 'Medicina / Natura',
    descriptionIt: 'Estrae una Pozione curativa partendo da una Baccarancia e fiale sterili.',
  },
  {
    id: 'craft-cibo-pokemon',
    nameIt: 'Razione / Baccapasta',
    outputItemId: 'cibo-pokemon',
    outputQuantity: 2,
    pokedollarCost: 80,
    ingredients: [{ itemId: 'baccarancia', quantity: 1 }],
    difficulty: 1,
    skillLabelIt: 'Natura / Artigianato',
    descriptionIt: 'Prepara 2 razioni gustose ideali per accampamento e Gare Pokémon.',
  },
];

export function canCraftRecipe(
  inventory: Record<string, number> | undefined,
  pokedollars: number,
  recipeId: string,
): { ok: boolean; missingIt: string[]; recipe?: CraftingRecipe } {
  const recipe = CRAFTING_RECIPES.find((r) => r.id === recipeId);
  if (!recipe) {
    return { ok: false, missingIt: [`Ricetta sconosciuta: ${recipeId}`] };
  }
  const safeMoney = Number.isFinite(pokedollars) ? Math.max(0, pokedollars) : 0;
  const missingIt: string[] = [];
  if (safeMoney < recipe.pokedollarCost) {
    missingIt.push(`₽${recipe.pokedollarCost - safeMoney}`);
  }
  for (const ing of recipe.ingredients) {
    const rawHave = inventory?.[ing.itemId] ?? 0;
    const have = Number.isFinite(rawHave) ? Math.max(0, rawHave) : 0;
    if (have < ing.quantity) {
      missingIt.push(`${ing.quantity - have}x ${ing.itemId}`);
    }
  }
  return { ok: missingIt.length === 0, missingIt, recipe };
}

export function executeCraftingRecipe(input: {
  trainer: Trainer;
  recipeId: string;
  craftingSuccesses?: number;
  allowMasterOverride?: boolean;
}): {
  ok: boolean;
  trainer: Trainer;
  recipe?: CraftingRecipe;
  summaryIt: string;
} {
  let trainer = normalizeTrainer(input.trainer);
  const allowOverride = Boolean(input.allowMasterOverride);
  const check = canCraftRecipe(trainer.inventory, trainer.money, input.recipeId);
  if (!check.recipe) {
    return {
      ok: false,
      trainer,
      summaryIt: check.missingIt[0] ?? 'Ricetta non valida.',
    };
  }
  const recipe = check.recipe;

  if (!check.ok && !allowOverride) {
    return {
      ok: false,
      trainer,
      recipe,
      summaryIt: `Risorse insufficienti per ${recipe.nameIt}: mancano ${check.missingIt.join(', ')}.`,
    };
  }

  if (
    typeof input.craftingSuccesses === 'number' &&
    (!Number.isFinite(input.craftingSuccesses) ||
      input.craftingSuccesses < recipe.difficulty) &&
    !allowOverride
  ) {
    const shownSuccesses = Number.isFinite(input.craftingSuccesses)
      ? input.craftingSuccesses
      : 0;
    return {
      ok: false,
      trainer,
      recipe,
      summaryIt: `Prova di ${recipe.skillLabelIt} fallita (${shownSuccesses}/${recipe.difficulty} successi).`,
    };
  }

  const spendMoney = Math.min(trainer.money, recipe.pokedollarCost);
  trainer = {
    ...trainer,
    money: trainer.money - spendMoney,
  };
  for (const ing of recipe.ingredients) {
    const have = getInventoryCount(trainer, ing.itemId);
    const consume = Math.min(have, ing.quantity);
    if (consume > 0) {
      trainer = adjustInventory(trainer, ing.itemId, -consume);
    }
  }
  trainer = adjustInventory(trainer, recipe.outputItemId, recipe.outputQuantity);

  return {
    ok: true,
    trainer,
    recipe,
    summaryIt: `Creazione completata: +${recipe.outputQuantity}x ${recipe.nameIt}${
      allowOverride && !check.ok ? ' (con override Master)' : ''
    }!`,
  };
}

