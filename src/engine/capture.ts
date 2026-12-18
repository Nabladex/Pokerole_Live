import { hasAbility } from './abilities';
import {
  probabilityAtLeastSuccesses,
  rollDicePool,
  type DiceRollResult,
} from './dice';
import { isHeldItemActive } from './heldItems';
import { RANK_CONFIGS, calculateDerivedStats } from './ranks';
import type {
  DefenseRuleMode,
  PokeBallId,
  PokemonInstance,
  PokemonSpecies,
} from '../types';

export interface PokeBallConfig {
  id: PokeBallId;
  nameIt: string;
  baseDice: number;
  isAutomatic?: boolean;
  descriptionIt: string;
}

export const POKEBALL_CONFIGS: Record<PokeBallId, PokeBallConfig> = {
  'poke-ball': {
    id: 'poke-ball',
    nameIt: 'Poké Ball',
    baseDice: 4,
    descriptionIt: 'Sigillo standard da 4 dadi.',
  },
  'great-ball': {
    id: 'great-ball',
    nameIt: 'Mega Ball',
    baseDice: 6,
    descriptionIt: 'Sigillo rinforzato da 6 dadi.',
  },
  'ultra-ball': {
    id: 'ultra-ball',
    nameIt: 'Ultra Ball',
    baseDice: 8,
    descriptionIt: 'Sigillo avanzato da 8 dadi.',
  },
  'dusk-ball': {
    id: 'dusk-ball',
    nameIt: 'Scuro Ball',
    baseDice: 4,
    descriptionIt: '4 dadi base (+4 in caverna, +5 di notte, max 9 dadi).',
  },
  'fast-ball': {
    id: 'fast-ball',
    nameIt: 'Rapid Ball',
    baseDice: 4,
    descriptionIt: 'Sigillo pari alla Destrezza del bersaglio (max 9 dadi).',
  },
  'heavy-ball': {
    id: 'heavy-ball',
    nameIt: 'Peso Ball',
    baseDice: 4,
    descriptionIt: '4 dadi base +1 dado ogni 25 kg di peso (max +5, tot 9).',
  },
  'quick-ball': {
    id: 'quick-ball',
    nameIt: 'Velox Ball',
    baseDice: 9,
    descriptionIt: '9 dadi al 1° Round, −2 dadi per ogni Round successivo.',
  },
  'luxury-ball': {
    id: 'luxury-ball',
    nameIt: 'Chic Ball',
    baseDice: 4,
    descriptionIt: '4 dadi. Aumenta di +1 la Felicità iniziale alla cattura.',
  },
  'net-ball': {
    id: 'net-ball',
    nameIt: 'Rete Ball',
    baseDice: 4,
    descriptionIt: '4 dadi (+4 su bersagli di Tipo Acqua o Coleottero, tot 8).',
  },
  'dive-ball': {
    id: 'dive-ball',
    nameIt: 'Sub Ball',
    baseDice: 4,
    descriptionIt: '4 dadi (+4 in ambiente acquatico / sott’acqua, tot 8).',
  },
  'timer-ball': {
    id: 'timer-ball',
    nameIt: 'Timer Ball',
    baseDice: 4,
    descriptionIt: '4 dadi +1 dado ogni 2 Round trascorsi (max 9 dadi).',
  },
  'heal-ball': {
    id: 'heal-ball',
    nameIt: 'Cura Ball',
    baseDice: 4,
    descriptionIt: '4 dadi. Cura completamente PS e Stati del Pokémon alla cattura.',
  },
  'repeat-ball': {
    id: 'repeat-ball',
    nameIt: 'Bis Ball',
    baseDice: 4,
    descriptionIt: '4 dadi (+4 se hai già catturato questa specie, tot 8).',
  },
  'premier-ball': {
    id: 'premier-ball',
    nameIt: 'Pregio Ball',
    baseDice: 4,
    descriptionIt: '4 dadi commemorativi (+1 Felicità iniziale alla cattura).',
  },
  'nest-ball': {
    id: 'nest-ball',
    nameIt: 'Minor Ball',
    baseDice: 4,
    descriptionIt: '8 dadi contro Pokémon di Rango Starter o Principiante, altrimenti 4.',
  },
  'safari-ball': {
    id: 'safari-ball',
    nameIt: 'Safari Ball',
    baseDice: 6,
    descriptionIt: 'Sigillo speciale da 6 dadi per Zona Safari / habitat naturali.',
  },
  'dynamax-ball': {
    id: 'dynamax-ball',
    nameIt: 'Dynamax Ball',
    baseDice: 4,
    descriptionIt: '8 dadi contro Pokémon Dynamax/Gigamax, altrimenti 4.',
  },
  'master-ball': {
    id: 'master-ball',
    nameIt: 'Master Ball',
    baseDice: 0,
    isAutomatic: true,
    descriptionIt: 'Cattura qualsiasi Pokémon senza tirare dadi.',
  },
};

export interface CaptureOptions {
  inCave?: boolean;
  isNight?: boolean;
  inWater?: boolean;
  round?: number;
  defenseMode?: DefenseRuleMode;
  alreadyOwnedSpecies?: boolean;
  isTargetDynamax?: boolean;
}

export interface CaptureParameters {
  ball: PokeBallConfig;
  requiredSuccesses: number;
  sealDice: number;
  hpBonus: number;
  statusBonus: number;
  bonusSuccesses: number;
  faintedPenalty: boolean;
  uncatchable?: boolean;
  neededRollSuccesses: number;
  probability: number;
  formulaText: string;
}

export type CaptureOutcome = 'caught' | 'escaped' | 'critical_failure';

export interface CaptureAttemptResult {
  parameters: CaptureParameters;
  roll: DiceRollResult;
  totalSuccesses: number;
  outcome: CaptureOutcome;
  ballDestroyed: boolean;
  caughtPokemon: PokemonInstance | null;
  summaryText: string;
}

export function calculateCaptureParameters(
  wildPokemon: PokemonInstance,
  species: PokemonSpecies,
  ballId: PokeBallId,
  options: CaptureOptions = {},
): CaptureParameters {
  const ball = POKEBALL_CONFIGS[ballId];
  const rankCfg = RANK_CONFIGS[wildPokemon.rank];
  const tag = wildPokemon.specialWildTag ?? 'none';
  const uncatchable = tag === 'uncatchable';
  const tagDifficultyBonus = tag === 'boss' || tag === 'shadow' ? 2 : 0;
  const requiredSuccesses = rankCfg.catchRequired + tagDifficultyBonus;
  const defenseMode = options.defenseMode ?? 'videogame';
  const derived = calculateDerivedStats(wildPokemon, species, defenseMode);

  let sealDice = ball.baseDice;
  if (ballId === 'dusk-ball') {
    const caveBonus = options.inCave ? 4 : 0;
    const nightBonus = options.isNight ? 5 : 0;
    sealDice = Math.min(9, 4 + caveBonus + nightBonus);
  } else if (ballId === 'fast-ball') {
    sealDice = Math.min(9, Math.max(1, wildPokemon.attributes.dexterity));
  } else if (ballId === 'heavy-ball') {
    const weightBonus = Math.min(5, Math.floor(species.weightKg / 25));
    sealDice = 4 + weightBonus;
  } else if (ballId === 'quick-ball') {
    const round = Math.max(1, options.round ?? 1);
    sealDice = Math.max(1, 9 - 2 * (round - 1));
  } else if (ballId === 'net-ball') {
    const isMatch =
      species.types.includes('Water') || species.types.includes('Bug');
    sealDice = isMatch ? 8 : 4;
  } else if (ballId === 'dive-ball') {
    sealDice = options.inWater ? 8 : 4;
  } else if (ballId === 'timer-ball') {
    const round = Math.max(1, options.round ?? 1);
    sealDice = Math.min(9, 4 + Math.floor((round - 1) / 2));
  } else if (ballId === 'repeat-ball') {
    sealDice = options.alreadyOwnedSpecies ? 8 : 4;
  } else if (ballId === 'nest-ball') {
    sealDice =
      wildPokemon.rank === 'starter' || wildPokemon.rank === 'rookie' ? 8 : 4;
  } else if (ballId === 'dynamax-ball') {
    sealDice = options.isTargetDynamax ? 8 : 4;
  }

  const faintedPenalty = wildPokemon.currentHp <= 0;
  let hpBonus = 0;
  let statusBonus = 0;

  if (!faintedPenalty) {
    if (wildPokemon.currentHp === 1) {
      hpBonus = 2;
    } else if (wildPokemon.currentHp <= Math.floor(derived.maxHp / 2)) {
      hpBonus = 1;
    }
    // Status Ailments grant +1 each (excluding volatile Confusion).
    statusBonus = wildPokemon.statuses.filter((s) => s.id !== 'confusion').length;
  }

  const bonusSuccesses = faintedPenalty ? 0 : hpBonus + statusBonus;
  const neededRollSuccesses = Math.max(0, requiredSuccesses - bonusSuccesses);
  const probability = uncatchable
    ? 0
    : ball.isAutomatic
      ? 1
      : probabilityAtLeastSuccesses(sealDice, neededRollSuccesses);

  const bonusParts: string[] = [];
  if (hpBonus > 0) bonusParts.push(`+${hpBonus} PS`);
  if (statusBonus > 0) bonusParts.push(`+${statusBonus} Stato`);

  const tagNote =
    tag === 'uncatchable'
      ? ' [NON CATTURABILE]'
      : tag === 'boss'
        ? ' [Boss +2 diff.]'
        : tag === 'shadow'
          ? ' [Ombra +2 diff.]'
          : '';

  const formulaText = uncatchable
    ? `⚠️ ${wildPokemon.nickname} non è catturabile (Flag Master).`
    : ball.isAutomatic
      ? `Master Ball → Cattura Garantita (Richiesti: ${requiredSuccesses}${tagNote})`
      : `${ball.nameIt} (${sealDice} d6)${
          bonusParts.length > 0 ? ` ${bonusParts.join(' ')}` : ''
        } vs ${requiredSuccesses} successi richiesti (${rankCfg.nameIt}${tagNote})`;

  return {
    ball,
    requiredSuccesses,
    sealDice,
    hpBonus,
    statusBonus,
    bonusSuccesses,
    faintedPenalty,
    uncatchable,
    neededRollSuccesses,
    probability,
    formulaText,
  };
}

export function attemptCapture(
  wildPokemon: PokemonInstance,
  species: PokemonSpecies,
  ballId: PokeBallId,
  options: CaptureOptions = {},
  rng: () => number = Math.random,
): CaptureAttemptResult {
  const parameters = calculateCaptureParameters(
    wildPokemon,
    species,
    ballId,
    options,
  );

  if (parameters.uncatchable) {
    return {
      parameters,
      roll: { dice: [], successes: 0, diceCount: 0 },
      totalSuccesses: 0,
      outcome: 'escaped',
      ballDestroyed: false,
      caughtPokemon: null,
      summaryText: `⚠️ ${wildPokemon.nickname} non può essere catturato (flag Non Catturabile del Master).`,
    };
  }

  if (parameters.ball.isAutomatic) {
    const happiness = parameters.faintedPenalty ? 0 : 2;
    const loyalty = parameters.faintedPenalty ? 0 : 1;
    const caughtPokemon: PokemonInstance = {
      ...wildPokemon,
      instanceId: `caught-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      isWild: false,
      happiness,
      loyalty,
    };
    return {
      parameters,
      roll: { dice: [], successes: 0, diceCount: 0 },
      totalSuccesses: parameters.requiredSuccesses,
      outcome: 'caught',
      ballDestroyed: false,
      caughtPokemon,
      summaryText: `${wildPokemon.nickname} catturato con Master Ball!`,
    };
  }

  const roll = rollDicePool(parameters.sealDice, rng);
  const totalSuccesses = roll.successes + parameters.bonusSuccesses;

  let outcome: CaptureOutcome = 'escaped';
  let ballDestroyed = false;

  if (totalSuccesses >= parameters.requiredSuccesses) {
    outcome = 'caught';
  } else if (totalSuccesses <= parameters.requiredSuccesses - 3) {
    outcome = 'critical_failure';
    ballDestroyed = true;
  }

  let caughtPokemon: PokemonInstance | null = null;
  if (outcome === 'caught') {
    const baseHappiness = parameters.faintedPenalty
      ? 0
      : 2 + (ballId === 'luxury-ball' || ballId === 'premier-ball' ? 1 : 0);
    const baseLoyalty = parameters.faintedPenalty ? 0 : 1;
    const derived = calculateDerivedStats(
      wildPokemon,
      species,
      options.defenseMode ?? 'videogame',
    );

    caughtPokemon = {
      ...wildPokemon,
      instanceId: `caught-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      isWild: false,
      happiness: baseHappiness,
      loyalty: baseLoyalty,
      ...(ballId === 'heal-ball'
        ? { currentHp: derived.maxHp, statuses: [] }
        : {}),
    };
  }

  const outcomeMessage =
    outcome === 'caught'
      ? `Catturato! (${totalSuccesses}/${parameters.requiredSuccesses} successi)`
      : outcome === 'critical_failure'
        ? `Fallimento Critico! ${wildPokemon.nickname} si libera e la ${parameters.ball.nameIt} è inutilizzabile (${totalSuccesses}/${parameters.requiredSuccesses}).`
        : `Quasi! ${wildPokemon.nickname} si libera, ma puoi recuperare la ${parameters.ball.nameIt} (${totalSuccesses}/${parameters.requiredSuccesses}).`;

  return {
    parameters,
    roll,
    totalSuccesses,
    outcome,
    ballDestroyed,
    caughtPokemon,
    summaryText: outcomeMessage,
  };
}

/**
 * Corebook 3.0 ITA p. 104:
 * - Caught or Critical Failure -> Ball is consumed (-1 in bag).
 * - Escaped (normal failure) -> Ball is recoverable (0 net loss).
 */
export function getBallConsumptionDelta(outcome: CaptureOutcome): number {
  return outcome === 'escaped' ? 0 : -1;
}

/**
 * Corebook 3.0 ITA: Reclutamento per Amicizia (senza Poké Ball).
 */
export function recruitWildByFriendship(
  wildPokemon: PokemonInstance,
): { ok: boolean; errorIt?: string; recruited: PokemonInstance | null } {
  if (wildPokemon.specialWildTag === 'uncatchable') {
    return {
      ok: false,
      errorIt: `${wildPokemon.nickname} ha il flag Non Catturabile e non può essere reclutato.`,
      recruited: null,
    };
  }
  return {
    ok: true,
    recruited: {
      ...wildPokemon,
      instanceId: `friend-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      isWild: false,
      specialWildTag: 'none',
      happiness: Math.max(3, wildPokemon.happiness),
      loyalty: Math.max(2, wildPokemon.loyalty),
    },
  };
}

export interface ResolveBallFetchInput {
  captureSucceeded: boolean;
  thrownBallId: string;
  activeAllies: Array<{ refId: string; pokemon: PokemonInstance }>;
  alreadyTriggeredRefIds?: string[];
}

export interface ResolveBallFetchResult {
  triggered: boolean;
  allyRefId?: string;
  allyName?: string;
  recoveredBallId?: string;
  nextTriggeredRefIds?: string[];
  noteIt?: string;
}

/**
 * Raccattapalle (Ball Fetch): recovers the first failed Poké Ball once per battle
 * if an active, conscious ally with Ball Fetch is not holding an active item.
 */
export function resolveBallFetchRecovery(
  input: ResolveBallFetchInput,
): ResolveBallFetchResult {
  if (input.captureSucceeded) {
    return { triggered: false };
  }

  const triggeredSet = new Set(input.alreadyTriggeredRefIds ?? []);
  const eligible = input.activeAllies.find(
    (ally) =>
      ally.pokemon.currentHp > 0 &&
      hasAbility(ally.pokemon, 'ball-fetch', 'raccattapalle') &&
      !isHeldItemActive(ally.pokemon) &&
      !triggeredSet.has(ally.refId),
  );

  if (!eligible) {
    return { triggered: false };
  }

  const nextTriggeredRefIds = [...triggeredSet, eligible.refId];
  return {
    triggered: true,
    allyRefId: eligible.refId,
    allyName: eligible.pokemon.nickname,
    recoveredBallId: input.thrownBallId,
    nextTriggeredRefIds,
    noteIt: `Raccattapalle (${eligible.pokemon.nickname}): recupera la ${input.thrownBallId} fallita!`,
  };
}

