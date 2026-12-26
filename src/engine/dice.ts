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
  const raw = rng();
  if (!Number.isFinite(raw)) {
    return 1;
  }
  const value = Math.floor(raw * 6) + 1;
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

function logCombinations(n: number, k: number): number {
  if (k < 0 || k > n) return -Infinity;
  if (k === 0 || k === n) return 0;
  const r = Math.min(k, n - k);
  let res = 0;
  for (let i = 1; i <= r; i++) {
    res += Math.log(n - r + i) - Math.log(i);
  }
  return res;
}

function sumUpperBinomialTail(n: number, startK: number): number {
  if (startK > n) return 0;
  let logProb = logCombinations(n, startK) - n * Math.LN2;
  let total = 0;
  for (let k = startK; k <= n; k++) {
    if (logProb < -750) {
      break;
    }
    total += Math.exp(logProb);
    if (k < n) {
      logProb += Math.log(n - k) - Math.log(k + 1);
    }
  }
  return total;
}

/**
 * Exact probability of rolling at least `neededSuccesses` successes on `diceCount` d6
 * (where 4, 5, 6 = 1 success, p = 0.5).
 */
export function probabilityAtLeastSuccesses(
  diceCount: number,
  neededSuccesses: number,
): number {
  if (Number.isNaN(diceCount) || Number.isNaN(neededSuccesses)) {
    return 0;
  }
  if (neededSuccesses <= 0) return 1;
  if (!Number.isFinite(neededSuccesses)) return 0;
  if (diceCount <= 0 || diceCount < neededSuccesses) return 0;
  if (!Number.isFinite(diceCount)) return 1;

  const n = Math.floor(diceCount);
  const minK = Math.ceil(neededSuccesses);
  if (minK <= 0) return 1;
  if (n <= 0 || n < minK) return 0;

  const probability =
    minK > n / 2
      ? sumUpperBinomialTail(n, minK)
      : 1 - sumUpperBinomialTail(n, n - minK + 1);

  return Math.min(1, Math.max(0, probability));
}
