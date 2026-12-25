import { describe, expect, it, vi } from 'vitest';
import {
  MAP_PING_COOLDOWN_MS,
  createPingThrottleState,
  releasePingSlot,
  runThrottledPing,
  tryAcquirePingSlot,
} from './pingThrottleHelpers';

describe('pingThrottleHelpers', () => {
  it('allows the first ping immediately (leading-edge) and blocks rapid clicks within cooldown', () => {
    const state = createPingThrottleState();

    expect(tryAcquirePingSlot(state, 1000)).toBe(true);
    expect(state.inFlight).toBe(true);
    expect(state.lastSentAt).toBe(1000);

    // Finish first request immediately
    releasePingSlot(state);
    expect(state.inFlight).toBe(false);

    // Clicks inside the 750ms window are suppressed
    expect(tryAcquirePingSlot(state, 1001)).toBe(false);
    expect(tryAcquirePingSlot(state, 1000 + MAP_PING_COOLDOWN_MS - 1)).toBe(false);

    // Click at exact cooldown boundary is allowed
    expect(tryAcquirePingSlot(state, 1000 + MAP_PING_COOLDOWN_MS)).toBe(true);
    expect(state.inFlight).toBe(true);
    expect(state.lastSentAt).toBe(1000 + MAP_PING_COOLDOWN_MS);
  });

  it('prevents overlapping in-flight transactions even after cooldown elapses', async () => {
    const state = createPingThrottleState();
    let resolveFirst!: (ok: boolean) => void;
    const firstSend = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveFirst = resolve;
        }),
    );
    const secondSend = vi.fn(async () => true);

    const firstPromise = runThrottledPing(state, firstSend, 1000);
    expect(firstSend).toHaveBeenCalledTimes(1);

    // Even 5 seconds later, while the first request is still in-flight, a second click is ignored
    const overlapped = await runThrottledPing(
      state,
      secondSend,
      1000 + MAP_PING_COOLDOWN_MS * 10,
    );
    expect(overlapped).toEqual({ executed: false, ok: false });
    expect(secondSend).not.toHaveBeenCalled();

    resolveFirst(true);
    expect(await firstPromise).toEqual({ executed: true, ok: true });
    expect(state.inFlight).toBe(false);

    // Now that the first request settled and cooldown elapsed, the next click succeeds
    const afterSettle = await runThrottledPing(
      state,
      secondSend,
      1000 + MAP_PING_COOLDOWN_MS,
    );
    expect(afterSettle).toEqual({ executed: true, ok: true });
    expect(secondSend).toHaveBeenCalledTimes(1);
  });

  it('releases the in-flight flag when a ping returns false or rejects', async () => {
    const state = createPingThrottleState();

    const failed = await runThrottledPing(state, async () => false, 1000);
    expect(failed).toEqual({ executed: true, ok: false });
    expect(state.inFlight).toBe(false);

    // Still respects cooldown after a failed send
    expect(tryAcquirePingSlot(state, 1200)).toBe(false);

    // Rejecting send still clears inFlight via finally
    await expect(
      runThrottledPing(
        state,
        async () => {
          throw new Error('network error');
        },
        1000 + MAP_PING_COOLDOWN_MS,
      ),
    ).rejects.toThrow('network error');
    expect(state.inFlight).toBe(false);

    // Subsequent click after cooldown recovers cleanly
    const recovered = await runThrottledPing(
      state,
      async () => true,
      1000 + MAP_PING_COOLDOWN_MS * 2,
    );
    expect(recovered).toEqual({ executed: true, ok: true });
  });

  it('does not deadlock if the system clock moves backwards', () => {
    const state = createPingThrottleState();
    expect(tryAcquirePingSlot(state, 5000)).toBe(true);
    releasePingSlot(state);

    // Clock jumps backwards to 2000 -> allowed rather than blocking for 3+ seconds
    expect(tryAcquirePingSlot(state, 2000)).toBe(true);
    expect(state.lastSentAt).toBe(2000);
  });
});
