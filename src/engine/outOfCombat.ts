import { hasAbility, normalizeAbilityId } from './abilities';
import { rollDicePool, type DiceRollResult } from './dice';
import { adjustInventory, getInventoryCount } from './items';
import { createPokemonFromSpecies, getLearnableMovesForRank } from './leveling';
import { RANK_CONFIGS, calculateDerivedStats } from './ranks';
import { MAX_MEGA_KEYSTONE_CHARGES } from './transformations';
import { calculateTrainerDerivedStats, normalizeTrainer } from './trainer';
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
  const now = input.now ?? Date.now();
  return {
    id: input.id?.trim() || `ext-${now}`,
    title: input.title.trim() || 'Prova Estesa',
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    ...(input.suggestedAttribute?.trim()
      ? { suggestedAttribute: input.suggestedAttribute.trim() }
      : {}),
    ...(input.suggestedSkill?.trim() ? { suggestedSkill: input.suggestedSkill.trim() } : {}),
    targetSuccesses: Math.max(1, Math.floor(input.targetSuccesses)),
    currentSuccesses: 0,
    ...(typeof input.maxRounds === 'number' && input.maxRounds > 0
      ? { maxRounds: Math.floor(input.maxRounds) }
      : {}),
    currentRound: 1,
    status: 'active',
    contributions: [],
    createdAt: now,
  };
}

export function addExtendedCheckContribution(
  check: ExtendedCheckState,
  contribution: Omit<ExtendedCheckContribution, 'id' | 'round' | 'timestamp'> & {
    id?: string;
    round?: number;
    timestamp?: number;
  },
): ExtendedCheckState {
  const timestamp = contribution.timestamp ?? Date.now();
  const entry: ExtendedCheckContribution = {
    id: contribution.id?.trim() || `extc-${timestamp}-${check.contributions.length + 1}`,
    playerId: contribution.playerId,
    playerName: contribution.playerName,
    actorName: contribution.actorName,
    successes: Math.max(0, Math.floor(contribution.successes)),
    diceRolled: Math.max(0, Math.floor(contribution.diceRolled)),
    round: contribution.round ?? check.currentRound,
    ...(contribution.note?.trim() ? { note: contribution.note.trim() } : {}),
    timestamp,
  };

  const currentSuccesses = check.currentSuccesses + entry.successes;
  const reachedTarget = currentSuccesses >= check.targetSuccesses;
  const nextStatus =
    check.status === 'active' && reachedTarget ? 'succeeded' : check.status;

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

export function createPokemonEgg(input: {
  id?: string;
  speciesId?: string;
  label: string;
  totalDays?: number;
  notes?: string;
  now?: number;
}): PokemonEgg {
  const now = input.now ?? Date.now();
  const totalDays = Math.max(1, Math.floor(input.totalDays ?? 5));
  return {
    id: input.id?.trim() || `egg-${now}`,
    ...(input.speciesId?.trim() ? { speciesId: input.speciesId.trim() } : {}),
    label: input.label.trim() || 'Uovo Pokémon',
    daysRemaining: totalDays,
    totalDays,
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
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
  const safeDays = Math.max(0, Math.floor(days));
  const newlyReadyEggIds: string[] = [];
  const readyEggIds: string[] = [];

  const updatedEggs = eggs.map((egg) => {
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

/**
 * Fallback real item IDs present in public/data/items.json for Raccolta (Pickup).
 */
const PICKUP_ITEM_POOL: readonly string[] = [
  'poke-ball',
  'pozione',
  'antidoto',
  'baccarancia',
  'cibo-pokemon',
  'baccacedro',
  'superpozione',
];

export interface OutOfCombatDailyAbilitiesResult {
  updatedTeam: PokemonInstance[];
  honeyGatherPokedollars: number;
  regeneratorHealedByPokemonId: Record<string, number>;
  pickupFinds: Array<{ pokemonId: string; pokemonName: string; itemId: string; quantity: number }>;
  notesIt: string[];
}

export function resolveOutOfCombatDailyAbilities(input: {
  team: readonly PokemonInstance[];
  speciesMap?: Record<string, PokemonSpecies>;
  defenseMode?: DefenseRuleMode;
  days: number;
  triggerHoneyGather: boolean;
  triggerRegenerator: boolean;
  triggerPickup: boolean;
  itemsMap?: Record<string, ItemData>;
  rng?: () => number;
}): OutOfCombatDailyAbilitiesResult {
  const safeDays = Math.max(1, Math.floor(input.days));
  const rng = input.rng ?? Math.random;
  const defenseMode = input.defenseMode ?? 'videogame';
  let honeyGatherPokedollars = 0;
  const regeneratorHealedByPokemonId: Record<string, number> = {};
  const pickupFinds: Array<{
    pokemonId: string;
    pokemonName: string;
    itemId: string;
    quantity: number;
  }> = [];
  const notesIt: string[] = [];

  const availablePickupIds = input.itemsMap
    ? PICKUP_ITEM_POOL.filter((id) => Boolean(input.itemsMap?.[id]))
    : [...PICKUP_ITEM_POOL];
  const pool = availablePickupIds.length > 0 ? availablePickupIds : ['pozione'];

  const updatedTeam = input.team.map((p) => {
    let nextP = p;

    if (input.triggerHoneyGather && hasAbility(p, 'mielincetta')) {
      const gained = 200 * safeDays;
      honeyGatherPokedollars += gained;
      notesIt.push(
        `${p.nickname} (Mielincetta): +₽${gained} (${safeDays} vasett${safeDays === 1 ? 'o' : 'i'} di miele).`,
      );
    }

    if (input.triggerRegenerator && hasAbility(p, 'rigenergia')) {
      const sp = input.speciesMap?.[p.speciesId];
      const maxHp = sp
        ? calculateDerivedStats(p, sp, defenseMode).maxHp
        : Math.max(p.currentHp, 10);
      const hpMissing = Math.max(0, maxHp - p.currentHp);
      const lethal = p.lethalDamage ?? 0;

      if (hpMissing > 0) {
        const healAmount = Math.min(hpMissing, 4 * safeDays);
        nextP = {
          ...nextP,
          currentHp: nextP.currentHp + healAmount,
        };
        regeneratorHealedByPokemonId[p.instanceId] = healAmount;
        notesIt.push(`${p.nickname} (Rigenergia): recupera +${healAmount} PS.`);
      } else if (lethal > 0) {
        const lethalHeal = Math.min(lethal, 2 * safeDays);
        nextP = {
          ...nextP,
          lethalDamage: lethal - lethalHeal,
        };
        regeneratorHealedByPokemonId[p.instanceId] = lethalHeal;
        notesIt.push(`${p.nickname} (Rigenergia): cura ${lethalHeal} Danni Letali.`);
      }
    }

    if (input.triggerPickup && hasAbility(p, 'raccolta')) {
      for (let d = 0; d < safeDays; d++) {
        // 50% base chance per day for a Pickup find (deterministic via injectable rng)
        if (rng() < 0.5) {
          const itemIdx = Math.min(pool.length - 1, Math.floor(rng() * pool.length));
          const itemId = pool[itemIdx] ?? 'pozione';
          pickupFinds.push({
            pokemonId: p.instanceId,
            pokemonName: p.nickname,
            itemId,
            quantity: 1,
          });
          notesIt.push(`${p.nickname} (Raccolta): trova 1x ${itemId}.`);
        }
      }
    }

    return nextP;
  });

  return {
    updatedTeam,
    honeyGatherPokedollars,
    regeneratorHealedByPokemonId,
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
  const safeDays = Math.max(1, Math.floor(input.options.days || 1));
  const opts = input.options;
  const defenseMode = input.defenseMode ?? 'videogame';
  const rng = input.rng ?? Math.random;

  let trainer = normalizeTrainer(input.trainer);
  let team = input.team.map((p) => ({ ...p }));
  let pcBox = (input.pcBox ?? []).map((p) => ({ ...p }));

  const summaryLinesIt: string[] = [];
  const warningsIt: string[] = [];
  const daycarePaByPokemonId: Record<string, number> = {};
  let readyToHatchEggIds: string[] = [];
  let rationsConsumed = 0;
  let lethalHealedCount = 0;
  let restApplied = false;
  let keyStoneRecharged = false;

  const trDerived = calculateTrainerDerivedStats(trainer, defenseMode);

  if (opts.applyLongRest) {
    restApplied = true;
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
    summaryLinesIt.push('Riposo lungo applicato: PS, PV e stati alterati ripristinati.');
  }

  if (opts.rechargeKeyStone) {
    keyStoneRecharged = true;
    trainer = {
      ...trainer,
      megaCharges: MAX_MEGA_KEYSTONE_CHARGES,
    };
    summaryLinesIt.push('Pietrachiave ricaricata (10/10 Cariche Mega).');
  }

  if (opts.healLethalDamage) {
    team = team.map((p) => {
      const prev = p.lethalDamage ?? 0;
      if (prev <= 0) return p;
      const healed = Math.min(prev, safeDays);
      lethalHealedCount += healed;
      return {
        ...p,
        lethalDamage: prev - healed,
      };
    });
    if (lethalHealedCount > 0) {
      summaryLinesIt.push(
        `Guarigione naturale: recuperati ${lethalHealedCount} Danni Letali in squadra.`,
      );
    }
  }

  if (opts.consumeRations) {
    const available = getInventoryCount(trainer, 'cibo-pokemon');
    const desired = safeDays;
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

  if (opts.advanceDaycare && input.daycareIds && input.daycareIds.length > 0) {
    const daycareSet = new Set(input.daycareIds);
    const applyStay = (p: PokemonInstance): PokemonInstance => {
      if (!daycareSet.has(p.instanceId)) return p;
      const stay = runDaycareStay(p, safeDays, rng);
      daycarePaByPokemonId[p.instanceId] = stay.tpGained;
      summaryLinesIt.push(stay.summaryText);
      return stay.updatedPokemon;
    };
    team = team.map(applyStay);
    pcBox = pcBox.map(applyStay);
  }

  if (opts.advanceEggs && (trainer.eggs?.length ?? 0) > 0) {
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

  if (dailyAb.honeyGatherPokedollars > 0) {
    trainer = {
      ...trainer,
      money: trainer.money + dailyAb.honeyGatherPokedollars,
    };
  }
  for (const find of dailyAb.pickupFinds) {
    trainer = adjustInventory(trainer, find.itemId, find.quantity);
  }
  summaryLinesIt.push(...dailyAb.notesIt);

  const trainerOutcome: ManualNewDayTrainerOutcome = {
    trainerName: trainer.name,
    restApplied,
    keyStoneRecharged,
    rationsConsumed,
    lethalHealedCount,
    honeyGatherPokedollars: dailyAb.honeyGatherPokedollars,
    pickupFinds: dailyAb.pickupFinds,
    daycarePaByPokemonId,
    readyToHatchEggIds,
    regeneratorHealedByPokemonId: dailyAb.regeneratorHealedByPokemonId,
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
      pickupFinds: dailyAb.pickupFinds,
      honeyGatherPokedollars: dailyAb.honeyGatherPokedollars,
      daycarePaByPokemonId,
      rationsConsumed,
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
}): {
  trainer: Trainer;
  team: PokemonInstance[];
  pcBox: PokemonInstance[];
  healedCount: number;
  summaryIt: string;
} {
  const defenseMode = input.defenseMode ?? 'videogame';
  const rechargeKeyStone = input.rechargeKeyStone ?? true;
  const includePcBox = input.includePcBox ?? false;

  const baseRest = runPokemonCenterRest(
    input.trainer,
    [...input.team],
    input.speciesMap,
    defenseMode,
  );
  const updatedTrainer: Trainer = rechargeKeyStone
    ? baseRest.updatedTrainer
    : { ...baseRest.updatedTrainer, megaCharges: input.trainer.megaCharges ?? 10 };

  let healedCount = baseRest.updatedTeam.length;
  const pcBox = (input.pcBox ?? []).map((p) => {
    if (!includePcBox) return p;
    const sp = input.speciesMap[p.speciesId];
    if (!sp) return p;
    const d = calculateDerivedStats(p, sp, defenseMode);
    healedCount += 1;
    return {
      ...p,
      currentHp: d.maxHp,
      currentWill: d.maxWill,
      statuses: [],
      lethalDamage: 0,
    };
  });

  return {
    trainer: updatedTrainer,
    team: baseRest.updatedTeam,
    pcBox,
    healedCount,
    summaryIt: `Centro Pokémon: curati ${healedCount} Pokémon${
      rechargeKeyStone ? ' e ricaricata Pietrachiave (10/10)' : ''
    }.`,
  };
}

export function evaluateMedicineCheck(input: {
  trainer: Trainer;
  bonusDice?: number;
  difficulty?: number;
  rng?: () => number;
}): {
  dicePool: number;
  roll: DiceRollResult;
  successes: number;
  difficulty: number;
  succeeded: boolean;
  summaryIt: string;
} {
  const trainer = normalizeTrainer(input.trainer);
  const rankCfg = RANK_CONFIGS[trainer.rank];
  const medicineSkill = trainer.skills?.medicine ?? 0;
  const bonusDice = Math.floor(input.bonusDice ?? 0);
  const difficulty = Math.max(1, Math.floor(input.difficulty ?? 1));
  const dicePool = Math.max(
    1,
    trainer.insight + medicineSkill + rankCfg.skillRollBonusDice + bonusDice,
  );
  const roll = rollDicePool(dicePool, input.rng ?? Math.random);
  const succeeded = roll.successes >= difficulty;

  return {
    dicePool,
    roll,
    successes: roll.successes,
    difficulty,
    succeeded,
    summaryIt: `Medicina (${dicePool} d6 vs diff. ${difficulty} → ${roll.successes} succ.): ${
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
}): {
  ok: boolean;
  updatedPokemon: PokemonInstance;
  updatedInventory?: Record<string, number>;
  summaryIt: string;
} {
  const allowOverride = Boolean(input.allowMasterOverride);
  const successes = Math.max(0, Math.floor(input.successes));
  let updatedInventory = input.trainerInventory
    ? { ...input.trainerInventory }
    : undefined;

  if (input.consumedItemId && updatedInventory) {
    const qty = updatedInventory[input.consumedItemId] ?? 0;
    if (qty <= 0 && !allowOverride) {
      return {
        ok: false,
        updatedPokemon: input.targetPokemon,
        updatedInventory,
        summaryIt: `Oggetto ${input.consumedItemId} mancante nell'inventario.`,
      };
    }
    if (qty > 0) {
      updatedInventory[input.consumedItemId] = qty - 1;
      if (updatedInventory[input.consumedItemId] === 0) {
        delete updatedInventory[input.consumedItemId];
      }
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

  const effectiveSuccesses = Math.max(1, successes);
  if (input.mode === 'lethal') {
    const prev = input.targetPokemon.lethalDamage ?? 0;
    const healed = Math.min(prev, effectiveSuccesses);
    return {
      ok: true,
      updatedPokemon: {
        ...input.targetPokemon,
        lethalDamage: prev - healed,
      },
      ...(updatedInventory ? { updatedInventory } : {}),
      summaryIt: `${input.targetPokemon.nickname}: curati ${healed} Danni Letali tramite Medicina.`,
    };
  }

  if (input.mode === 'status') {
    const nextStatuses = input.targetPokemon.statuses.slice(1);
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

  const hpGain = Math.min(
    Math.max(0, input.targetMaxHp - input.targetPokemon.currentHp),
    effectiveSuccesses * 2,
  );
  return {
    ok: true,
    updatedPokemon: {
      ...input.targetPokemon,
      currentHp: Math.min(input.targetMaxHp, input.targetPokemon.currentHp + hpGain),
    },
    ...(updatedInventory ? { updatedInventory } : {}),
    summaryIt: `${input.targetPokemon.nickname}: recuperati +${hpGain} PS tramite Medicina.`,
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
  const missingIt: string[] = [];
  if (pokedollars < recipe.pokedollarCost) {
    missingIt.push(`₽${recipe.pokedollarCost - pokedollars}`);
  }
  for (const ing of recipe.ingredients) {
    const have = inventory?.[ing.itemId] ?? 0;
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
    input.craftingSuccesses < recipe.difficulty &&
    !allowOverride
  ) {
    return {
      ok: false,
      trainer,
      recipe,
      summaryIt: `Prova di ${recipe.skillLabelIt} fallita (${input.craftingSuccesses}/${recipe.difficulty} successi).`,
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

