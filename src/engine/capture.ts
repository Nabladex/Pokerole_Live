import { hasAbility } from './abilities';
import {
  probabilityAtLeastSuccesses,
  rollDicePool,
  type DiceRollResult,
} from './dice';
import { adjustInventory } from './items';
import { clampFinite, clampFiniteInt, finiteOr } from './numericGuards';
import { calculateDerivedStats, getRankConfig } from './ranks';
import {
  normalizeTrainer,
  rollTrainerSkillCheck,
  type SkillCheckResult,
} from './trainer';
import type {
  DefenseRuleMode,
  PokeBallId,
  PokemonInstance,
  PokemonSpecies,
  RankId,
  StatusAilmentId,
  Trainer,
} from '../types';

/**
 * Corebook 3.0 ITA p. 88-89, 103:
 * Only the eight Status Ailments (Problemi di Stato) grant +1 capture success each.
 * Volatile Status Conditions (confusion, infatuation, disabled) grant 0.
 */
export const PROBLEMA_DI_STATO_IDS: ReadonlySet<StatusAilmentId> = new Set([
  'burn1',
  'burn2',
  'burn3',
  'paralysis',
  'poison',
  'badlyPoisoned',
  'sleep',
  'frozen',
]);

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
    descriptionIt: 'Sigillo standard da 4 dadi (Poké Ball commemorativa).',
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

export function isPokeBallId(ballId: unknown): ballId is PokeBallId {
  return (
    typeof ballId === 'string' &&
    Object.prototype.hasOwnProperty.call(POKEBALL_CONFIGS, ballId)
  );
}

export function getPokeBallConfig(
  ballId: unknown,
  fallback: PokeBallId = 'poke-ball',
): PokeBallConfig {
  return isPokeBallId(ballId)
    ? POKEBALL_CONFIGS[ballId]
    : POKEBALL_CONFIGS[fallback];
}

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
  capturedWildInstanceId?: string;
  capturedWildRefId?: string;
  catcherPlayerId?: string;
  summaryText: string;
}

export function calculateCaptureParameters(
  wildPokemon: PokemonInstance,
  species: PokemonSpecies,
  ballId: PokeBallId,
  options: CaptureOptions = {},
): CaptureParameters {
  const ball = getPokeBallConfig(ballId);
  const resolvedBallId = ball.id;
  const rankCfg = getRankConfig(wildPokemon.rank);
  const tag = wildPokemon.specialWildTag ?? 'none';
  const uncatchable = tag === 'uncatchable';
  const tagDifficultyBonus = tag === 'boss' || tag === 'shadow' ? 2 : 0;
  const requiredSuccesses = rankCfg.catchRequired + tagDifficultyBonus;
  const defenseMode = options.defenseMode ?? 'videogame';
  const derived = calculateDerivedStats(wildPokemon, species, defenseMode);

  let sealDice = ball.baseDice;
  if (resolvedBallId === 'dusk-ball') {
    const caveBonus = options.inCave ? 4 : 0;
    const nightBonus = options.isNight ? 5 : 0;
    sealDice = Math.min(9, 4 + caveBonus + nightBonus);
  } else if (resolvedBallId === 'fast-ball') {
    sealDice = clampFinite(wildPokemon.attributes?.dexterity, 1, 9, 1);
  } else if (resolvedBallId === 'heavy-ball') {
    const weightBonus = clampFiniteInt(
      finiteOr(species.weightKg, 0) / 25,
      0,
      5,
      0,
    );
    sealDice = 4 + weightBonus;
  } else if (resolvedBallId === 'quick-ball') {
    const round = Math.max(1, finiteOr(options.round, 1));
    sealDice = Math.max(1, 9 - 2 * (round - 1));
  } else if (resolvedBallId === 'net-ball') {
    const isMatch =
      species.types.includes('Water') || species.types.includes('Bug');
    sealDice = isMatch ? 8 : 4;
  } else if (resolvedBallId === 'dive-ball') {
    sealDice = options.inWater ? 8 : 4;
  } else if (resolvedBallId === 'timer-ball') {
    const round = Math.max(1, finiteOr(options.round, 1));
    sealDice = Math.min(9, 4 + Math.floor((round - 1) / 2));
  } else if (resolvedBallId === 'repeat-ball') {
    sealDice = options.alreadyOwnedSpecies ? 8 : 4;
  } else if (resolvedBallId === 'nest-ball') {
    sealDice =
      wildPokemon.rank === 'starter' || wildPokemon.rank === 'rookie' ? 8 : 4;
  } else if (resolvedBallId === 'dynamax-ball') {
    sealDice = options.isTargetDynamax ? 8 : 4;
  }

  const faintedPenalty = wildPokemon.currentHp <= 0;
  let hpBonus = 0;
  let statusBonus = 0;

  if (!faintedPenalty) {
    if (wildPokemon.currentHp === 1 && wildPokemon.currentHp < derived.maxHp) {
      hpBonus = 2;
    } else if (wildPokemon.currentHp <= Math.floor(derived.maxHp / 2)) {
      hpBonus = 1;
    }
    // Corebook 3.0 ITA p. 88-89, 103: Status Ailments (Problemi di Stato) grant +1 each;
    // volatile conditions (confusion, infatuation, disabled) grant 0.
    statusBonus = wildPokemon.statuses.filter((s) =>
      PROBLEMA_DI_STATO_IDS.has(s.id),
    ).length;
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

function sanitizeCapturedPokemon(wildPokemon: PokemonInstance): PokemonInstance {
  const snap = wildPokemon.transformedState;
  const cleaned: PokemonInstance = {
    ...wildPokemon,
    ...(snap
      ? {
          speciesId: snap.originalSpeciesId,
          abilityId: snap.originalAbilityId,
          knownMoveIds: [...snap.originalMoves],
          attributes: { ...snap.originalAttributes },
        }
      : {}),
    specialWildTag: 'none',
  };
  delete cleaned.flinched;
  delete cleaned.trappedRounds;
  delete cleaned.choiceLockedMoveId;
  delete cleaned.chargingMove;
  delete cleaned.outOfRange;
  delete cleaned.itemKnockedOff;
  delete cleaned.itemConsumedInBattle;
  delete cleaned.isSeeded;
  delete cleaned.isCursed;
  delete cleaned.isInfatuated;
  delete cleaned.tauntedRounds;
  delete cleaned.encoreRounds;
  delete cleaned.substituteHp;
  delete cleaned.perishSongRounds;
  delete cleaned.transformedState;
  delete cleaned.volatileAbilityId;
  delete cleaned.disguiseBroken;
  delete cleaned.iceFaceBroken;
  delete cleaned.iceFaceHp;
  delete cleaned.bladeFormeActive;
  delete cleaned.emergencyExitTriggered;
  delete cleaned.sturdyUsedThisScene;
  delete cleaned.hitByCatastrofeThisBattle;
  delete cleaned.lastDamageTakenThisRound;
  delete cleaned.batonPassBoostLockRecipientId;
  delete cleaned.battleHpHealedThisRound;
  delete cleaned.dynamaxExtraHp;
  return cleaned;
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
    const baseCaught = sanitizeCapturedPokemon(wildPokemon);
    const caughtPokemon: PokemonInstance = {
      ...baseCaught,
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
      capturedWildInstanceId: wildPokemon.instanceId,
      capturedWildRefId: `wild:${wildPokemon.instanceId}`,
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
      : 2 + (ballId === 'luxury-ball' ? 1 : 0);
    const baseLoyalty = parameters.faintedPenalty ? 0 : 1;
    const baseCaught = sanitizeCapturedPokemon(wildPokemon);
    const derived = calculateDerivedStats(
      baseCaught,
      species,
      options.defenseMode ?? 'videogame',
    );

    caughtPokemon = {
      ...baseCaught,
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
    ...(outcome === 'caught'
      ? {
          capturedWildInstanceId: wildPokemon.instanceId,
          capturedWildRefId: `wild:${wildPokemon.instanceId}`,
        }
      : {}),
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
  const baseRecruited = sanitizeCapturedPokemon(wildPokemon);
  return {
    ok: true,
    recruited: {
      ...baseRecruited,
      instanceId: `friend-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      isWild: false,
      specialWildTag: 'none',
      happiness: Math.max(3, wildPokemon.happiness),
      loyalty: Math.max(2, wildPokemon.loyalty),
    },
  };
}

export interface BallFetchPostBattleBall {
  ballId: PokeBallId;
  ballNameIt: string;
  effectiveRank: RankId;
  noteIt: string;
}

/**
 * Corebook 3.0 ITA — Raccattapalle (Ball Fetch):
 * a fine lotta il Pokémon può trovare 1 Poké Ball del proprio Rango (fino al Rango Asso).
 */
export function getBallFetchPostBattleBall(rank: RankId): BallFetchPostBattleBall {
  const effectiveRank: RankId =
    rank === 'master' || rank === 'champion' ? 'ace' : rank;
  let ballId: PokeBallId = 'poke-ball';
  if (effectiveRank === 'standard' || effectiveRank === 'advanced') {
    ballId = 'great-ball';
  } else if (effectiveRank === 'expert' || effectiveRank === 'ace') {
    ballId = 'ultra-ball';
  }
  const ballNameIt = getPokeBallConfig(ballId).nameIt;
  const rankNameIt = getRankConfig(effectiveRank).nameIt;
  return {
    ballId,
    ballNameIt,
    effectiveRank,
    noteIt: `A fine lotta Raccattapalle permette di recuperare 1 ${ballNameIt} (Rango ${rankNameIt}, max Asso).`,
  };
}

export interface ResolveBallFetchInput {
  captureSucceeded: boolean;
  thrownBallId: string;
  activeAllies: Array<{ refId: string; pokemon: PokemonInstance }>;
  alreadyTriggeredRefIds?: string[];
  /** Corebook 3.0: Raccattapalle scatta solo se la Poké Ball fallita viene distrutta (default true per retrocompatibilità). */
  ballDestroyed?: boolean;
}

export interface ResolveBallFetchResult {
  triggered: boolean;
  allyRefId?: string;
  allyName?: string;
  recoveredBallId?: string;
  nextTriggeredRefIds?: string[];
  postBattleBallId?: PokeBallId;
  postBattleBallNameIt?: string;
  postBattleBallRank?: RankId;
  postBattleNoteIt?: string;
  noteIt?: string;
}

/**
 * Corebook 3.0 ITA — Raccattapalle (Ball Fetch):
 * recupera una Poké Ball distrutta da un fallimento critico (senza limite 1/lotta né
 * restrizione sullo strumento tenuto) e a fine lotta permette di trovare 1 Poké Ball
 * del Rango del Pokémon (fino ad Asso).
 */
export function resolveBallFetchRecovery(
  input: ResolveBallFetchInput,
): ResolveBallFetchResult {
  if (input.captureSucceeded || input.ballDestroyed === false) {
    return { triggered: false };
  }

  const triggeredSet = new Set(input.alreadyTriggeredRefIds ?? []);
  const eligible = input.activeAllies.find(
    (ally) =>
      ally.pokemon.currentHp > 0 &&
      hasAbility(ally.pokemon, 'ball-fetch', 'raccattapalle'),
  );

  if (!eligible) {
    return { triggered: false };
  }

  triggeredSet.add(eligible.refId);
  const nextTriggeredRefIds = Array.from(triggeredSet);
  const postBattle = getBallFetchPostBattleBall(eligible.pokemon.rank);
  return {
    triggered: true,
    allyRefId: eligible.refId,
    allyName: eligible.pokemon.nickname,
    recoveredBallId: input.thrownBallId,
    nextTriggeredRefIds,
    postBattleBallId: postBattle.ballId,
    postBattleBallNameIt: postBattle.ballNameIt,
    postBattleBallRank: postBattle.effectiveRank,
    postBattleNoteIt: postBattle.noteIt,
    noteIt: `Raccattapalle (${eligible.pokemon.nickname}): recupera la ${input.thrownBallId} distrutta! ${postBattle.noteIt}`,
  };
}

export interface ResolveBallFetchEndOfBattleInput {
  team: ReadonlyArray<{ refId?: string; pokemon: PokemonInstance }>;
  /** Include fainted Pokémon (defaults to false unless Master override is enabled). */
  includeFainted?: boolean;
  allowMasterOverride?: boolean;
}

export interface BallFetchEndOfBattleFind {
  refId: string;
  pokemonId: string;
  pokemonName: string;
  ballId: PokeBallId;
  ballNameIt: string;
  effectiveRank: RankId;
  noteIt: string;
}

export interface ResolveBallFetchEndOfBattleResult {
  triggered: boolean;
  finds: BallFetchEndOfBattleFind[];
  notesIt: string[];
}

/**
 * Corebook 3.0 ITA p. 582 — Raccattapalle (Ball Fetch) a Fine Lotta:
 * al termine di ogni lotta (indipendentemente da catture o sfere distrutte),
 * ogni Pokémon idoneo con Raccattapalle porta 1 Poké Ball del proprio Rango (fino ad Asso).
 */
export function resolveBallFetchEndOfBattle(
  input: ResolveBallFetchEndOfBattleInput,
): ResolveBallFetchEndOfBattleResult {
  const allowFainted = Boolean(
    input.includeFainted || input.allowMasterOverride,
  );
  const finds: BallFetchEndOfBattleFind[] = [];
  const notesIt: string[] = [];

  for (const entry of input.team) {
    const { pokemon } = entry;
    if (!hasAbility(pokemon, 'ball-fetch', 'raccattapalle')) continue;
    if (pokemon.currentHp <= 0 && !allowFainted) continue;

    const postBattle = getBallFetchPostBattleBall(pokemon.rank);
    const noteIt = `Raccattapalle (${pokemon.nickname}): ${postBattle.noteIt}`;
    finds.push({
      refId: entry.refId ?? pokemon.instanceId,
      pokemonId: pokemon.instanceId,
      pokemonName: pokemon.nickname,
      ballId: postBattle.ballId,
      ballNameIt: postBattle.ballNameIt,
      effectiveRank: postBattle.effectiveRank,
      noteIt,
    });
    notesIt.push(noteIt);
  }

  return {
    triggered: finds.length > 0,
    finds,
    notesIt,
  };
}

export interface TrainerCaptureThrowRoll {
  pool: number;
  dice: number[];
  successes: number;
  throwerName: string;
}

export interface TrainerCaptureThrowResult {
  attribute: 'dexterity' | 'strength';
  skillCheck: SkillCheckResult;
  throwRoll: TrainerCaptureThrowRoll;
  summaryText: string;
}

/**
 * Corebook 3.0 ITA p. 31, 66, 88, 90, 104:
 * Trainer Poké Ball throw uses max(effective Dexterity, Strength) + Lancio ('throw')
 * via rollTrainerSkillCheck (applying Master/Champion +2 dice, Paralysis -2 Dexterity,
 * Pain Penalty, and Confusion penalties).
 */
export function rollTrainerCaptureThrow(
  trainer: Trainer,
  rng: () => number = Math.random,
): TrainerCaptureThrowResult {
  const norm = normalizeTrainer(trainer);
  const isParalyzed = (norm.statuses ?? []).some((s) => s.id === 'paralysis');
  const effectiveDexterity = isParalyzed
    ? Math.max(0, norm.dexterity - 2)
    : norm.dexterity;
  const attribute: 'dexterity' | 'strength' =
    effectiveDexterity >= norm.strength ? 'dexterity' : 'strength';

  const skillCheck = rollTrainerSkillCheck(
    {
      trainer: norm,
      attribute,
      skill: 'throw',
      contextLabel: 'Lancio Poké Ball',
    },
    rng,
  );

  const throwRoll: TrainerCaptureThrowRoll = {
    pool: skillCheck.dicePool,
    dice: skillCheck.diceRoll.dice,
    successes: skillCheck.netSuccesses,
    throwerName: norm.name,
  };

  const penaltyParts: string[] = [];
  if (skillCheck.painPenalty > 0) {
    penaltyParts.push(`−${skillCheck.painPenalty} Dolore`);
  }
  if (skillCheck.confusionPenalty > 0) {
    penaltyParts.push(`−${skillCheck.confusionPenalty} Confusione`);
  }
  const penaltyNote =
    penaltyParts.length > 0 ? ` (${penaltyParts.join(', ')})` : '';
  const summaryText = `${norm.name} lancia la Poké Ball (${skillCheck.formulaText}${penaltyNote}): ${skillCheck.netSuccesses} successi.`;

  return {
    attribute,
    skillCheck,
    throwRoll,
    summaryText,
  };
}

export interface ResolveCaptureWorkflowInput {
  trainer: Trainer;
  wildPokemon: PokemonInstance;
  species: PokemonSpecies;
  ballId: PokeBallId;
  options?: CaptureOptions;
  shouldConsumeBall: boolean;
  activeAllies?: Array<{ refId: string; pokemon: PokemonInstance }>;
  alreadyTriggeredBallFetchRefIds?: string[];
}

export interface ResolveCaptureWorkflowResult {
  captureResult: CaptureAttemptResult;
  ballConsumptionDelta: number;
  netBallDelta: number;
  ballFetch: ResolveBallFetchResult;
  ballFetchNote: string | null;
  updatedTrainer: Trainer;
  inventoryChanged: boolean;
}

/**
 * Pure capture orchestrator combining attemptCapture, Corebook v3.0 ball consumption
 * economics (getBallConsumptionDelta), and Raccattapalle recovery (resolveBallFetchRecovery).
 */
export function resolveCaptureWorkflow(
  input: ResolveCaptureWorkflowInput,
  rng: () => number = Math.random,
): ResolveCaptureWorkflowResult {
  const normTrainer = normalizeTrainer(input.trainer);
  const captureResult = attemptCapture(
    input.wildPokemon,
    input.species,
    input.ballId,
    input.options ?? {},
    rng,
  );

  const ballConsumptionDelta = input.shouldConsumeBall
    ? getBallConsumptionDelta(captureResult.outcome)
    : 0;

  let updatedTrainer = normTrainer;
  let netBallDelta = 0;

  if (ballConsumptionDelta !== 0) {
    updatedTrainer = adjustInventory(
      updatedTrainer,
      input.ballId,
      ballConsumptionDelta,
    );
    netBallDelta += ballConsumptionDelta;
  }

  let ballFetch: ResolveBallFetchResult = { triggered: false };
  let ballFetchNote: string | null = null;

  if (captureResult.caughtPokemon === null && input.shouldConsumeBall) {
    ballFetch = resolveBallFetchRecovery({
      captureSucceeded: false,
      ballDestroyed: captureResult.ballDestroyed,
      thrownBallId: input.ballId,
      activeAllies: input.activeAllies ?? [],
      alreadyTriggeredRefIds: input.alreadyTriggeredBallFetchRefIds,
    });
    if (ballFetch.triggered && captureResult.ballDestroyed) {
      updatedTrainer = adjustInventory(updatedTrainer, input.ballId, 1);
      netBallDelta += 1;
      ballFetchNote =
        ballFetch.noteIt ??
        `🐾 Raccattapalle: recuperata 1× ${getPokeBallConfig(input.ballId).nameIt}!`;
    }
  }

  return {
    captureResult,
    ballConsumptionDelta,
    netBallDelta,
    ballFetch,
    ballFetchNote,
    updatedTrainer,
    inventoryChanged: netBallDelta !== 0,
  };
}

