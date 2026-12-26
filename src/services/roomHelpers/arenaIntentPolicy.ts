import type { BattlefieldState, PokemonInstance } from '../../types';
import {
  PLAYER_NON_OWNED_COMBAT_SAFE_KEYS,
  type PlayerCombatValidationContext,
} from './combatValidation';
import type { RoomDocument } from './shared';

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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Checks whether a combatant refId (`playerId:instanceId` or bare `instanceId`)
 * belongs to `playerId`'s team in `roomDoc`.
 */
export function isOwnedPokemonInRoomDoc(
  roomDoc: RoomDocument | null | undefined,
  playerId: string | null | undefined,
  refOrInstanceId: string | null | undefined,
): boolean {
  if (!refOrInstanceId || !playerId) return false;
  const ownTeam = roomDoc?.players?.[playerId]?.team ?? [];
  if (refOrInstanceId.startsWith(`${playerId}:`)) {
    const instanceId = refOrInstanceId.slice(playerId.length + 1);
    return (
      Boolean(instanceId) && ownTeam.some((p) => p.instanceId === instanceId)
    );
  }
  if (!refOrInstanceId.includes(':')) {
    return ownTeam.some((p) => p.instanceId === refOrInstanceId);
  }
  return false;
}

/**
 * Validates that a side slot array (`allySideIds` / `foeSideIds`) keeps the same
 * length and only replaces Pokémon owned by `playerId` with other Pokémon owned
 * by `playerId`.
 */
export function isAllowedPlayerSideSwitchIds(
  roomDoc: RoomDocument | null | undefined,
  playerId: string | null | undefined,
  prevIds: readonly string[],
  nextIds: unknown,
): boolean {
  if (!Array.isArray(nextIds) || nextIds.length !== prevIds.length) {
    return false;
  }
  for (let i = 0; i < prevIds.length; i += 1) {
    const nextId = nextIds[i];
    if (typeof nextId !== 'string') return false;
    if (prevIds[i] === nextId) continue;
    if (
      !isOwnedPokemonInRoomDoc(roomDoc, playerId, prevIds[i]) ||
      !isOwnedPokemonInRoomDoc(roomDoc, playerId, nextId)
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Shared client + Master validation policy for player battlefield patches.
 *
 * Non-Master players may ONLY submit:
 * 1. Self-owned `allySideIds` / `foeSideIds` slot switches.
 * 2. Self-owned `attackerTransform` (with optional `transformsByRefId` where
 *    only the owned `attackerId` entry is modified).
 */
export function isAllowedPlayerBattlefieldPatchInRoomDoc(
  context: PlayerCombatValidationContext,
  patch: Partial<BattlefieldState> | null | undefined,
): boolean {
  if (context.role === 'master') return true;
  if (!isPlainObject(patch)) return false;

  const definedKeys = (
    Object.keys(patch) as (keyof BattlefieldState)[]
  ).filter((k) => patch[k] !== undefined);
  if (definedKeys.length === 0) return false;

  const arena = context.roomDoc?.arena;
  const currentBf = arena?.battlefield;

  // 1. Scoped self-switch slot updates (allySideIds / foeSideIds replacing own Pokémon)
  const isSideSwitchOnly = definedKeys.every(
    (k) => k === 'allySideIds' || k === 'foeSideIds',
  );
  if (isSideSwitchOnly) {
    if (
      patch.allySideIds !== undefined &&
      !isAllowedPlayerSideSwitchIds(
        context.roomDoc,
        context.playerId,
        currentBf?.allySideIds ?? [],
        patch.allySideIds,
      )
    ) {
      return false;
    }
    if (
      patch.foeSideIds !== undefined &&
      !isAllowedPlayerSideSwitchIds(
        context.roomDoc,
        context.playerId,
        currentBf?.foeSideIds ?? [],
        patch.foeSideIds,
      )
    ) {
      return false;
    }
    return true;
  }

  // 2. Scoped self-owned attackerTransform (and matching transformsByRefId entry) updates
  const isAttackerTransformOnly =
    definedKeys.includes('attackerTransform') &&
    definedKeys.every(
      (k) => k === 'attackerTransform' || k === 'transformsByRefId',
    );
  if (isAttackerTransformOnly) {
    const attackerId = arena?.attackerId ?? null;
    if (
      !attackerId ||
      !isOwnedPokemonInRoomDoc(context.roomDoc, context.playerId, attackerId)
    ) {
      return false;
    }
    if (patch.transformsByRefId !== undefined) {
      if (!isPlainObject(patch.transformsByRefId)) {
        return false;
      }
      const prevMap = currentBf?.transformsByRefId ?? {};
      const nextMap = patch.transformsByRefId;
      const allKeys = new Set([
        ...Object.keys(prevMap),
        ...Object.keys(nextMap),
      ]);
      for (const refKey of allKeys) {
        if (refKey === attackerId) continue;
        if (
          JSON.stringify(prevMap[refKey] ?? null) !==
          JSON.stringify(nextMap[refKey] ?? null)
        ) {
          return false;
        }
      }
    }
    return true;
  }

  return false;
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
