import {
  clampFiniteInt as clampFiniteIntEngine,
  isFiniteNumber,
} from '../../engine/trainerNormalize';
import type {
  DetailedStatModifiers,
  StatModifierChannels,
  StatModifiers,
} from '../../types';
import {
  FORBIDDEN_RECORD_KEYS,
  clampNonNegativeBoundedInt,
  isPlainObject,
} from './shared';

const MIN_STAT_STAGE = -6;
const MAX_STAT_STAGE = 6;
const MIN_STAT_CHANNEL = 0;
const MAX_STAT_CHANNEL = 3;

export const MIN_LIVE_BATTLE_EXTRA_DICE = -20;
export const MAX_LIVE_BATTLE_EXTRA_DICE = 20;
export const MAX_IGNORED_PAIN_PER_COMBATANT = 20;

export const MAX_COMBAT_DAMAGE = 999;
export const MAX_ICE_FACE_HP = 99;
export const MAX_TAILWIND_ROUNDS = 20;
export const MAX_MOXIE_STACKS = 6;

export const MIN_INITIATIVE_VALUE = -99;
export const MAX_INITIATIVE_VALUE = 999;

export const MAX_MAP_TOKEN_HP = 999;
export const MAX_MAP_TOKEN_WILL = 99;
export const MAX_COMBAT_ROUND = 999;
export const MAX_COMBAT_ACTIONS = 99;

export const MAX_POKEMON_HP = MAX_MAP_TOKEN_HP;
export const MAX_POKEMON_WILL = MAX_MAP_TOKEN_WILL;
export const MAX_POKEMON_SPECIES_BASE_HP = 12;
export const MAX_POKEMON_ATTRIBUTE = 20;
export const MAX_POKEMON_SOCIAL_ATTRIBUTE = 10;
export const MAX_POKEMON_SKILL = 10;
export const MAX_POKEMON_TRAINING_POINTS = 999;
export const MAX_POKEMON_VITAMIN_BONUS = 20;
export const MAX_POKEMON_DYNAMAX_EXTRA_HP = 24;
export const MAX_POKEMON_RARE_CANDY_USED = 99;
export const MAX_POKEMON_DAYCARE_STAY_DAYS = 9999;

export const MIN_CONTEST_ROUNDS = 1;
export const MAX_CONTEST_ROUNDS = 10;
export const MIN_CONTEST_SOCIAL_STAT = 1;
export const MAX_CONTEST_SOCIAL_STAT = 5;
export const MIN_CONTEST_PERFORM_SKILL = 0;
export const MAX_CONTEST_PERFORM_SKILL = 5;
export const MIN_CONTEST_CROWD_HYPE = 0;
export const MAX_CONTEST_CROWD_HYPE = 5;
export const MAX_CONTEST_APPEAL_DICE_POOL = 50;
export const MAX_CONTEST_JAM_APPLIED = 10;
export const MIN_CONTEST_CROWD_BONUS = 0;
export const MAX_CONTEST_CROWD_BONUS = 20;
export const MIN_CONTEST_SCORE = 0;
export const MAX_CONTEST_SCORE = 999;

export const MAX_DICE_POOL_RESULT = 50;
const MIN_ROLL_NUMBER = -999;
const MAX_ROLL_NUMBER = 999;

const STAT_KEYS: ReadonlySet<string> = new Set(
  'strength dexterity special defense spDefense accuracy'.split(' '),
);

const NON_NEG_ROLL_KEYS: ReadonlySet<string> = new Set(
  'pool diceCount successes rolledSuccesses finalDamage damagePoolRolled nextIceFaceHp confusionSelfDamage clashDamageToDefender clashDamageToAttacker removedSuccesses neededSuccesses dicePool contactRecoilToAttacker lifeOrbRecoilToAttacker shellBellHealToAttacker applyLethalDamage'.split(
    ' ',
  ),
);

const isForbiddenKey = (key: string): boolean => FORBIDDEN_RECORD_KEYS.has(key);

export { isFiniteNumber };

export function clampFiniteInt(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  return clampFiniteIntEngine(value, min, max, fallback, 'trunc');
}

export const clampNonNegativeInt = clampNonNegativeBoundedInt;

export function clampStatStage(value: unknown, fallback = 0): number {
  return clampFiniteInt(value, MIN_STAT_STAGE, MAX_STAT_STAGE, fallback);
}

export function clampStatChannelValue(value: unknown, fallback = 0): number {
  return clampFiniteInt(value, MIN_STAT_CHANNEL, MAX_STAT_CHANNEL, fallback);
}

export function sanitizeStatModifiers(raw: unknown): StatModifiers {
  if (!isPlainObject(raw)) return {};
  const result: StatModifiers = {};
  for (const [key, value] of Object.entries(raw)) {
    if (STAT_KEYS.has(key) && isFiniteNumber(value)) {
      result[key as keyof StatModifiers] = clampStatStage(value, 0);
    }
  }
  return result;
}

export function sanitizeStatModifierChannel(
  raw: unknown,
): StatModifierChannels | null {
  if (!isPlainObject(raw)) return null;
  if (!isFiniteNumber(raw.buff) && !isFiniteNumber(raw.debuff)) return null;
  return {
    buff: clampStatChannelValue(raw.buff, 0),
    debuff: clampStatChannelValue(raw.debuff, 0),
  };
}

export function sanitizeDetailedStatModifiers(
  raw: unknown,
): DetailedStatModifiers {
  if (!isPlainObject(raw)) return {};
  const result: DetailedStatModifiers = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!STAT_KEYS.has(key)) continue;
    const sanitized = sanitizeStatModifierChannel(value);
    if (sanitized) result[key as keyof StatModifiers] = sanitized;
  }
  return result;
}

function sanitizeMapByRefId<T extends object>(
  raw: unknown,
  sanitize: (value: unknown) => T,
): Record<string, T> {
  if (!isPlainObject(raw)) return {};
  const result: Record<string, T> = {};
  for (const key of Object.getOwnPropertyNames(raw)) {
    if (isForbiddenKey(key) || !key.trim()) continue;
    const entry = sanitize(raw[key]);
    if (Object.keys(entry).length > 0) result[key] = entry;
  }
  return result;
}

export function sanitizeModifiersByRefId(
  raw: unknown,
): Record<string, StatModifiers> {
  return sanitizeMapByRefId(raw, sanitizeStatModifiers);
}

export function sanitizeModifierChannelsByRefId(
  raw: unknown,
): Record<string, DetailedStatModifiers> {
  return sanitizeMapByRefId(raw, sanitizeDetailedStatModifiers);
}

export function sanitizeSceneIgnoredPainMap(
  raw: unknown,
): Record<string, number> {
  if (!isPlainObject(raw)) return {};
  const result: Record<string, number> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!isForbiddenKey(key) && key.trim() && isFiniteNumber(value) && value >= 0) {
      result[key] = clampNonNegativeInt(value, MAX_IGNORED_PAIN_PER_COMBATANT, 0);
    }
  }
  return result;
}

export function validateSceneIgnoredPainMap(
  raw: unknown,
): { ok: true; value: Record<string, number> } | { ok: false } {
  if (!isPlainObject(raw)) return { ok: false };
  const sanitized: Record<string, number> = {};
  for (const key of Object.getOwnPropertyNames(raw)) {
    if (isForbiddenKey(key) || !key.trim()) return { ok: false };
    const value = raw[key];
    if (!isFiniteNumber(value) || value < 0 || value > MAX_IGNORED_PAIN_PER_COMBATANT) {
      return { ok: false };
    }
    sanitized[key] = Math.floor(value);
  }
  return { ok: true, value: sanitized };
}

function processRollValue(
  value: unknown,
  keyName: string | null,
  depth: number,
  strict: boolean,
): { ok: true; value: unknown } | { ok: false } {
  if (depth > 8) return strict ? { ok: false } : { ok: true, value: null };
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return { ok: true, value };
  }
  if (typeof value === 'number') {
    const min = keyName && NON_NEG_ROLL_KEYS.has(keyName) ? 0 : MIN_ROLL_NUMBER;
    if (!Number.isFinite(value)) {
      return strict ? { ok: false } : { ok: true, value: 0 };
    }
    if (strict && (value < min || value > MAX_ROLL_NUMBER)) return { ok: false };
    return { ok: true, value: Math.max(min, Math.min(MAX_ROLL_NUMBER, value)) };
  }
  if (Array.isArray(value)) {
    if (strict && value.length > MAX_DICE_POOL_RESULT) return { ok: false };
    if (keyName === 'dice') {
      const dice: number[] = [];
      for (const d of value.slice(0, MAX_DICE_POOL_RESULT)) {
        if (!isFiniteNumber(d) || (strict && (d < 1 || d > 6))) {
          if (strict) return { ok: false };
          continue;
        }
        dice.push(Math.max(1, Math.min(6, Math.trunc(d))));
      }
      return { ok: true, value: dice };
    }
    const arr: unknown[] = [];
    for (const item of value.slice(0, MAX_DICE_POOL_RESULT)) {
      const res = processRollValue(item, null, depth + 1, strict);
      if (!res.ok) return res;
      arr.push(res.value);
    }
    return { ok: true, value: arr };
  }
  if (isPlainObject(value)) {
    const obj: Record<string, unknown> = {};
    for (const key of Object.getOwnPropertyNames(value)) {
      if (isForbiddenKey(key)) {
        if (strict) return { ok: false };
        continue;
      }
      const prop = value[key];
      if (prop === undefined) continue;
      const res = processRollValue(prop, key, depth + 1, strict);
      if (!res.ok) return res;
      obj[key] = res.value;
    }
    return { ok: true, value: obj };
  }
  return strict ? { ok: false } : { ok: true, value: null };
}

export function validateRollResultObject<T>(
  raw: unknown,
): { ok: true; value: T | null } | { ok: false } {
  if (raw === null) return { ok: true, value: null };
  if (!isPlainObject(raw)) return { ok: false };
  const res = processRollValue(raw, null, 0, true);
  return res.ok ? { ok: true, value: res.value as T } : { ok: false };
}

export function sanitizeRollResultObject<T>(raw: unknown): T | null {
  if (!isPlainObject(raw)) return null;
  const res = processRollValue(raw, null, 0, false);
  return res.ok ? (res.value as T) : null;
}
