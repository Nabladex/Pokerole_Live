import type { MoveData, PokemonSpecies } from '../types/data';
import type { PokemonInstance } from '../types/entities';
import type {
  ActiveTransformation,
  DefenseRuleMode,
  EnvChallengeId,
  OutOfRangeZone,
  StatModifiers,
  TerrainId,
  TimeOfDayId,
  WeatherId,
} from '../types/rules';
import {
  detectMoveTwoTurn,
  rollAccuracy,
  spendMoveWillPoint,
  type AccuracyInput,
  type AccuracyRollResult,
} from './combat';

// ---------------------------------------------------------------------------
// 1. Will Point Gating — Pokérole Corebook v3.0 ITA [p. 82]
// "Quando un Pokémon ha successo su un Tiro di Precisione per una Mossa
// contrassegnata da una di queste icone, l’utilizzatore deve spendere un
// Punto Volontà per ottenere questi benefici. Se il Tiro di Precisione
// fallisce, l’utilizzatore non deve spendere il Punto Volontà."
// ---------------------------------------------------------------------------

export interface WillPointGateInput {
  pokemon: PokemonInstance;
  move: Pick<MoveData, 'nameIt' | 'costsWillPoint'>;
  accuracySucceeded: boolean;
  alreadySpent?: boolean;
  masterOverride?: boolean;
}

export interface WillPointGateResult {
  ok: boolean;
  spent: boolean;
  updatedPokemon: PokemonInstance;
  softWarningIt?: string;
  noteIt?: string;
}

export function resolveWillPointOnAccuracy(
  input: WillPointGateInput,
): WillPointGateResult {
  const {
    pokemon,
    move,
    accuracySucceeded,
    alreadySpent = false,
    masterOverride = false,
  } = input;

  if (!move.costsWillPoint || alreadySpent) {
    return {
      ok: true,
      spent: false,
      updatedPokemon: pokemon,
    };
  }

  if (!accuracySucceeded) {
    return {
      ok: true,
      spent: false,
      updatedPokemon: pokemon,
      noteIt: `${pokemon.nickname} non spende Punti Volontà per ${move.nameIt} (Tiro di Precisione fallito).`,
    };
  }

  if (pokemon.currentWill <= 0) {
    if (masterOverride) {
      const warn = `⚠️ Override Master: ${pokemon.nickname} attiva ${move.nameIt} con 0 PV (Costo Punto Volontà ignorato).`;
      return {
        ok: true,
        spent: false,
        updatedPokemon: pokemon,
        softWarningIt: warn,
        noteIt: warn,
      };
    }
    const warn = `⚠️ ${pokemon.nickname} non ha PV sufficienti per ${move.nameIt} (0 PV; Override Master disponibile).`;
    return {
      ok: false,
      spent: false,
      updatedPokemon: pokemon,
      softWarningIt: warn,
      noteIt: warn,
    };
  }

  const res = spendMoveWillPoint(pokemon, move);
  return {
    ok: res.ok,
    spent: res.spent,
    updatedPokemon: res.updatedPokemon,
    ...(res.noteIt ? { noteIt: res.noteIt } : {}),
  };
}

// ---------------------------------------------------------------------------
// 2. Turn 1 Charge & Out-of-Range Accuracy — Pokérole Corebook v3.0 ITA [p. 80]
// "Nel turno dell’Utilizzatore: Fai un Tiro di Precisione e segnati quanti
// successi hai ottenuto. Se il tiro ha successo, la Mossa inizia a Caricarsi.
// Caricare una Mossa consuma un Azione. Nel turno SUCCESSIVO dell’Utilizzatore:
// è tempo di Rilasciare la Mossa, tira normalmente per i Danni consumando
// un’altra Azione."
// ---------------------------------------------------------------------------

export interface TwoTurnTurn1Input {
  accuracyInput: AccuracyInput;
  twoTurnKind: 'charge' | 'out_of_range';
  zone?: OutOfRangeZone;
  round: number;
  rng?: () => number;
}

export interface TwoTurnTurn1Result {
  hit: boolean;
  accuracyResult: AccuracyRollResult;
  chargingMove: NonNullable<PokemonInstance['chargingMove']> | null;
  outOfRange: NonNullable<PokemonInstance['outOfRange']> | null;
  logTextIt: string;
}

export function resolveTwoTurnTurn1Accuracy(
  input: TwoTurnTurn1Input,
): TwoTurnTurn1Result {
  const { accuracyInput, twoTurnKind, zone, round, rng = Math.random } = input;
  const { attacker, move } = accuracyInput;
  const acc = rollAccuracy(accuracyInput, rng);

  if (!acc.hit) {
    const verb =
      twoTurnKind === 'out_of_range'
        ? `fallisce l'ingresso Fuori Tiro (${move.nameIt})`
        : `fallisce la carica di ${move.nameIt}`;
    return {
      hit: false,
      accuracyResult: acc,
      chargingMove: null,
      outOfRange: null,
      logTextIt: `❌ ${attacker.nickname} ${verb} al Turno 1: ${acc.summaryText}`,
    };
  }

  const storedSuccesses = acc.netSuccesses;
  const chargingMove =
    twoTurnKind === 'charge'
      ? {
          moveId: move.id,
          moveNameIt: move.nameIt,
          startedRound: round,
          accuracySuccesses: storedSuccesses,
          isCriticalHit: acc.isCriticalHit,
          accuracySummaryText: acc.summaryText,
        }
      : null;
  const outOfRange =
    twoTurnKind === 'out_of_range'
      ? {
          moveId: move.id,
          moveNameIt: move.nameIt,
          zone: zone ?? 'sky',
          startedRound: round,
          accuracySuccesses: storedSuccesses,
          isCriticalHit: acc.isCriticalHit,
          accuracySummaryText: acc.summaryText,
        }
      : null;

  const baseLog =
    twoTurnKind === 'out_of_range'
      ? `🕳️ ${attacker.nickname} va Fuori Tiro (${move.nameIt})!`
      : `⚡ ${attacker.nickname} inizia a caricare ${move.nameIt}!`;

  return {
    hit: true,
    accuracyResult: acc,
    chargingMove,
    outOfRange,
    logTextIt: `${baseLog} [Precisione Turno 1: ${storedSuccesses} succ. salvati per il Turno 2${
      acc.isCriticalHit ? ', CRITICO!' : ''
    }]`,
  };
}

export type StoredTwoTurnState =
  | NonNullable<PokemonInstance['chargingMove']>
  | NonNullable<PokemonInstance['outOfRange']>;

/**
 * Reconstructs an `AccuracyRollResult` from Turn 1 stored successes so Turn 2
 * releases damage directly without re-rolling Accuracy.
 * Returns `null` when the stored state comes from a legacy save without
 * `accuracySuccesses`, allowing the caller to fall back to `rollAccuracy`.
 */
export function buildTurn2ReleaseAccuracyResult(
  stored: StoredTwoTurnState | null | undefined,
  move: Pick<MoveData, 'id' | 'nameIt'>,
): AccuracyRollResult | null {
  if (
    !stored ||
    stored.moveId !== move.id ||
    typeof stored.accuracySuccesses !== 'number'
  ) {
    return null;
  }

  const successes = Math.max(1, Math.floor(stored.accuracySuccesses));
  const isCriticalHit = Boolean(stored.isCriticalHit);
  const summaryText =
    stored.accuracySummaryText ??
    `Rilascio Turno 2 (${move.nameIt}): usa i ${successes} succ. del Turno 1${
      isCriticalHit ? ' → CRITICO!' : ' → Colpisce!'
    }`;

  return {
    breakdown: {
      attributeKey: 'dexterity',
      attributeValue: 0,
      skillKey: 'brawl',
      skillValue: 0,
      masterSkillBonus: 0,
      extraDice: 0,
      dicePool: 0,
      requiredSuccesses: 1,
      removedSuccesses: 0,
      lowAccuracyPenalty: 0,
      tangledFeetPenalty: 0,
      painPenalty: 0,
      confusionPenalty: 0,
      accuracyDebuffPenalty: 0,
      critThreshold: 4,
      formulaText: `Rilascio Turno 2 (successi salvati Turno 1: ${successes})`,
    },
    diceRoll: {
      dice: [],
      successes,
      diceCount: 0,
    },
    netSuccesses: successes,
    hit: true,
    isCriticalHit,
    isCriticalFailure: false,
    confusionSelfDamage: 0,
    summaryText,
  };
}

// ---------------------------------------------------------------------------
// 3. Battle Healing Cap (3 HP / Round) & Italian Move IDs
// Pokérole Corebook v3.0 ITA [p. 77, 82]:
// "Quando sei in una lotta, Strumenti e Mosse di Cura possono fare recuperare
// un massimo di 3 PS per Round. Cura Completa, Pozione Max e Ricarica Totale
// sono le uniche eccezioni."
// ---------------------------------------------------------------------------

export const MAX_BATTLE_HEAL_PER_ROUND = 3;

export function isSintesiMove(moveId: string | undefined): boolean {
  if (!moveId) return false;
  const normalized = moveId.trim().toLowerCase();
  return normalized === 'sintesi' || normalized === 'synthesis';
}

export function isMattindoroMove(moveId: string | undefined): boolean {
  if (!moveId) return false;
  const normalized = moveId.trim().toLowerCase();
  return (
    normalized === 'mattindoro' ||
    normalized === 'morning-sun' ||
    normalized === 'morningsun'
  );
}

export function isLucelunareMove(moveId: string | undefined): boolean {
  if (!moveId) return false;
  const normalized = moveId.trim().toLowerCase();
  return normalized === 'lucelunare' || normalized === 'moonlight';
}

export function isCrescitaMove(moveId: string | undefined): boolean {
  if (!moveId) return false;
  const normalized = moveId.trim().toLowerCase();
  return normalized === 'crescita' || normalized === 'growth';
}

export interface ResolveMoveHealAmountOptions {
  timeOfDay?: TimeOfDayId;
}

function isHarshHealingReductionWeather(weather: WeatherId): boolean {
  return (
    weather === 'rain' ||
    weather === 'heavy-rain' ||
    weather === 'sandstorm' ||
    weather === 'hail' ||
    weather === 'snow'
  );
}

export function resolveMoveHealAmount(
  move: Pick<MoveData, 'id' | 'healHp'>,
  weather: WeatherId,
  options?: ResolveMoveHealAmountOptions,
): number {
  const isSunny = weather === 'sunny' || weather === 'harsh-sunlight';
  if (isSintesiMove(move.id) || isMattindoroMove(move.id)) {
    if (isSunny) {
      return 5;
    }
    return isHarshHealingReductionWeather(weather) ? 1 : 3;
  }
  if (isLucelunareMove(move.id)) {
    if (isHarshHealingReductionWeather(weather)) {
      return 1;
    }
    if (isSunny || options?.timeOfDay === 'night') {
      return 5;
    }
    return 3;
  }
  return Math.max(0, Math.floor(move.healHp ?? 0));
}

export function resolveCrescitaStatDelta(
  moveId: string | undefined,
  delta: number,
  weather: WeatherId,
): number {
  if (
    isCrescitaMove(moveId) &&
    (weather === 'sunny' || weather === 'harsh-sunlight')
  ) {
    return delta * 2;
  }
  return delta;
}

export interface BattleHealCapInput {
  pokemon: PokemonInstance;
  maxHp: number;
  requestedHealHp: number;
  sourceLabelIt?: string;
  isOfficialException?: boolean;
  masterOverride?: boolean;
}

export interface BattleHealCapResult {
  updatedPokemon: PokemonInstance;
  requestedHealHp: number;
  appliedHealHp: number;
  previousHealedThisRound: number;
  nextHealedThisRound: number;
  wasCapped: boolean;
  softWarningIt?: string;
  noteIt?: string;
}

export function resolveBattleHealWithCap(
  input: BattleHealCapInput,
): BattleHealCapResult {
  const {
    pokemon,
    maxHp,
    requestedHealHp,
    sourceLabelIt,
    isOfficialException = false,
    masterOverride = false,
  } = input;

  const safeRequested = Math.max(0, Math.floor(requestedHealHp));
  const alreadyHealed = Math.max(
    0,
    Math.floor(pokemon.battleHpHealedThisRound ?? 0),
  );

  if (safeRequested <= 0 || pokemon.currentHp <= 0) {
    return {
      updatedPokemon: pokemon,
      requestedHealHp: safeRequested,
      appliedHealHp: 0,
      previousHealedThisRound: alreadyHealed,
      nextHealedThisRound: alreadyHealed,
      wasCapped: false,
    };
  }

  const remainingBudget = Math.max(
    0,
    MAX_BATTLE_HEAL_PER_ROUND - alreadyHealed,
  );
  let allowedHeal = safeRequested;
  let wasCapped = false;
  let softWarningIt: string | undefined;

  if (!isOfficialException && safeRequested > remainingBudget) {
    if (masterOverride) {
      allowedHeal = safeRequested;
      softWarningIt = `⚠️ Override Master: ${pokemon.nickname} supera il limite di cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round; già curati ${alreadyHealed} PS, applicati +${safeRequested} PS).`;
    } else {
      allowedHeal = remainingBudget;
      wasCapped = true;
      if (remainingBudget === 0) {
        softWarningIt = `⚠️ Limite cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round): ${pokemon.nickname} ha già raggiunto il massimo in questo Round (cura ridotta da ${safeRequested} a 0 PS; Override Master disponibile).`;
      } else {
        softWarningIt = `⚠️ Limite cura in lotta (${MAX_BATTLE_HEAL_PER_ROUND} PS/Round): cura di ${pokemon.nickname} ridotta da ${safeRequested} a ${allowedHeal} PS in questo Round (Override Master disponibile).`;
      }
    }
  }

  const nextHp = Math.min(maxHp, pokemon.currentHp + allowedHeal);
  const actualApplied = Math.max(0, nextHp - pokemon.currentHp);
  const nextHealedThisRound = alreadyHealed + actualApplied;

  const updatedPokemon: PokemonInstance =
    actualApplied > 0 || nextHealedThisRound !== pokemon.battleHpHealedThisRound
      ? {
          ...pokemon,
          currentHp: nextHp,
          battleHpHealedThisRound: nextHealedThisRound,
        }
      : pokemon;

  const labelSuffix = sourceLabelIt ? ` (${sourceLabelIt})` : '';
  const healNote =
    actualApplied > 0
      ? `${pokemon.nickname} cura ${actualApplied} PS${labelSuffix} [${nextHealedThisRound}/${MAX_BATTLE_HEAL_PER_ROUND} PS nel Round]`
      : undefined;

  const noteParts = [healNote, softWarningIt].filter(Boolean);

  return {
    updatedPokemon,
    requestedHealHp: safeRequested,
    appliedHealHp: actualApplied,
    previousHealedThisRound: alreadyHealed,
    nextHealedThisRound,
    wasCapped,
    ...(softWarningIt ? { softWarningIt } : {}),
    ...(noteParts.length > 0 ? { noteIt: noteParts.join(' • ') } : {}),
  };
}

// ---------------------------------------------------------------------------
// 4. Per-Pokémon Additive Recharge Counter — Pokérole Corebook v3.0 ITA [p. 84]
// "Dopo aver usato questa Mossa con successo, l’Utilizzatore deve usare la
// prima Azione del prossimo Round per ricaricarsi. Ciò avviene anche se il
// Pokémon viene richiamato. L’effetto si accumula, perciò se usi tre Mosse
// con questa icona in un solo Round, nel prossimo dovrai spendere tre Azioni
// per ricaricarti. Se la Mossa fallisce, viene Schivata/Contrastata o usata
// per Contrastare, l’Utilizzatore non ha bisogno di ricaricarsi."
// ---------------------------------------------------------------------------

export interface RecordRechargeInput {
  pokemon: PokemonInstance;
  move: MoveData;
  accuracySucceeded: boolean;
  wasDodged?: boolean;
  wasClashed?: boolean;
  usedToClash?: boolean;
}

export interface RecordRechargeResult {
  triggered: boolean;
  updatedPokemon: PokemonInstance;
  pendingRechargeActions: number;
  noteIt?: string;
}

export function getPendingRechargeActions(
  pokemon: Pick<PokemonInstance, 'pendingRechargeActions'> | null | undefined,
  legacyBattlefieldFlag = false,
): number {
  const counter = Math.max(0, Math.floor(pokemon?.pendingRechargeActions ?? 0));
  if (counter > 0) return counter;
  return legacyBattlefieldFlag ? 1 : 0;
}

export function recordRechargeAction(
  input: RecordRechargeInput,
): RecordRechargeResult {
  const {
    pokemon,
    move,
    accuracySucceeded,
    wasDodged = false,
    wasClashed = false,
    usedToClash = false,
  } = input;

  const currentCount = Math.max(
    0,
    Math.floor(pokemon.pendingRechargeActions ?? 0),
  );
  const isRechargeMove = detectMoveTwoTurn(move) === 'recharge';

  if (
    !isRechargeMove ||
    !accuracySucceeded ||
    wasDodged ||
    wasClashed ||
    usedToClash
  ) {
    return {
      triggered: false,
      updatedPokemon: pokemon,
      pendingRechargeActions: currentCount,
    };
  }

  const nextCount = currentCount + 1;
  return {
    triggered: true,
    updatedPokemon: {
      ...pokemon,
      pendingRechargeActions: nextCount,
    },
    pendingRechargeActions: nextCount,
    noteIt: `${pokemon.nickname} dovrà ricaricarsi al prossimo Round (${nextCount} ${
      nextCount === 1 ? 'Azione' : 'Azioni'
    } di Ricarica in coda).`,
  };
}

export interface ConsumeRechargeResult {
  consumed: boolean;
  remaining: number;
  updatedPokemon: PokemonInstance;
  noteIt?: string;
}

export function consumeRechargeAction(
  pokemon: PokemonInstance,
  options?: { legacyBattlefieldFlag?: boolean; masterOverride?: boolean },
): ConsumeRechargeResult {
  const current = getPendingRechargeActions(
    pokemon,
    Boolean(options?.legacyBattlefieldFlag),
  );
  if (current <= 0) {
    return {
      consumed: false,
      remaining: 0,
      updatedPokemon: pokemon,
    };
  }

  if (options?.masterOverride) {
    const { pendingRechargeActions: _dropped, ...rest } = pokemon;
    void _dropped;
    return {
      consumed: true,
      remaining: 0,
      updatedPokemon: rest,
      noteIt: `⚠️ Override Master: ${pokemon.nickname} ignora la Ricarica pendente (${current} ${
        current === 1 ? 'Azione' : 'Azioni'
      } azzerate).`,
    };
  }

  const remaining = Math.max(0, current - 1);
  if (remaining === 0) {
    const { pendingRechargeActions: _dropped, ...rest } = pokemon;
    void _dropped;
    return {
      consumed: true,
      remaining: 0,
      updatedPokemon: rest,
      noteIt: `${pokemon.nickname} completa la Ricarica.`,
    };
  }

  return {
    consumed: true,
    remaining,
    updatedPokemon: {
      ...pokemon,
      pendingRechargeActions: remaining,
    },
    noteIt: `${pokemon.nickname} consuma 1 Azione di Ricarica (restano ${remaining} ${
      remaining === 1 ? 'Azione' : 'Azioni'
    }).`,
  };
}

// ---------------------------------------------------------------------------
// 5. Shield Reaction Accuracy & Consecutive Bassa Precisione 2
// Pokérole Corebook v3.0 ITA [p. 86] (Mosse Scudo):
// "Puoi usare una sola Mossa Scudo per Round. Usare Mosse Scudo in Round
// consecutivi infligge una penalità di “Bassa Precisione 2” cumulativa."
// ---------------------------------------------------------------------------

export const SHIELD_CONSECUTIVE_LOW_ACCURACY_STEP = 2;

export interface ShieldReactionInput {
  defender: PokemonInstance;
  defenderSpecies: PokemonSpecies;
  shieldMove: MoveData;
  incomingMove?: Pick<MoveData, 'reaction' | 'lateReaction'>;
  attacker?: PokemonInstance;
  actionNumber: number;
  defenseMode: DefenseRuleMode;
  defenderModifiers?: StatModifiers;
  ignoredPainSuccesses?: number;
  extraDice?: number;
  weather?: WeatherId;
  terrain?: TerrainId;
  envChallenge?: EnvChallengeId;
  defenderTransform?: ActiveTransformation;
  attackerTransform?: ActiveTransformation;
  masterOverride?: boolean;
  rng?: () => number;
}

export interface ShieldReactionResult {
  allowed: boolean;
  succeeded: boolean;
  shieldActive: boolean;
  negatesAdditionalEffects: boolean;
  damageReduction: number;
  consecutivePenalty: number;
  accuracyResult: AccuracyRollResult | null;
  willSpent: boolean;
  updatedDefender: PokemonInstance;
  softWarningIt?: string;
  willNoteIt?: string;
  summaryText: string;
}

export function resolveShieldReaction(
  input: ShieldReactionInput,
): ShieldReactionResult {
  const {
    defender,
    defenderSpecies,
    shieldMove,
    incomingMove,
    attacker,
    actionNumber,
    defenseMode,
    defenderModifiers,
    ignoredPainSuccesses = 0,
    extraDice = 0,
    weather,
    terrain,
    envChallenge,
    defenderTransform,
    attackerTransform,
    masterOverride = false,
    rng = Math.random,
  } = input;

  const alreadyUsedThisRound = Boolean(defender.shieldUsedThisRound);
  const prevStreak = Math.max(
    0,
    Math.floor(defender.consecutiveShieldRounds ?? 0),
  );
  const consecutivePenalty = prevStreak * SHIELD_CONSECUTIVE_LOW_ACCURACY_STEP;

  // Corebook v3.0 ITA [p. 89, p. 91]: un Pokémon che sta Tentennando non può usare Reazioni (salvo Override Master)
  if (defender.flinched && !masterOverride) {
    const warning = `⚠️ ${defender.nickname} sta tentennando e non può usare ${shieldMove.nameIt} (Mossa di Reazione bloccata da Tentennamento [p. 89, p. 91]; Override Master disponibile).`;
    return {
      allowed: false,
      succeeded: false,
      shieldActive: false,
      negatesAdditionalEffects: false,
      damageReduction: 0,
      consecutivePenalty,
      accuracyResult: null,
      willSpent: false,
      updatedDefender: defender,
      softWarningIt: warning,
      summaryText: warning,
    };
  }

  const overrideFlinchWarning =
    defender.flinched && masterOverride
      ? `⚠️ Override Master: ${defender.nickname} usa ${shieldMove.nameIt} nonostante Tentennamento [p. 89, p. 91].`
      : undefined;

  if (alreadyUsedThisRound && !masterOverride) {
    const warning = `⚠️ ${defender.nickname} ha già usato una Mossa Scudo in questo Round (Corebook v3.0: massimo 1 Mossa Scudo per Round; Override Master disponibile).`;
    return {
      allowed: false,
      succeeded: false,
      shieldActive: false,
      negatesAdditionalEffects: false,
      damageReduction: 0,
      consecutivePenalty,
      accuracyResult: null,
      willSpent: false,
      updatedDefender: defender,
      softWarningIt: warning,
      summaryText: warning,
    };
  }

  const overrideDuplicateWarning =
    alreadyUsedThisRound && masterOverride
      ? `⚠️ Override Master: ${defender.nickname} usa una seconda Mossa Scudo nello stesso Round.`
      : undefined;

  const effectiveMove: MoveData =
    consecutivePenalty > 0
      ? {
          ...shieldMove,
          lowAccuracy: (shieldMove.lowAccuracy ?? 0) + consecutivePenalty,
        }
      : shieldMove;

  const acc = rollAccuracy(
    {
      attacker: defender,
      attackerSpecies: defenderSpecies,
      move: effectiveMove,
      defender: attacker,
      actionNumber,
      defenseMode,
      attackerModifiers: defenderModifiers,
      ignoredPainSuccesses,
      extraDice,
      weather,
      terrain,
      envChallenge,
      attackerTransform: defenderTransform,
      defenderTransform: attackerTransform,
      masterOverride,
    },
    rng,
  );

  const nextConsecutiveRounds = alreadyUsedThisRound
    ? Math.max(1, prevStreak)
    : prevStreak + 1;

  let nextDefender: PokemonInstance = {
    ...defender,
    shieldUsedThisRound: true,
    consecutiveShieldRounds: nextConsecutiveRounds,
  };

  const willRes = resolveWillPointOnAccuracy({
    pokemon: nextDefender,
    move: shieldMove,
    accuracySucceeded: acc.hit,
    masterOverride,
  });

  if (willRes.spent) {
    nextDefender = willRes.updatedPokemon;
  }

  const penaltyTag =
    consecutivePenalty > 0
      ? ` [Bassa Precisione ${consecutivePenalty} per Scudi consecutivi]`
      : '';

  const normalizedShieldId = shieldMove.id.trim().toLowerCase();
  const isEffectOnlyShield =
    normalizedShieldId === 'truccodifesa' ||
    normalizedShieldId === 'crafty-shield';
  const reduction = isEffectOnlyShield
    ? (shieldMove.shieldReduction ?? 0)
    : (shieldMove.shieldReduction ?? 3);
  const succeeded = acc.hit && willRes.ok;
  const negatesAdditionalEffects =
    succeeded && doesShieldMoveNegateAdditionalEffects(shieldMove, incomingMove);

  const warningParts = [
    overrideFlinchWarning,
    overrideDuplicateWarning,
    willRes.softWarningIt,
  ].filter(Boolean);
  const softWarningIt =
    warningParts.length > 0 ? warningParts.join(' • ') : undefined;

  const summaryParts: string[] = [
    `${defender.nickname} usa ${shieldMove.nameIt}${penaltyTag}: ${acc.summaryText}`,
  ];
  if (succeeded) {
    if (reduction > 0) {
      summaryParts.push(`Scudo −${reduction} danni attivo!`);
    } else if (negatesAdditionalEffects) {
      summaryParts.push('Scudo anti-effetti attivo!');
    }
  } else if (!acc.hit) {
    summaryParts.push('Scudo fallito (0 riduzione danni).');
  }
  if (willRes.noteIt) {
    summaryParts.push(willRes.noteIt);
  }
  if (overrideFlinchWarning) {
    summaryParts.push(overrideFlinchWarning);
  }
  if (overrideDuplicateWarning) {
    summaryParts.push(overrideDuplicateWarning);
  }

  return {
    allowed: true,
    succeeded,
    shieldActive: succeeded,
    negatesAdditionalEffects,
    damageReduction: succeeded ? reduction : 0,
    consecutivePenalty,
    accuracyResult: acc,
    willSpent: willRes.spent,
    updatedDefender: nextDefender,
    ...(softWarningIt ? { softWarningIt } : {}),
    ...(willRes.noteIt ? { willNoteIt: willRes.noteIt } : {}),
    summaryText: summaryParts.join(' • '),
  };
}

/**
 * End-of-round Shield streak update:
 * - If the Pokémon used a Shield this round, clear `shieldUsedThisRound` and
 *   keep `consecutiveShieldRounds` (at least 1) so the next round incurs
 *   cumulative `Bassa Precisione 2`.
 * - If the Pokémon skipped using a Shield this round, reset the streak to 0
 *   (deleting both fields for Firestore cleanliness).
 */
export function advanceShieldStreakAtEndOfRound(
  pokemon: PokemonInstance,
): PokemonInstance {
  const {
    shieldUsedThisRound: usedThisRound,
    consecutiveShieldRounds: prevStreak,
    ...rest
  } = pokemon;

  if (usedThisRound) {
    return {
      ...rest,
      consecutiveShieldRounds: Math.max(1, Math.floor(prevStreak ?? 1)),
    };
  }

  if (prevStreak === undefined && usedThisRound === undefined) {
    return pokemon;
  }

  return rest;
}

/**
 * Resets per-round Arena action trackers (`battleHpHealedThisRound` and Shield
 * round state) on a Pokémon at the end of a battle round without leaving
 * `undefined` properties.
 */
export function resetRoundActionTrackers(
  pokemon: PokemonInstance,
): PokemonInstance {
  const { battleHpHealedThisRound: _droppedHeal, ...withoutHeal } = pokemon;
  void _droppedHeal;
  return advanceShieldStreakAtEndOfRound(withoutHeal);
}

// ---------------------------------------------------------------------------
// 6. Disabled Move Check — Pokérole Corebook v3.0 ITA [p. 89]
// "Inibizione: una Mossa del Pokémon bersaglio è bloccata e non può essere
// usata finché lo stato è attivo."
// Legacy `disabled` entries without `disabledMoveId` remain non-blocking.
// ---------------------------------------------------------------------------

export interface DisabledMoveCheckInput {
  pokemon: Pick<PokemonInstance, 'nickname' | 'statuses'> | null | undefined;
  move: Pick<MoveData, 'id' | 'nameIt'> | null | undefined;
  masterOverride?: boolean;
}

export interface DisabledMoveCheckResult {
  isDisabled: boolean;
  allowed: boolean;
  overriddenByMaster: boolean;
  disabledMoveId: string | null;
  softWarningIt?: string;
}

export function getDisabledMoveId(
  pokemon: Pick<PokemonInstance, 'statuses'> | null | undefined,
): string | null {
  if (!pokemon?.statuses || pokemon.statuses.length === 0) return null;
  const disabledEntry = pokemon.statuses.find(
    (s) =>
      s.id === 'disabled' &&
      typeof s.disabledMoveId === 'string' &&
      s.disabledMoveId.trim().length > 0,
  );
  return disabledEntry?.disabledMoveId?.trim() ?? null;
}

export function checkDisabledMoveRestriction(
  input: DisabledMoveCheckInput,
): DisabledMoveCheckResult {
  const { pokemon, move, masterOverride = false } = input;
  const disabledMoveId = getDisabledMoveId(pokemon);
  if (!pokemon || !move || !disabledMoveId) {
    return {
      isDisabled: false,
      allowed: true,
      overriddenByMaster: false,
      disabledMoveId,
    };
  }

  const matches =
    disabledMoveId.trim().toLowerCase() === move.id.trim().toLowerCase();
  if (!matches) {
    return {
      isDisabled: false,
      allowed: true,
      overriddenByMaster: false,
      disabledMoveId,
    };
  }

  if (masterOverride) {
    return {
      isDisabled: true,
      allowed: true,
      overriddenByMaster: true,
      disabledMoveId,
      softWarningIt: `⚠️ Override Master: ${pokemon.nickname} usa ${move.nameIt} nonostante Inibizione [p. 89].`,
    };
  }

  return {
    isDisabled: true,
    allowed: false,
    overriddenByMaster: false,
    disabledMoveId,
    softWarningIt: `⚠️ Inibizione [p. 89]: ${pokemon.nickname} non può usare ${move.nameIt} finché lo stato è attivo (Override Master disponibile).`,
  };
}

// ---------------------------------------------------------------------------
// 7. Shield Additional Effect Negation — Corebook v3.0 ITA [p. 488, 496, 529]
// - Protezione (`protect`), Individua (`individua`), Bodyguard (`bodyguard`),
//   Truccodifesa (`truccodifesa`): negano gli Effetti Aggiuntivi delle mosse.
// - Anticipo (`anticipo`): nega gli Effetti Aggiuntivi delle Mosse con
//   Reazione o Reazione Tardiva.
// ---------------------------------------------------------------------------

export const EFFECT_NEGATING_SHIELD_MOVE_IDS: ReadonlySet<string> = new Set([
  'protect',
  'individua',
  'detect',
  'bodyguard',
  'wide-guard',
  'truccodifesa',
  'crafty-shield',
]);

export const SHIELD_NEGATES_EFFECTS_SUMMARY_MARKER = 'Nega effetti agg.';

export function doesShieldMoveNegateAdditionalEffects(
  shieldMove: Pick<MoveData, 'id'> | string | null | undefined,
  incomingMove?: Pick<MoveData, 'reaction' | 'lateReaction'> | null,
): boolean {
  const rawId = typeof shieldMove === 'string' ? shieldMove : shieldMove?.id;
  if (!rawId) return false;
  const normalized = rawId.trim().toLowerCase();
  if (EFFECT_NEGATING_SHIELD_MOVE_IDS.has(normalized)) {
    return true;
  }
  if (normalized === 'anticipo' || normalized === 'quick-guard') {
    return Boolean(
      incomingMove &&
        ((incomingMove.reaction ?? 0) > 0 ||
          (incomingMove.lateReaction ?? 0) > 0),
    );
  }
  return false;
}

export function doesReactionSummaryNegateAdditionalEffects(
  summary: string | null | undefined,
): boolean {
  if (!summary) return false;
  const lower = summary.toLowerCase();
  return (
    lower.includes('nega effetti agg') ||
    lower.includes('nega gli effetti aggiuntivi')
  );
}

const authorizedDisabledMoveOverrides = new Set<string>();

/**
 * Authorizes a one-shot Master override for a Disabled move (`[p. 89]`) so UI
 * controls can forward Master confirmation into accuracy/hit resolution without
 * altering shared context interfaces.
 */
export function authorizeDisabledMoveOverrideOnce(
  pokemonId: string,
  moveId: string,
): void {
  authorizedDisabledMoveOverrides.add(`${pokemonId}:${moveId.trim().toLowerCase()}`);
}

export function consumeDisabledMoveOverride(
  pokemonId: string,
  moveId: string,
): boolean {
  const key = `${pokemonId}:${moveId.trim().toLowerCase()}`;
  if (!authorizedDisabledMoveOverrides.has(key)) return false;
  authorizedDisabledMoveOverrides.delete(key);
  return true;
}

