import type { PokemonInstance } from '../../types';
import {
  PLAYER_NON_OWNED_COMBAT_SAFE_KEYS,
  isAllowedPlayerBattlefieldPatchInRoomDoc,
  isAllowedPlayerSideSwitchIds,
  isPokemonOwnedByPlayerInRoomDoc,
} from './combatValidation';
import type { RoomDocument } from './shared';

export {
  isAllowedPlayerSideSwitchIds,
  isAllowedPlayerBattlefieldPatchInRoomDoc,
};

export const PLAYER_NON_OWNED_COMBAT_SAFE_KEY_SET: ReadonlySet<string> =
  new Set<string>(PLAYER_NON_OWNED_COMBAT_SAFE_KEYS);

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
