import { normalizeAbilityId } from './abilities';
import { rollDicePool, type DiceRollResult } from './dice';
import { adjustInventory, getInventoryCount } from './items';
import { getLearnableMovesForRank } from './leveling';
import { RANK_CONFIGS, calculateDerivedStats } from './ranks';
import { MAX_MEGA_KEYSTONE_CHARGES } from './transformations';
import { calculateTrainerDerivedStats, normalizeTrainer } from './trainer';
import type {
  DefenseRuleMode,
  GroupRestMode,
  ItemData,
  PhysicalAttributeKey,
  PokemonInstance,
  PokemonSkillKey,
  PokemonSpecies,
  SceneClock,
  SceneEnvironmentId,
  TimeOfDayId,
  Trainer,
} from '../types';

// ---------------------------------------------------------------------------
// Sessione di Allenamento (Corebook 3.0 ITA p. 113)
// ---------------------------------------------------------------------------

export interface TrainingSessionResult {
  dicePool: number;
  roll: DiceRollResult;
  succeeded: boolean;
  tpGained: number;
  happinessDelta: number;
  loyaltyDelta: number;
  updatedPokemon: PokemonInstance;
  summaryText: string;
}

export function runTrainingSession(
  pokemon: PokemonInstance,
  attribute: PhysicalAttributeKey,
  skill: PokemonSkillKey,
  difficulty = 2,
  rng: () => number = Math.random,
): TrainingSessionResult {
  const rankCfg = RANK_CONFIGS[pokemon.rank];
  const dicePool = Math.max(
    1,
    (pokemon.attributes[attribute] ?? 1) +
      (pokemon.skills[skill] ?? 0) +
      rankCfg.skillRollBonusDice,
  );
  const roll = rollDicePool(dicePool, rng);
  const succeeded = roll.successes >= difficulty;
  const critical = roll.successes >= difficulty + 2;
  const tpGained = critical ? 3 : succeeded ? 2 : 1;
  const happinessDelta = succeeded ? 1 : 0;
  const loyaltyDelta = critical ? 1 : 0;

  const updatedPokemon: PokemonInstance = {
    ...pokemon,
    trainingPoints: pokemon.trainingPoints + tpGained,
    happiness: Math.min(5, pokemon.happiness + happinessDelta),
    loyalty: Math.min(5, pokemon.loyalty + loyaltyDelta),
  };

  return {
    dicePool,
    roll,
    succeeded,
    tpGained,
    happinessDelta,
    loyaltyDelta,
    updatedPokemon,
    summaryText: `🏋️ Allenamento di ${pokemon.nickname} (${dicePool} d6 vs diff. ${difficulty} → ${roll.successes} succ.): +${tpGained} PA${
      happinessDelta > 0 ? ', +1 Felicità' : ''
    }${loyaltyDelta > 0 ? ', +1 Lealtà' : ''}!`,
  };
}

// ---------------------------------------------------------------------------
// Riposo / Accampamento (Corebook 3.0 ITA pp. 110-112)
// ---------------------------------------------------------------------------

export interface CampRestResult {
  updatedTrainer: Trainer;
  updatedTeam: PokemonInstance[];
  foodConsumed: number;
  summaryText: string;
}

export function runCampRest(
  trainerInput: Trainer,
  team: PokemonInstance[],
  speciesMap: Record<string, PokemonSpecies>,
  defenseMode: DefenseRuleMode,
  consumeFood = true,
): CampRestResult {
  let trainer = normalizeTrainer(trainerInput);
  const trDerived = calculateTrainerDerivedStats(trainer, defenseMode);

  let foodConsumed = 0;
  const availableFood = getInventoryCount(trainer, 'cibo-pokemon');
  if (consumeFood && availableFood > 0 && team.length > 0) {
    foodConsumed = Math.min(availableFood, team.length);
    trainer = adjustInventory(trainer, 'cibo-pokemon', -foodConsumed);
  }

  const updatedTrainer: Trainer = {
    ...trainer,
    currentHp: trDerived.maxHp,
    currentWill: trDerived.maxWill,
    statuses: [],
    megaCharges: MAX_MEGA_KEYSTONE_CHARGES,
  };

  const updatedTeam = team.map((p, idx) => {
    const sp = speciesMap[p.speciesId];
    if (!sp) return p;
    const d = calculateDerivedStats(p, sp, defenseMode);
    const wasFed = !consumeFood || idx < foodConsumed;
    return {
      ...p,
      currentHp: d.maxHp,
      currentWill: d.maxWill,
      statuses: [],
      lethalDamage: Math.max(0, (p.lethalDamage ?? 0) - 2),
      happiness: wasFed ? Math.min(5, p.happiness + 1) : p.happiness,
    };
  });

  return {
    updatedTrainer,
    updatedTeam,
    foodConsumed,
    summaryText: `⛺ Riposo / Accampamento completato: PS, PV e Cariche Mega (10/10) ripristinati${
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

export function runDaycareStay(
  pokemon: PokemonInstance,
  days: number,
  rng: () => number = Math.random,
): DaycareStayResult {
  const safeDays = Math.max(1, Math.min(30, Math.floor(days)));
  const dailyRolls: number[] = [];
  let tpGained = 0;
  for (let i = 0; i < safeDays; i++) {
    const d6 = Math.floor(rng() * 6) + 1;
    dailyRolls.push(d6);
    tpGained += d6;
  }
  const happinessDelta = 1;
  const loyaltyDelta = safeDays >= 5 ? -1 : 0;

  const updatedPokemon: PokemonInstance = {
    ...pokemon,
    trainingPoints: pokemon.trainingPoints + tpGained,
    happiness: Math.min(5, pokemon.happiness + happinessDelta),
    loyalty: Math.max(0, pokemon.loyalty + loyaltyDelta),
  };

  return {
    days: safeDays,
    dailyRolls,
    tpGained,
    happinessDelta,
    loyaltyDelta,
    updatedPokemon,
    summaryText: `🏡 Pensione (${safeDays} ${safeDays === 1 ? 'giorno' : 'giorni'}): ${pokemon.nickname} guadagna +${tpGained} PA (${dailyRolls.join('+')}), +1 Felicità${
      loyaltyDelta < 0 ? ', −1 Lealtà (assenza prolungata)' : ''
    }.`,
  };
}

// ---------------------------------------------------------------------------
// Mosse Avanzate: Ricorda Mossa (PA), Insegnamosse (Tutor), MT/DT dallo Zaino
// ---------------------------------------------------------------------------

export function getMaxKnownMoves(pokemon: PokemonInstance): number {
  return Math.max(4, pokemon.attributes.insight + 3);
}

export function rememberMoveWithTp(
  pokemon: PokemonInstance,
  species: PokemonSpecies,
  moveId: string,
  tpCost = 1,
): { ok: boolean; errorIt?: string; updatedPokemon: PokemonInstance } {
  const maxMoves = getMaxKnownMoves(pokemon);
  if (pokemon.knownMoveIds.includes(moveId)) {
    return {
      ok: false,
      errorIt: 'Il Pokémon conosce già questa mossa.',
      updatedPokemon: pokemon,
    };
  }
  if (pokemon.knownMoveIds.length >= maxMoves) {
    return {
      ok: false,
      errorIt: `Limite mosse raggiunto (${maxMoves} = Percezione + 3). Dimentica prima una mossa.`,
      updatedPokemon: pokemon,
    };
  }
  const learnable = getLearnableMovesForRank(species, pokemon.rank);
  if (!learnable.includes(moveId)) {
    return {
      ok: false,
      errorIt: 'Mossa non presente nel Learnset del Rango attuale.',
      updatedPokemon: pokemon,
    };
  }
  if (pokemon.trainingPoints < tpCost) {
    return {
      ok: false,
      errorIt: `PA insufficienti (servono ${tpCost} PA).`,
      updatedPokemon: pokemon,
    };
  }
  return {
    ok: true,
    updatedPokemon: {
      ...pokemon,
      trainingPoints: pokemon.trainingPoints - tpCost,
      knownMoveIds: [...pokemon.knownMoveIds, moveId],
    },
  };
}

export function teachMoveViaTutor(
  pokemon: PokemonInstance,
  moveId: string,
  tpCost = 3,
): { ok: boolean; errorIt?: string; updatedPokemon: PokemonInstance } {
  const maxMoves = getMaxKnownMoves(pokemon);
  if (pokemon.knownMoveIds.includes(moveId)) {
    return {
      ok: false,
      errorIt: 'Il Pokémon conosce già questa mossa.',
      updatedPokemon: pokemon,
    };
  }
  if (pokemon.knownMoveIds.length >= maxMoves) {
    return {
      ok: false,
      errorIt: `Limite mosse raggiunto (${maxMoves} = Percezione + 3). Dimentica prima una mossa.`,
      updatedPokemon: pokemon,
    };
  }
  if (pokemon.trainingPoints < tpCost) {
    return {
      ok: false,
      errorIt: `PA insufficienti per l'Insegnamosse (servono ${tpCost} PA).`,
      updatedPokemon: pokemon,
    };
  }
  return {
    ok: true,
    updatedPokemon: {
      ...pokemon,
      trainingPoints: pokemon.trainingPoints - tpCost,
      knownMoveIds: [...pokemon.knownMoveIds, moveId],
    },
  };
}

export function applyTmItemToPokemon(
  trainerInput: Trainer,
  pokemon: PokemonInstance,
  item: ItemData,
): {
  ok: boolean;
  errorIt?: string;
  updatedTrainer: Trainer;
  updatedPokemon: PokemonInstance;
  summaryIt?: string;
} {
  const trainer = normalizeTrainer(trainerInput);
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
    return {
      ok: false,
      errorIt: `Limite mosse raggiunto (${maxMoves} = Percezione + 3). Dimentica prima una mossa.`,
      updatedTrainer: trainer,
      updatedPokemon: pokemon,
    };
  }
  return {
    ok: true,
    updatedTrainer: adjustInventory(trainer, item.id, -1),
    updatedPokemon: {
      ...pokemon,
      knownMoveIds: [...pokemon.knownMoveIds, item.teachMoveId],
    },
    summaryIt: `${pokemon.nickname} impara la mossa da ${item.nameIt}!`,
  };
}

// ---------------------------------------------------------------------------
// Blocco 3 (alpha-1.1.S): Centro Pokémon / Riposo di Gruppo & SceneClock
// ---------------------------------------------------------------------------

/**
 * Full medical heal at a Pokémon Center: restores all HP, Will, Statuses,
 * Mega Charges (10/10), and completely clears Lethal Damage (0) without consuming food.
 */
export function runPokemonCenterRest(
  trainerInput: Trainer,
  team: PokemonInstance[],
  speciesMap: Record<string, PokemonSpecies>,
  defenseMode: DefenseRuleMode,
): CampRestResult {
  const trainer = normalizeTrainer(trainerInput);
  const trDerived = calculateTrainerDerivedStats(trainer, defenseMode);

  const updatedTrainer: Trainer = {
    ...trainer,
    currentHp: trDerived.maxHp,
    currentWill: trDerived.maxWill,
    statuses: [],
    megaCharges: MAX_MEGA_KEYSTONE_CHARGES,
  };

  const updatedTeam = team.map((p) => {
    const sp = speciesMap[p.speciesId];
    if (!sp) return p;
    const d = calculateDerivedStats(p, sp, defenseMode);
    return {
      ...p,
      currentHp: d.maxHp,
      currentWill: d.maxWill,
      statuses: [],
      lethalDamage: 0,
    };
  });

  return {
    updatedTrainer,
    updatedTeam,
    foodConsumed: 0,
    summaryText:
      '🏥 Centro Pokémon: PS, PV, Stati, Danni Letali (0) e Cariche Mega (10/10) completamente ripristinati!',
  };
}

export function runPartyRest(
  trainerInput: Trainer,
  team: PokemonInstance[],
  speciesMap: Record<string, PokemonSpecies>,
  defenseMode: DefenseRuleMode,
  options: { mode?: GroupRestMode; consumeFood?: boolean } = {},
): CampRestResult {
  const mode = options.mode ?? 'camp';
  if (mode === 'pokecenter') {
    return runPokemonCenterRest(trainerInput, team, speciesMap, defenseMode);
  }
  return runCampRest(
    trainerInput,
    team,
    speciesMap,
    defenseMode,
    options.consumeFood ?? true,
  );
}

export const DEFAULT_SCENE_CLOCK: SceneClock = {
  day: 1,
  timeOfDay: 'day',
  environment: 'open',
  sceneCount: 1,
};

export const TIME_OF_DAY_LABELS_IT: Record<TimeOfDayId, string> = {
  day: 'Giorno',
  night: 'Notte',
};

export const SCENE_ENVIRONMENT_LABELS_IT: Record<SceneEnvironmentId, string> = {
  open: 'Aperto',
  cave: 'Caverna',
  water: 'Acqua',
};

export function normalizeSceneClock(
  raw?: Partial<SceneClock> | null,
): SceneClock {
  const day =
    typeof raw?.day === 'number' && Number.isFinite(raw.day)
      ? Math.max(1, Math.floor(raw.day))
      : DEFAULT_SCENE_CLOCK.day;
  const timeOfDay: TimeOfDayId =
    raw?.timeOfDay === 'night' ? 'night' : 'day';
  const environment: SceneEnvironmentId =
    raw?.environment === 'cave' || raw?.environment === 'water'
      ? raw.environment
      : 'open';
  const sceneCount =
    typeof raw?.sceneCount === 'number' && Number.isFinite(raw.sceneCount)
      ? Math.max(1, Math.floor(raw.sceneCount))
      : DEFAULT_SCENE_CLOCK.sceneCount;

  return {
    day,
    timeOfDay,
    environment,
    sceneCount,
  };
}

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

export interface NarrativeAbilityReminder {
  ownerName?: string;
  pokemonId: string;
  pokemonNickname: string;
  abilityId: string;
  abilityNameIt: string;
  trigger: 'scene' | 'day';
  noteIt: string;
}

interface NarrativeAbilityMeta {
  nameIt: string;
  trigger: 'scene' | 'day';
  noteIt: string;
}

const NARRATIVE_ABILITY_REMINDERS: Record<string, NarrativeAbilityMeta> = {
  raccolta: {
    nameIt: 'Raccolta',
    trigger: 'scene',
    noteIt: 'Può aver trovato un oggetto a fine scena (a discrezione del Master).',
  },
  pickup: {
    nameIt: 'Raccolta',
    trigger: 'scene',
    noteIt: 'Può aver trovato un oggetto a fine scena (a discrezione del Master).',
  },
  raccattapalle: {
    nameIt: 'Raccattapalle',
    trigger: 'scene',
    noteIt: 'Può recuperare una Poké Ball fallita durante la scena.',
  },
  'ball-fetch': {
    nameIt: 'Raccattapalle',
    trigger: 'scene',
    noteIt: 'Può recuperare una Poké Ball fallita durante la scena.',
  },
  mielincetta: {
    nameIt: 'Mielincetta',
    trigger: 'day',
    noteIt: 'Ottiene 1 vasetto di Miele di qualità oggi (vendibile anche a ₽200).',
  },
  'honey-gather': {
    nameIt: 'Mielincetta',
    trigger: 'day',
    noteIt: 'Ottiene 1 vasetto di Miele di qualità oggi (vendibile anche a ₽200).',
  },
  rigenergia: {
    nameIt: 'Rigenergia',
    trigger: 'day',
    noteIt: 'Cura autonomamente fino a 4 PS o 2 Danni Letali fuori lotta oggi.',
  },
  regenerator: {
    nameIt: 'Rigenergia',
    trigger: 'day',
    noteIt: 'Cura autonomamente fino a 4 PS o 2 Danni Letali fuori lotta oggi.',
  },
  'forza-chimica': {
    nameIt: 'Forza Chimica',
    trigger: 'day',
    noteIt: 'Ricaricata la copia abilità giornaliera (1 volta ogni 24 ore).',
  },
  'power-of-alchemy': {
    nameIt: 'Forza Chimica',
    trigger: 'day',
    noteIt: 'Ricaricata la copia abilità giornaliera (1 volta ogni 24 ore).',
  },
};

/**
 * Collects lightweight reminders for narrative/daily/scene abilities (e.g. Raccolta, Mielincetta)
 * present across one or more Pokémon teams when the scene or day advances.
 */
export function getNarrativeAbilityReminders(
  roster: Array<{ ownerName?: string; pokemon: PokemonInstance }>,
  event: 'scene' | 'day' | 'all',
): NarrativeAbilityReminder[] {
  const reminders: NarrativeAbilityReminder[] = [];
  for (const entry of roster) {
    const rawId = (entry.pokemon.abilityId ?? '').trim().toLowerCase();
    const normId = normalizeAbilityId(rawId);
    const meta =
      NARRATIVE_ABILITY_REMINDERS[rawId] ??
      NARRATIVE_ABILITY_REMINDERS[normId];
    if (!meta) continue;
    if (event === 'scene' && meta.trigger !== 'scene') continue;
    reminders.push({
      ownerName: entry.ownerName,
      pokemonId: entry.pokemon.instanceId,
      pokemonNickname: entry.pokemon.nickname,
      abilityId: entry.pokemon.abilityId,
      abilityNameIt: meta.nameIt,
      trigger: meta.trigger,
      noteIt: meta.noteIt,
    });
  }
  return reminders;
}

export {
  parseEvolutionRequirement,
  resolveEvolutionItemConsumption,
  type EvolutionItemConsumptionResult,
  type EvolutionRequirement,
} from './leveling';
