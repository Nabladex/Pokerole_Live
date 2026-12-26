export interface DiceRollResult {
  dice: number[];
  successes: number;
  diceCount: number;
}

export interface ChanceRollResult {
  dice: number[];
  triggered: boolean;
}

export interface InitiativeRollResult {
  base: number;
  die: number;
  total: number;
}

export function rollDie(rng: () => number = Math.random): number {
  const value = Math.floor(rng() * 6) + 1;
  return Math.min(6, Math.max(1, value));
}

export const MAX_DICE_POOL = 50;

export function rollDicePool(
  diceCount: number,
  rng: () => number = Math.random,
): DiceRollResult {
  const safeCount = Number.isFinite(diceCount)
    ? Math.min(MAX_DICE_POOL, Math.max(0, Math.floor(diceCount)))
    : 0;
  const dice: number[] = [];
  let successes = 0;

  for (let i = 0; i < safeCount; i++) {
    const roll = rollDie(rng);
    dice.push(roll);
    if (roll >= 4) {
      successes += 1;
    }
  }

  return {
    dice,
    successes,
    diceCount: safeCount,
  };
}

export function rollChanceDice(
  diceCount: number,
  rng: () => number = Math.random,
): ChanceRollResult {
  const safeCount = Number.isFinite(diceCount)
    ? Math.min(MAX_DICE_POOL, Math.max(0, Math.floor(diceCount)))
    : 0;
  const dice: number[] = [];
  let triggered = false;

  for (let i = 0; i < safeCount; i++) {
    const roll = rollDie(rng);
    dice.push(roll);
    if (roll === 6) {
      triggered = true;
    }
  }

  return { dice, triggered };
}

export function rollInitiative(
  baseInitiative: number,
  rng: () => number = Math.random,
): InitiativeRollResult {
  const die = rollDie(rng);
  return {
    base: baseInitiative,
    die,
    total: baseInitiative + die,
  };
}

function combinations(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  if (k === 0 || k === n) return 1;
  const r = Math.min(k, n - k);
  let res = 1;
  for (let i = 1; i <= r; i++) {
    res = (res * (n - r + i)) / i;
  }
  return res;
}

/**
 * Exact probability of rolling at least `neededSuccesses` successes on `diceCount` d6
 * (where 4, 5, 6 = 1 success, p = 0.5).
 */
export function probabilityAtLeastSuccesses(
  diceCount: number,
  neededSuccesses: number,
): number {
  if (neededSuccesses <= 0) return 1;
  if (diceCount <= 0 || diceCount < neededSuccesses) return 0;

  const totalOutcomes = 2 ** diceCount;
  let favorable = 0;
  for (let k = neededSuccesses; k <= diceCount; k++) {
    favorable += combinations(diceCount, k);
  }
  return Math.min(1, Math.max(0, favorable / totalOutcomes));
}
