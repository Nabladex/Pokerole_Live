import { describe, expect, it, vi } from 'vitest';
import {
  OPTIMISTIC_POSITION_TTL_MS,
  abortTokenDrag,
  clearPendingPositionsOnSceneChange,
  getNextPendingExpiryDelayMs,
  prunePendingPositions,
  resolveDragRestorePosition,
  type PendingPositionsMap,
  type TokenCoord,
} from './optimisticPositionHelpers';

describe('optimisticPositionHelpers', () => {
  it('prunes converged tokens immediately while preserving reference identity for active moves', () => {
    const tokens: TokenCoord[] = [
      { id: 'tok_a', x: 50, y: 50 },
      { id: 'tok_b', x: 10, y: 20 },
    ];
    const pending: PendingPositionsMap = {
      tok_a: { x: 75, y: 80, ts: 1000 },
      tok_b: { x: 30, y: 40, ts: 1200 },
    };

    // Before convergence or expiry, returns exact same reference
    const unchanged = prunePendingPositions(pending, tokens, 1500);
    expect(unchanged).toBe(pending);

    // Once tok_a converges within 0.2 tolerance, it is pruned immediately
    const convergedTokens: TokenCoord[] = [
      { id: 'tok_a', x: 75.1, y: 79.9 },
      { id: 'tok_b', x: 10, y: 20 },
    ];
    const afterConverge = prunePendingPositions(pending, convergedTokens, 1500);
    expect(afterConverge).toEqual({
      tok_b: { x: 30, y: 40, ts: 1200 },
    });
  });

  it('prunes entries whose token was deleted remotely from scene.tokens', () => {
    const pending: PendingPositionsMap = {
      tok_deleted: { x: 60, y: 60, ts: 1000 },
      tok_kept: { x: 40, y: 40, ts: 1000 },
    };
    const tokens: TokenCoord[] = [{ id: 'tok_kept', x: 10, y: 10 }];

    const pruned = prunePendingPositions(pending, tokens, 1100);
    expect(pruned).toEqual({
      tok_kept: { x: 40, y: 40, ts: 1000 },
    });
  });

  it('rolls back failed optimistic moves at the exact 2500ms TTL and schedules staggered deadlines', () => {
    const tokens: TokenCoord[] = [
      { id: 'tok_1', x: 10, y: 10 },
      { id: 'tok_2', x: 20, y: 20 },
    ];
    let pending: PendingPositionsMap = {
      tok_1: { x: 60, y: 60, ts: 1000 },
      tok_2: { x: 70, y: 70, ts: 1600 },
    };

    // At t=1600, earliest deadline is tok_1 (1000 + 2500 = 3500 -> 1900ms remaining)
    expect(getNextPendingExpiryDelayMs(pending, 1600)).toBe(1900);

    // At t=3499, neither has expired yet
    expect(prunePendingPositions(pending, tokens, 3499)).toBe(pending);

    // At t=3500 (exact 2500ms mark for tok_1), tok_1 expires while tok_2 remains active
    pending = prunePendingPositions(pending, tokens, 1000 + OPTIMISTIC_POSITION_TTL_MS);
    expect(pending).toEqual({
      tok_2: { x: 70, y: 70, ts: 1600 },
    });

    // Next deadline is tok_2 (1600 + 2500 = 4100 -> 600ms remaining from t=3500)
    expect(getNextPendingExpiryDelayMs(pending, 3500)).toBe(600);

    // At t=4100, tok_2 expires too and no further timer is needed
    pending = prunePendingPositions(pending, tokens, 1600 + OPTIMISTIC_POSITION_TTL_MS);
    expect(pending).toEqual({});
    expect(getNextPendingExpiryDelayMs(pending, 4100)).toBeNull();
  });

  it('clears pending positions on scene change and keeps empty state reference stable', () => {
    const empty: PendingPositionsMap = {};
    expect(clearPendingPositionsOnSceneChange(empty)).toBe(empty);

    const populated: PendingPositionsMap = {
      tok_scene_a: { x: 45, y: 55, ts: 1000 },
    };
    expect(clearPendingPositionsOnSceneChange(populated)).toEqual({});
  });

  it('aborts drag on pointercancel by cancelling rAF, restoring DOM styles, and never calling onMoveToken', () => {
    const tokens: TokenCoord[] = [
      { id: 'tok_a', x: 15, y: 25 },
      { id: 'tok_b', x: 40, y: 50 },
    ];
    const pendingPositions: PendingPositionsMap = {
      tok_b: { x: 65, y: 75, ts: 2000 },
    };

    const onMoveToken = vi.fn();
    const cancelRaf = vi.fn();
    const applyDomPosition = vi.fn();
    const clearDragState = vi.fn();

    // Case 1: No pending optimistic move -> restores to authoritative token coordinates
    const restoredA = abortTokenDrag({
      tokenId: 'tok_a',
      pendingPositions,
      tokens,
      cancelRaf,
      applyDomPosition,
      clearDragState,
    });
    expect(restoredA).toEqual({ x: 15, y: 25 });
    expect(cancelRaf).toHaveBeenCalledTimes(1);
    expect(applyDomPosition).toHaveBeenCalledWith('tok_a', 15, 25);
    expect(clearDragState).toHaveBeenCalledTimes(1);
    expect(onMoveToken).not.toHaveBeenCalled();

    // Case 2: Unconfirmed prior optimistic move in flight -> restores to pendingPositions[id]
    applyDomPosition.mockClear();
    const restoredB = abortTokenDrag({
      tokenId: 'tok_b',
      pendingPositions,
      tokens,
      cancelRaf,
      applyDomPosition,
      clearDragState,
    });
    expect(restoredB).toEqual({ x: 65, y: 75 });
    expect(applyDomPosition).toHaveBeenCalledWith('tok_b', 65, 75);
    expect(onMoveToken).not.toHaveBeenCalled();

    // Case 3: Missing token -> safely skips DOM restoration while still clearing drag state
    applyDomPosition.mockClear();
    expect(resolveDragRestorePosition('tok_missing', pendingPositions, tokens)).toBeNull();
    const restoredMissing = abortTokenDrag({
      tokenId: 'tok_missing',
      pendingPositions,
      tokens,
      cancelRaf,
      applyDomPosition,
      clearDragState,
    });
    expect(restoredMissing).toBeNull();
    expect(applyDomPosition).not.toHaveBeenCalled();
  });
});
