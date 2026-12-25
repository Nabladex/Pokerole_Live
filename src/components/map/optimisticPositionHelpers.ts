import type { MapToken } from '../../types';

export const OPTIMISTIC_POSITION_TTL_MS = 2500;
export const OPTIMISTIC_CONVERGENCE_EPSILON = 0.2;

export interface PendingPosition {
  x: number;
  y: number;
  ts: number;
}

export type PendingPositionsMap = Record<string, PendingPosition>;

export type TokenCoord = Pick<MapToken, 'id' | 'x' | 'y'>;

/**
 * Prunes optimistic token positions that have converged with authoritative scene tokens,
 * whose token no longer exists in the scene, or whose TTL has expired.
 * Returns `prev` by reference when nothing changes so React skips redundant renders.
 */
export function prunePendingPositions(
  prev: PendingPositionsMap,
  tokens: ReadonlyArray<TokenCoord>,
  now: number,
  ttlMs: number = OPTIMISTIC_POSITION_TTL_MS,
): PendingPositionsMap {
  const entries = Object.entries(prev);
  if (entries.length === 0) return prev;

  const tokenById = new Map<string, TokenCoord>();
  for (const tok of tokens) {
    tokenById.set(tok.id, tok);
  }

  let changed = false;
  const next: PendingPositionsMap = {};

  for (const [id, pending] of entries) {
    const tok = tokenById.get(id);
    const missing = !tok;
    const converged =
      Boolean(tok) &&
      Math.abs(tok!.x - pending.x) < OPTIMISTIC_CONVERGENCE_EPSILON &&
      Math.abs(tok!.y - pending.y) < OPTIMISTIC_CONVERGENCE_EPSILON;
    const expired = now - pending.ts >= ttlMs;

    if (!missing && !converged && !expired) {
      next[id] = pending;
    } else {
      changed = true;
    }
  }

  return changed ? next : prev;
}

/**
 * Computes the earliest remaining expiry delay (in ms) across all active pending moves,
 * or `null` when no pending moves remain.
 */
export function getNextPendingExpiryDelayMs(
  pending: PendingPositionsMap,
  now: number,
  ttlMs: number = OPTIMISTIC_POSITION_TTL_MS,
): number | null {
  let minDelay: number | null = null;
  for (const entry of Object.values(pending)) {
    const remaining = Math.max(0, ttlMs - (now - entry.ts));
    if (minDelay === null || remaining < minDelay) {
      minDelay = remaining;
    }
  }
  return minDelay;
}

/**
 * Clears all pending positions when switching scenes, preserving reference identity
 * if already empty.
 */
export function clearPendingPositionsOnSceneChange(
  prev: PendingPositionsMap,
): PendingPositionsMap {
  return Object.keys(prev).length === 0 ? prev : {};
}

/**
 * Resolves the pre-drag coordinates to restore when a drag is cancelled.
 * Prefers an in-flight optimistic position over the authoritative token coordinates
 * so cancelling a second drag does not jump back to an older server position.
 */
export function resolveDragRestorePosition(
  tokenId: string,
  pendingPositions: PendingPositionsMap,
  tokens: ReadonlyArray<TokenCoord>,
): { x: number; y: number } | null {
  const pending = pendingPositions[tokenId];
  if (pending) {
    return { x: pending.x, y: pending.y };
  }
  const token = tokens.find((t) => t.id === tokenId);
  return token ? { x: token.x, y: token.y } : null;
}

export interface AbortTokenDragParams {
  tokenId: string;
  pendingPositions: PendingPositionsMap;
  tokens: ReadonlyArray<TokenCoord>;
  cancelRaf: () => void;
  applyDomPosition: (tokenId: string, x: number, y: number) => void;
  clearDragState: () => void;
}

/**
 * Aborts an interrupted token drag (e.g. on `pointercancel`):
 * cancels any pending rAF, restores DOM styles to pre-drag coordinates,
 * and clears drag state without committing or invoking `onMoveToken`.
 */
export function abortTokenDrag({
  tokenId,
  pendingPositions,
  tokens,
  cancelRaf,
  applyDomPosition,
  clearDragState,
}: AbortTokenDragParams): { x: number; y: number } | null {
  cancelRaf();
  const restorePos = resolveDragRestorePosition(tokenId, pendingPositions, tokens);
  if (restorePos) {
    applyDomPosition(tokenId, restorePos.x, restorePos.y);
  }
  clearDragState();
  return restorePos;
}
