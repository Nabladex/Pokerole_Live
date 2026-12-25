export const MAP_PING_COOLDOWN_MS = 750;

export interface PingThrottleState {
  lastSentAt: number | null;
  inFlight: boolean;
}

export interface ThrottledPingResult {
  executed: boolean;
  ok: boolean;
}

export function createPingThrottleState(): PingThrottleState {
  return {
    lastSentAt: null,
    inFlight: false,
  };
}

/**
 * Leading-edge cooldown and in-flight guard for map pings.
 * Returns true and acquires the slot if no ping is currently in flight
 * and the cooldown window since the last ping has elapsed.
 */
export function tryAcquirePingSlot(
  state: PingThrottleState,
  now: number = Date.now(),
  cooldownMs: number = MAP_PING_COOLDOWN_MS,
): boolean {
  if (state.inFlight) return false;
  if (
    state.lastSentAt !== null &&
    now >= state.lastSentAt &&
    now - state.lastSentAt < cooldownMs
  ) {
    return false;
  }
  state.inFlight = true;
  state.lastSentAt = now;
  return true;
}

export function releasePingSlot(state: PingThrottleState): void {
  state.inFlight = false;
}

export async function runThrottledPing(
  state: PingThrottleState,
  send: () => Promise<boolean>,
  now: number = Date.now(),
  cooldownMs: number = MAP_PING_COOLDOWN_MS,
): Promise<ThrottledPingResult> {
  if (!tryAcquirePingSlot(state, now, cooldownMs)) {
    return { executed: false, ok: false };
  }
  try {
    const ok = await send();
    return { executed: true, ok };
  } finally {
    releasePingSlot(state);
  }
}
