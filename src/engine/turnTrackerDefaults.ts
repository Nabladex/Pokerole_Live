import type { TurnTrackerState } from '../types/rules';

export function normalizeRound(round?: number): number {
  if (typeof round !== 'number' || !Number.isFinite(round)) return 1;
  return Math.max(1, Math.floor(round));
}

export function createDefaultTurnTracker(round = 1): TurnTrackerState {
  return {
    active: false,
    freeplayPaused: false,
    round: normalizeRound(round),
    activeTurnRefId: null,
    entries: [],
  };
}
