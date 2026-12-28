import type { PokemonInstance } from '../../types';
import {
  CLEARABLE_NON_OWNED_COMBAT_SAFE_POKEMON_KEYS,
  PLAYER_NON_OWNED_COMBAT_SAFE_KEYS,
  isAllowedPlayerBattlefieldPatchInRoomDoc,
  isAllowedPlayerSideSwitchIds,
  isPokemonOwnedByPlayerInRoomDoc,
} from './combatValidation';
import type { RoomDocument } from './shared';

export {
  CLEARABLE_NON_OWNED_COMBAT_SAFE_POKEMON_KEYS,
  isAllowedPlayerSideSwitchIds,
  isAllowedPlayerBattlefieldPatchInRoomDoc,
};

export const PLAYER_NON_OWNED_COMBAT_SAFE_KEY_SET: ReadonlySet<string> =
  new Set<string>(PLAYER_NON_OWNED_COMBAT_SAFE_KEYS);

/**
 * Optional MapToken keys that can be explicitly cleared via a `null` sentinel
 * in mediated `map_token_patch` intents. Protected keys (`id`, `ownerPlayerId`,
 * `hiddenFromPlayers`, `kind`, `name`, `affiliation`, `x`, `y`, `size`,
 * `currentHp`, `maxHp`, `movementCells`, `initiative`, `statuses`) are excluded.
 */
export const CLEARABLE_MAP_TOKEN_KEYS: ReadonlySet<string> = new Set([
  'ownerName',
  'linkedPokemonRefId',
  'linkedTrainerPlayerId',
  'linkedNpcId',
  'customImageUrl',
  'speciesId',
  'typePrimary',
  'avatarText',
  'color',
  'currentWill',
  'maxWill',
  'auraRadiusCells',
  'auraColor',
  'notes',
]);

/**
 * Optional BattlefieldState keys that can be explicitly cleared via a `null`
 * sentinel in mediated `arena_update_battlefield` intents or Master updates.
 * Required keys and MasterBattleOptions are excluded.
 */
export const CLEARABLE_BATTLEFIELD_KEYS: ReadonlySet<string> = new Set([
  'attackerChargingMoveId',
  'defenderChargingMoveId',
  'attackerMustRecharge',
  'defenderMustRecharge',
  'attackerTransform',
  'defenderTransform',
  'attackerCover',
  'defenderCover',
  'envChallenge',
  'extraAttackerIds',
  'extraDefenderIds',
  'attackerTailwindRounds',
  'defenderTailwindRounds',
  'battleFormat',
  'allySideIds',
  'foeSideIds',
  'selectedTargetIds',
  'activeRedirections',
  'ballFetchTriggeredByRefIds',
  'transformsByRefId',
  'mustRechargeByRefId',
  'dynamaxUsedInBattle',
  'dynamaxUsedByTrainerId',
  'teraUsedInBattle',
  'teraUsedByTrainerId',
  'zMoveUsedInBattle',
  'zMoveUsedByTrainerId',
  'trickRoomActive',
  'weatherRoundsLeft',
  'terrainRoundsLeft',
  'grassyTerrainOwnerSide',
  'screenRoundsLeft',
]);

/**
 * All optional PokemonInstance keys that an owner can clear via a `null`
 * sentinel in `arena_patch_pokemon` (excludes required identity/stat/vital keys).
 */
export const CLEARABLE_POKEMON_KEYS: ReadonlySet<string> = new Set([
  ...CLEARABLE_NON_OWNED_COMBAT_SAFE_POKEMON_KEYS,
  'isAlpha',
  'isWild',
  'option2HpAttribute',
  'heldItem',
  'overcomeLimitMoveId',
  'specialWildTag',
  'canGigamax',
  'dynamaxExtraHp',
  'teraType',
  'pendingRechargeActions',
  'shieldUsedThisRound',
  'consecutiveShieldRounds',
  'trainingWeightsBonusStat',
  'reactiveSwitchItemUsedRound',
  'iceFaceHailRounds',
  'stanceLockedRound',
  'defiantTriggered',
  'competitiveTriggered',
  'thermalExchangeTriggered',
  'underwaterRounds',
  'vitaminBoosts',
  'vitaminHpBonus',
  'vitaminDefenseBonus',
  'vitaminSpDefenseBonus',
  'vitaminWillBonus',
  'activeVitamins',
  'rareCandyUsedCount',
  'rareCandyBoosts',
  'trainingFoodBonusDice',
  'gourmetMealsStreak',
  'gourmetFedToday',
  'notes',
]);

/**
 * Encodes explicit top-level `undefined` values on clearable patch keys as
 * `null` sentinels so `stripUndefined` preserves clear intent across Firestore
 * mediated room intents. Nested maps (e.g. `transformsByRefId`) are left intact.
 */
export function encodeIntentPatchClears<T extends object>(
  patch: Partial<T>,
  clearableKeys?: ReadonlySet<string>,
): Record<string, unknown> {
  const encoded: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      continue;
    }
    if (value !== undefined) {
      encoded[key] = value;
    } else if (!clearableKeys || clearableKeys.has(key)) {
      encoded[key] = null;
    }
  }
  return encoded;
}

/**
 * Master-side merge helper for mediated intent patches. Applies non-null
 * entries and deletes keys whose value is `null` (or `undefined`) only when the
 * key is in `clearableKeys`. Non-clearable / protected keys ignore `null` and
 * `undefined` sentinels so they can never be cleared.
 */
export function applyIntentPatchWithNullClears<T extends object>(
  prev: T,
  patch: Record<string, unknown>,
  clearableKeys: ReadonlySet<string>,
): T {
  const next: Record<string, unknown> = {
    ...(prev as Record<string, unknown>),
  };
  for (const [key, value] of Object.entries(patch)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      continue;
    }
    if (value === null || value === undefined) {
      if (clearableKeys.has(key)) delete next[key];
    } else {
      next[key] = value;
    }
  }
  return next as T;
}

const TRANSIENT_INTENT_ERROR_CODES: ReadonlySet<string> = new Set([
  'aborted',
  'unavailable',
  'deadline-exceeded',
  'resource-exhausted',
  'network-request-failed',
  'failed-to-fetch',
  'etimedout',
  'econnreset',
  'econnrefused',
  'enotfound',
]);

const PERMANENT_INTENT_ERROR_CODES: ReadonlySet<string> = new Set([
  'permission-denied',
  'invalid-argument',
  'failed-precondition',
  'not-found',
  'already-exists',
  'unauthenticated',
  'out-of-range',
  'unimplemented',
  'data-loss',
  'room-document-too-large',
  'room-images-budget-exceeded',
]);

const TRANSIENT_NETWORK_ERROR_PATTERN =
  /network\s*(error|request\s*failed|failure|timeout)|failed to fetch|load failed|fetch failed|offline|err_network|socket hang up|econnreset|etimedout/i;

/**
 * Checks whether a combatant refId (`playerId:instanceId` or bare `instanceId`)
 * belongs to `playerId`'s team in `roomDoc`.
 */
export function isOwnedPokemonInRoomDoc(
  roomDoc: RoomDocument | null | undefined,
  playerId: string | null | undefined,
  refOrInstanceId: string | null | undefined,
): boolean {
  return isPokemonOwnedByPlayerInRoomDoc(roomDoc, playerId, refOrInstanceId);
}

/**
 * Filters a non-owned Pokémon patch down to the shared 33-field combat-safe set.
 */
export function filterBattleSafePokemonPatch(
  patch: Partial<PokemonInstance>,
): Partial<PokemonInstance> {
  const filtered: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (PLAYER_NON_OWNED_COMBAT_SAFE_KEY_SET.has(key)) {
      filtered[key] = value;
    }
  }
  return filtered as Partial<PokemonInstance>;
}

/**
 * Classifies caught errors during intent application into transient (retryable)
 * vs permanent errors.
 */
export function isTransientRoomIntentError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;

  if ('code' in err) {
    const rawCode = (err as { code?: unknown }).code;
    if (typeof rawCode === 'string' && rawCode.trim()) {
      const normalizedCode = rawCode
        .trim()
        .toLowerCase()
        .replace(/^(firestore|auth|functions|storage)\//, '');
      if (PERMANENT_INTENT_ERROR_CODES.has(normalizedCode)) {
        return false;
      }
      if (TRANSIENT_INTENT_ERROR_CODES.has(normalizedCode)) {
        return true;
      }
    }
  }

  const message =
    err instanceof Error
      ? err.message
      : 'message' in err && typeof (err as { message?: unknown }).message === 'string'
        ? (err as { message: string }).message
        : '';

  if (message && TRANSIENT_NETWORK_ERROR_PATTERN.test(message)) {
    return true;
  }

  return false;
}
