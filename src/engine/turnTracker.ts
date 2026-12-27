import type { Trainer } from '../types/entities';
import type {
  CombatantTurnEntry,
  CombatantTurnSide,
  PendingReactionPrompt,
  TurnTrackerState,
} from '../types/rules';
import { rollDie, rollInitiative } from './dice';
import { calculateTrainerDerivedStats } from './trainer';

export interface TurnTrackerCombatantInput {
  refId: string;
  ownerId?: string;
  displayName: string;
  side: CombatantTurnSide;
  baseInitiative: number;
  currentHp?: number;
  entityKind?: 'pokemon' | 'trainer';
  trainerId?: string;
}

export interface TurnTrackerSwitchInput {
  refId: string;
  ownerId?: string;
  displayName: string;
  side?: CombatantTurnSide;
  baseInitiative: number;
  currentHp?: number;
  initiativeDie?: number;
  initiativeTotal?: number;
}

export interface TurnTrackerUpsertInput extends TurnTrackerCombatantInput {
  initiativeDie?: number;
  initiativeTotal?: number;
}

export interface SwitchReplacementResult {
  tracker: TurnTrackerState;
  switchesUsedThisRound: number;
  overSwitchLimit: boolean;
}

export interface AdvanceTurnResult {
  tracker: TurnTrackerState;
  shouldEndRound: boolean;
  nextActiveRefId: string | null;
  autoSuggestedDefenderRefId: string | null;
}

export interface CanUserAdvanceTurnParams {
  isLive: boolean;
  uiRole: 'player' | 'master' | null;
  isRoomMaster: boolean;
  currentPlayerId: string | null;
  activeEntry: CombatantTurnEntry | null;
}

export const SOFT_MAX_ACTIONS_PER_ROUND = 5;
export const FREE_SWITCHES_PER_ROUND = 2;

function normalizeRound(round: number | undefined): number {
  if (typeof round !== 'number' || !Number.isFinite(round)) {
    return 1;
  }
  return Math.max(1, Math.floor(round));
}

import { createDefaultTurnTracker } from './turnTrackerDefaults';
export { createDefaultTurnTracker };

const DEFAULT_INITIATIVE_TIE_BREAK_MAX_ROUNDS = 10;

/**
 * Re-rolls Initiative tie-break dice for groups tied on both `initiativeTotal`
 * and `baseInitiative` (Corebook ITA v3.0 p. 56), assigning descending
 * `initiativeTieBreaker` ranks so UI sorting stays pure and deterministic.
 */
export function resolveInitiativeTies(
  entries: readonly CombatantTurnEntry[],
  options?: {
    rng?: () => number;
    maxRounds?: number;
  },
): CombatantTurnEntry[] {
  const maxRounds = Math.max(
    1,
    Math.floor(options?.maxRounds ?? DEFAULT_INITIATIVE_TIE_BREAK_MAX_ROUNDS),
  );
  const groupsByKey = new Map<string, number[]>();

  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (!entry || entry.awaitingNextRoundInitiative) continue;
    const key = `${entry.initiativeTotal}:${entry.baseInitiative}`;
    const existing = groupsByKey.get(key);
    if (existing) {
      existing.push(i);
    } else {
      groupsByKey.set(key, [i]);
    }
  }

  let hasAnyTie = false;
  for (const indices of groupsByKey.values()) {
    if (indices.length > 1) {
      hasAnyTie = true;
      break;
    }
  }
  if (!hasAnyTie) {
    return entries.map((entry) => ({ ...entry }));
  }

  const nextEntries = entries.map((entry) => ({ ...entry }));

  for (const indices of groupsByKey.values()) {
    if (indices.length <= 1) continue;

    let buckets: number[][] = [indices];
    for (let round = 0; round < maxRounds; round += 1) {
      let anyBucketSplitNeeded = false;
      const nextBuckets: number[][] = [];

      for (const bucket of buckets) {
        if (bucket.length <= 1) {
          nextBuckets.push(bucket);
          continue;
        }
        anyBucketSplitNeeded = true;
        const byDie = new Map<number, number[]>();
        for (const idx of bucket) {
          const die = rollDie(options?.rng);
          const list = byDie.get(die);
          if (list) {
            list.push(idx);
          } else {
            byDie.set(die, [idx]);
          }
        }
        const sortedDice = Array.from(byDie.keys()).sort((a, b) => b - a);
        for (const die of sortedDice) {
          nextBuckets.push(byDie.get(die)!);
        }
      }

      buckets = nextBuckets;
      if (!anyBucketSplitNeeded || buckets.every((b) => b.length <= 1)) {
        break;
      }
    }

    let rank = indices.length;
    for (const bucket of buckets) {
      for (const idx of bucket) {
        const current = nextEntries[idx];
        if (current) {
          nextEntries[idx] = {
            ...current,
            initiativeTieBreaker: rank,
          };
        }
      }
      rank -= bucket.length;
    }
  }

  return nextEntries;
}

function sanitizeBaseInitiative(value: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 0;
  }
  return Math.max(-99, Math.min(999, Math.trunc(value)));
}

function safeSortMetric(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export function sortTurnEntries(
  entries: readonly CombatantTurnEntry[],
  options?: { trickRoomActive?: boolean },
): CombatantTurnEntry[] {
  const trickRoom = Boolean(options?.trickRoomActive);
  return [...entries].sort((a, b) => {
    // Corebook v3.0 ITA [p. 56]: mid-round switch-ins awaiting next-round Initiative
    // always sort after active combatants, even when Trick Room reverses Initiative.
    const aAwaiting = Boolean(a.awaitingNextRoundInitiative);
    const bAwaiting = Boolean(b.awaitingNextRoundInitiative);
    if (aAwaiting !== bAwaiting) {
      return aAwaiting ? 1 : -1;
    }

    const aDelayed = Boolean(a.delayed) && !a.turnCompleted;
    const bDelayed = Boolean(b.delayed) && !b.turnCompleted;
    if (aDelayed !== bDelayed) {
      return aDelayed ? 1 : -1;
    }

    const aInitTotal = safeSortMetric(a.initiativeTotal);
    const bInitTotal = safeSortMetric(b.initiativeTotal);
    if (aInitTotal !== bInitTotal) {
      return trickRoom ? aInitTotal - bInitTotal : bInitTotal - aInitTotal;
    }

    const aBaseInit = safeSortMetric(a.baseInitiative);
    const bBaseInit = safeSortMetric(b.baseInitiative);
    if (aBaseInit !== bBaseInit) {
      return trickRoom ? aBaseInit - bBaseInit : bBaseInit - aBaseInit;
    }

    const aTieBreaker = safeSortMetric(a.initiativeTieBreaker);
    const bTieBreaker = safeSortMetric(b.initiativeTieBreaker);
    if (aTieBreaker !== bTieBreaker) {
      return bTieBreaker - aTieBreaker;
    }

    return a.refId.localeCompare(b.refId);
  });
}

export function rollTurnTrackerInitiatives(
  combatants: readonly TurnTrackerCombatantInput[],
  options?: {
    round?: number;
    trickRoomActive?: boolean;
    rng?: () => number;
  },
): TurnTrackerState {
  const hpByRefId: Record<string, number> = {};
  const entries: CombatantTurnEntry[] = combatants.map((combatant) => {
    hpByRefId[combatant.refId] = combatant.currentHp ?? 1;
    const roll = rollInitiative(combatant.baseInitiative, options?.rng);
    return {
      refId: combatant.refId,
      ...(combatant.ownerId !== undefined ? { ownerId: combatant.ownerId } : {}),
      displayName: combatant.displayName,
      side: combatant.side,
      baseInitiative: combatant.baseInitiative,
      initiativeDie: roll.die,
      initiativeTotal: roll.total,
      actionsUsed: 0,
      switchesUsedThisRound: 0,
      turnCompleted: false,
      delayed: false,
      ...(combatant.entityKind !== undefined
        ? { entityKind: combatant.entityKind }
        : {}),
      ...(combatant.trainerId !== undefined
        ? { trainerId: combatant.trainerId }
        : {}),
    };
  });

  const tieResolved = resolveInitiativeTies(entries, {
    rng: options?.rng,
  });
  const sorted = sortTurnEntries(tieResolved, {
    trickRoomActive: options?.trickRoomActive,
  });
  const firstAlive = sorted.find((entry) => (hpByRefId[entry.refId] ?? 0) > 0);

  return {
    active: sorted.length > 0,
    freeplayPaused: false,
    round: normalizeRound(options?.round),
    activeTurnRefId: firstAlive ? firstAlive.refId : null,
    entries: sorted,
  };
}

export function getNextActionNumberForEntry(
  entry: Pick<CombatantTurnEntry, 'actionsUsed'>,
): number {
  return Math.max(1, entry.actionsUsed + 1);
}

export function isOverRoundActionLimit(
  entry: Pick<CombatantTurnEntry, 'actionsUsed'>,
): boolean {
  return entry.actionsUsed >= SOFT_MAX_ACTIONS_PER_ROUND;
}

export function isOverRoundSwitchLimit(
  entry: Pick<CombatantTurnEntry, 'switchesUsedThisRound'>,
): boolean {
  return (entry.switchesUsedThisRound ?? 0) > FREE_SWITCHES_PER_ROUND;
}

export function recordCombatantAction(
  tracker: TurnTrackerState,
  refId: string,
  count = 1,
): TurnTrackerState {
  if (!Number.isFinite(count)) return tracker;
  const increment = Math.max(0, Math.floor(count));
  if (increment === 0) return tracker;

  let changed = false;
  const entries = tracker.entries.map((entry) => {
    if (entry.refId !== refId) return entry;
    changed = true;
    const currentActions = Number.isFinite(entry.actionsUsed) ? entry.actionsUsed : 0;
    return {
      ...entry,
      actionsUsed: Math.max(0, currentActions + increment),
    };
  });

  return changed ? { ...tracker, entries } : tracker;
}

export function adjustCombatantActions(
  tracker: TurnTrackerState,
  refId: string,
  delta: number,
): TurnTrackerState {
  if (!Number.isFinite(delta)) return tracker;
  const step = Math.trunc(delta);
  if (step === 0) return tracker;

  let changed = false;
  const entries = tracker.entries.map((entry) => {
    if (entry.refId !== refId) return entry;
    changed = true;
    const currentActions = Number.isFinite(entry.actionsUsed) ? entry.actionsUsed : 0;
    return {
      ...entry,
      actionsUsed: Math.max(0, currentActions + step),
    };
  });

  return changed ? { ...tracker, entries } : tracker;
}

export function replaceCombatantOnSwitch(
  tracker: TurnTrackerState,
  oldRefId: string,
  replacement: TurnTrackerSwitchInput,
  options: {
    isPivot: boolean;
    trickRoomActive?: boolean;
    hpByRefId?: Record<string, number>;
    rng?: () => number;
  },
): SwitchReplacementResult {
  const oldIndex = tracker.entries.findIndex((entry) => entry.refId === oldRefId);
  const oldEntry = oldIndex >= 0 ? tracker.entries[oldIndex] : undefined;
  if (!oldEntry) {
    return {
      tracker,
      switchesUsedThisRound: 0,
      overSwitchLimit: false,
    };
  }
  const isEntryAlive = (entryRefId: string, fallbackHp?: number): boolean => {
    if (options.hpByRefId && entryRefId in options.hpByRefId) {
      return (options.hpByRefId[entryRefId] ?? 0) > 0;
    }
    if (fallbackHp !== undefined && Number.isFinite(fallbackHp)) {
      return fallbackHp > 0;
    }
    return true;
  };
  const replacementAlive = isEntryAlive(replacement.refId, replacement.currentHp);
  const safeReplacementBaseInitiative = sanitizeBaseInitiative(
    replacement.baseInitiative,
  );

  if (options.isPivot) {
    const updatedEntry: CombatantTurnEntry = {
      ...oldEntry,
      refId: replacement.refId,
      ...(replacement.ownerId !== undefined
        ? { ownerId: replacement.ownerId }
        : oldEntry.ownerId !== undefined
          ? { ownerId: oldEntry.ownerId }
          : {}),
      displayName: replacement.displayName,
      side: replacement.side ?? oldEntry.side,
      baseInitiative: safeReplacementBaseInitiative,
      initiativeDie: oldEntry.initiativeDie,
      initiativeTotal: oldEntry.initiativeTotal,
      actionsUsed: oldEntry.actionsUsed,
    };

    const entries = tracker.entries.map((entry, idx) =>
      idx === oldIndex ? updatedEntry : entry,
    );

    let nextActiveTurnRefId = tracker.activeTurnRefId;
    if (tracker.activeTurnRefId === oldRefId) {
      if (!updatedEntry.turnCompleted && replacementAlive) {
        nextActiveTurnRefId = replacement.refId;
      } else {
        const nextEligible = entries.find(
          (entry) =>
            !entry.turnCompleted &&
            isEntryAlive(
              entry.refId,
              entry.refId === replacement.refId ? replacement.currentHp : undefined,
            ),
        );
        nextActiveTurnRefId = nextEligible ? nextEligible.refId : null;
      }
    }

    return {
      tracker: {
        ...tracker,
        activeTurnRefId: nextActiveTurnRefId,
        entries,
      },
      switchesUsedThisRound: oldEntry.switchesUsedThisRound ?? 0,
      overSwitchLimit: isOverRoundSwitchLimit(oldEntry),
    };
  }

  const switchesUsedThisRound = (oldEntry.switchesUsedThisRound ?? 0) + 1;

  // Corebook ITA v3.0 [p. 69]: A Pokémon switched in mid-round (non-pivot)
  // cannot act in the current round and rolls Initiative at the start of the next round.
  const updatedEntry: CombatantTurnEntry = {
    refId: replacement.refId,
    ...(replacement.ownerId !== undefined
      ? { ownerId: replacement.ownerId }
      : oldEntry.ownerId !== undefined
        ? { ownerId: oldEntry.ownerId }
        : {}),
    displayName: replacement.displayName,
    side: replacement.side ?? oldEntry.side,
    baseInitiative: safeReplacementBaseInitiative,
    initiativeDie: 0,
    initiativeTotal: 0,
    actionsUsed: 0,
    switchesUsedThisRound,
    turnCompleted: true,
    awaitingNextRoundInitiative: true,
    delayed: false,
  };

  const replacedEntries = tracker.entries.map((entry, idx) =>
    idx === oldIndex ? updatedEntry : entry,
  );
  const sortedEntries = sortTurnEntries(replacedEntries, {
    trickRoomActive: options.trickRoomActive,
  });

  let nextActiveTurnRefId = tracker.activeTurnRefId;
  if (tracker.activeTurnRefId === oldRefId) {
    const nextEligible = sortedEntries.find(
      (entry) =>
        !entry.turnCompleted &&
        !entry.awaitingNextRoundInitiative &&
        isEntryAlive(
          entry.refId,
          entry.refId === replacement.refId ? replacement.currentHp : undefined,
        ),
    );
    nextActiveTurnRefId = nextEligible ? nextEligible.refId : null;
  }

  return {
    tracker: {
      ...tracker,
      activeTurnRefId: nextActiveTurnRefId,
      entries: sortedEntries,
    },
    switchesUsedThisRound,
    overSwitchLimit: switchesUsedThisRound > FREE_SWITCHES_PER_ROUND,
  };
}

export function upsertCombatantInTracker(
  tracker: TurnTrackerState,
  combatant: TurnTrackerUpsertInput,
  options?: {
    trickRoomActive?: boolean;
    hpByRefId?: Record<string, number>;
    rng?: () => number;
  },
): TurnTrackerState {
  const existingIndex = tracker.entries.findIndex(
    (entry) => entry.refId === combatant.refId,
  );

  const existing =
    existingIndex !== -1 ? tracker.entries[existingIndex] : undefined;
  let nextEntries: CombatantTurnEntry[];
  if (existing) {
    const nextDie = combatant.initiativeDie ?? existing.initiativeDie;
    const nextTotal =
      combatant.initiativeTotal !== undefined
        ? combatant.initiativeTotal
        : combatant.baseInitiative !== existing.baseInitiative ||
            combatant.initiativeDie !== undefined
          ? combatant.baseInitiative + nextDie
          : existing.initiativeTotal;
    const updated: CombatantTurnEntry = {
      ...existing,
      ...(combatant.ownerId !== undefined ? { ownerId: combatant.ownerId } : {}),
      displayName: combatant.displayName,
      side: combatant.side,
      baseInitiative: combatant.baseInitiative,
      initiativeDie: nextDie,
      initiativeTotal: nextTotal,
      ...(combatant.entityKind !== undefined
        ? { entityKind: combatant.entityKind }
        : {}),
      ...(combatant.trainerId !== undefined
        ? { trainerId: combatant.trainerId }
        : {}),
    };
    nextEntries = tracker.entries.map((entry, idx) =>
      idx === existingIndex ? updated : entry,
    );
  } else {
    const rolled =
      combatant.initiativeDie !== undefined &&
      combatant.initiativeTotal !== undefined
        ? {
            die: combatant.initiativeDie,
            total: combatant.initiativeTotal,
          }
        : rollInitiative(combatant.baseInitiative, options?.rng);

    const created: CombatantTurnEntry = {
      refId: combatant.refId,
      ...(combatant.ownerId !== undefined ? { ownerId: combatant.ownerId } : {}),
      displayName: combatant.displayName,
      side: combatant.side,
      baseInitiative: combatant.baseInitiative,
      initiativeDie: rolled.die,
      initiativeTotal: rolled.total,
      actionsUsed: 0,
      switchesUsedThisRound: 0,
      turnCompleted: false,
      delayed: false,
      ...(combatant.entityKind !== undefined
        ? { entityKind: combatant.entityKind }
        : {}),
      ...(combatant.trainerId !== undefined
        ? { trainerId: combatant.trainerId }
        : {}),
    };
    nextEntries = [...tracker.entries, created];
  }

  const sorted = sortTurnEntries(nextEntries, {
    trickRoomActive: options?.trickRoomActive,
  });

  const targetEntry = sorted.find((entry) => entry.refId === combatant.refId);
  const targetHp =
    options?.hpByRefId && combatant.refId in options.hpByRefId
      ? (options.hpByRefId[combatant.refId] ?? 0)
      : (combatant.currentHp ?? 1);
  const canActivateUpserted = Boolean(
    targetEntry && !targetEntry.turnCompleted && targetHp > 0,
  );
  const nextActiveTurnRefId =
    tracker.active && tracker.activeTurnRefId === null
      ? canActivateUpserted
        ? combatant.refId
        : null
      : tracker.activeTurnRefId;

  return {
    ...tracker,
    activeTurnRefId: nextActiveTurnRefId,
    entries: sorted,
  };
}

export function removeCombatantFromTracker(
  tracker: TurnTrackerState,
  refId: string,
  hpByRefId?: Record<string, number>,
  options?: { trickRoomActive?: boolean },
): TurnTrackerState {
  const remaining = tracker.entries.filter((entry) => entry.refId !== refId);
  if (remaining.length === tracker.entries.length) {
    return tracker;
  }

  const sorted = sortTurnEntries(remaining, {
    trickRoomActive: options?.trickRoomActive,
  });

  let nextActiveTurnRefId = tracker.activeTurnRefId;
  if (tracker.activeTurnRefId === refId) {
    const nextAlive = sorted.find(
      (entry) =>
        !entry.turnCompleted &&
        (hpByRefId ? (hpByRefId[entry.refId] ?? 0) > 0 : true),
    );
    nextActiveTurnRefId = nextAlive ? nextAlive.refId : null;
  }

  return {
    ...tracker,
    activeTurnRefId: nextActiveTurnRefId,
    entries: sorted,
  };
}

export function delayActiveTurn(
  tracker: TurnTrackerState,
  refId: string,
  hpByRefId: Record<string, number>,
  trickRoomActive = false,
): TurnTrackerState {
  if (tracker.activeTurnRefId !== refId) return tracker;
  const targetExists = tracker.entries.some((entry) => entry.refId === refId);
  if (!targetExists) return tracker;

  const updatedEntries = tracker.entries.map((entry) => {
    if (entry.refId !== refId || entry.turnCompleted) return entry;
    return {
      ...entry,
      delayed: true,
    };
  });

  const sorted = sortTurnEntries(updatedEntries, { trickRoomActive });
  const nextActive = sorted.find(
    (entry) => !entry.turnCompleted && (hpByRefId[entry.refId] ?? 0) > 0,
  );

  return {
    ...tracker,
    activeTurnRefId: nextActive ? nextActive.refId : null,
    entries: sorted,
  };
}

export function jumpToCombatantTurn(
  tracker: TurnTrackerState,
  targetRefId: string,
): TurnTrackerState {
  const targetExists = tracker.entries.some(
    (entry) => entry.refId === targetRefId,
  );
  if (!targetExists) return tracker;

  const entries = tracker.entries.map((entry) => {
    if (entry.refId !== targetRefId) return entry;
    return {
      ...entry,
      turnCompleted: false,
      delayed: false,
      awaitingNextRoundInitiative: false,
    };
  });

  return {
    ...tracker,
    activeTurnRefId: targetRefId,
    entries,
  };
}

export function advanceTurn(
  tracker: TurnTrackerState,
  hpByRefId: Record<string, number>,
  options?: { trickRoomActive?: boolean },
): AdvanceTurnResult {
  const updatedEntries = tracker.entries.map((entry) => {
    if (entry.refId !== tracker.activeTurnRefId) return entry;
    return {
      ...entry,
      turnCompleted: true,
      delayed: false,
    };
  });

  const sortedEntries = sortTurnEntries(updatedEntries, {
    trickRoomActive: options?.trickRoomActive,
  });

  const nextEntry = sortedEntries.find(
    (entry) => !entry.turnCompleted && (hpByRefId[entry.refId] ?? 0) > 0,
  );

  if (!nextEntry) {
    return {
      tracker: {
        ...tracker,
        activeTurnRefId: null,
        entries: sortedEntries,
      },
      shouldEndRound: true,
      nextActiveRefId: null,
      autoSuggestedDefenderRefId: null,
    };
  }

  const otherSide: CombatantTurnSide =
    nextEntry.side === 'players' ? 'foes' : 'players';
  const aliveOpponents = sortedEntries.filter(
    (entry) =>
      entry.side === otherSide &&
      entry.entityKind !== 'trainer' &&
      (hpByRefId[entry.refId] ?? 0) > 0,
  );
  const autoSuggestedDefenderRefId =
    aliveOpponents.length === 1 ? (aliveOpponents[0]?.refId ?? null) : null;

  return {
    tracker: {
      ...tracker,
      activeTurnRefId: nextEntry.refId,
      entries: sortedEntries,
    },
    shouldEndRound: false,
    nextActiveRefId: nextEntry.refId,
    autoSuggestedDefenderRefId,
  };
}

export function startNextRoundInTracker(
  tracker: TurnTrackerState,
  hpByRefId: Record<string, number>,
  options?: { nextRound?: number; trickRoomActive?: boolean; rng?: () => number },
): TurnTrackerState {
  const resetEntries = tracker.entries.map((entry) => {
    if (entry.awaitingNextRoundInitiative) {
      const rolled = rollInitiative(entry.baseInitiative, options?.rng);
      return {
        ...entry,
        initiativeDie: rolled.die,
        initiativeTotal: rolled.total,
        awaitingNextRoundInitiative: false,
        actionsUsed: 0,
        switchesUsedThisRound: 0,
        turnCompleted: false,
        delayed: false,
      };
    }
    return {
      ...entry,
      actionsUsed: 0,
      switchesUsedThisRound: 0,
      turnCompleted: false,
      delayed: false,
    };
  });

  const tieResolved = resolveInitiativeTies(resetEntries, {
    rng: options?.rng,
  });
  const sortedEntries = sortTurnEntries(tieResolved, {
    trickRoomActive: options?.trickRoomActive,
  });
  const firstAlive = sortedEntries.find(
    (entry) => (hpByRefId[entry.refId] ?? 0) > 0,
  );

  return {
    ...tracker,
    round: normalizeRound(options?.nextRound ?? tracker.round + 1),
    activeTurnRefId: firstAlive ? firstAlive.refId : null,
    entries: sortedEntries,
  };
}

export function canUserAdvanceTurn(params: CanUserAdvanceTurnParams): boolean {
  if (!params.isLive) return true;
  if (params.uiRole === 'master' || params.isRoomMaster) return true;
  if (!params.activeEntry || !params.currentPlayerId) return false;
  return params.activeEntry.ownerId === params.currentPlayerId;
}

export interface CreateTrainerTurnEntryOptions {
  refId?: string;
  ownerId?: string;
  trainerId?: string;
  side?: CombatantTurnSide;
  displayName?: string;
  rng?: () => number;
}

/**
 * Creates a TurnTracker entry for a Trainer using the canonical Corebook 3.0
 * `calculateTrainerDerivedStats(trainer).baseInitiative` (effDex + Allerta + flatStatBonus) + 1d6.
 */
export function createTrainerTurnEntry(
  trainer: Partial<Trainer> & Pick<Trainer, 'name'>,
  options?: CreateTrainerTurnEntryOptions,
): CombatantTurnEntry {
  const trainerId = options?.trainerId ?? options?.ownerId ?? trainer.name;
  const refId = options?.refId ?? `trainer:${trainerId}`;
  const baseInitiative = Math.max(
    0,
    calculateTrainerDerivedStats(trainer as Trainer).baseInitiative,
  );
  const roll = rollInitiative(baseInitiative, options?.rng);

  return {
    refId,
    ...(options?.ownerId !== undefined ? { ownerId: options.ownerId } : {}),
    displayName: options?.displayName ?? trainer.name,
    side: options?.side ?? 'players',
    baseInitiative,
    initiativeDie: roll.die,
    initiativeTotal: roll.total,
    actionsUsed: 0,
    switchesUsedThisRound: 0,
    turnCompleted: false,
    delayed: false,
    entityKind: 'trainer',
    trainerId,
  };
}

export interface CanRespondToPendingReactionInput {
  prompt: PendingReactionPrompt;
  isLive: boolean;
  isMaster: boolean;
  localPlayerId?: string | null;
  isDefenderNpcOrWild?: boolean;
  defenderOwnerName?: string | null;
}

export interface PendingReactionPermission {
  canRespond: boolean;
  isPrimaryResponder: boolean;
  isMasterOverride: boolean;
  waitingForLabel: string;
}

export function isMasterControlledActor(
  ownerId: string | undefined,
  refId: string | undefined,
  isNpcOrWildFlag?: boolean,
): boolean {
  const normalizedOwner = ownerId?.trim() ?? '';
  if (isNpcOrWildFlag === true) return true;
  if (!normalizedOwner || normalizedOwner === 'wild' || normalizedOwner === 'npc') {
    return true;
  }
  if (
    refId &&
    (refId.startsWith('wild:') ||
      refId.startsWith('npc:') ||
      refId.startsWith('foe:'))
  ) {
    return true;
  }
  return false;
}

/**
 * Helper puro autorevole per determinare chi può rispondere a una
 * PendingReactionPrompt in modalità Locale e Live.
 */
export function canUserRespondToPendingReaction(
  input: CanRespondToPendingReactionInput,
): PendingReactionPermission {
  const { prompt, isLive, isMaster, localPlayerId, isDefenderNpcOrWild, defenderOwnerName } =
    input;

  if (prompt.status !== 'pending') {
    return {
      canRespond: false,
      isPrimaryResponder: false,
      isMasterOverride: false,
      waitingForLabel: '',
    };
  }

  if (!isLive) {
    return {
      canRespond: true,
      isPrimaryResponder: true,
      isMasterOverride: false,
      waitingForLabel: '',
    };
  }

  const defenderIsMasterOwned = isMasterControlledActor(
    prompt.defenderOwnerId,
    prompt.defenderRefId,
    isDefenderNpcOrWild,
  );

  if (defenderIsMasterOwned) {
    if (isMaster) {
      return {
        canRespond: true,
        isPrimaryResponder: true,
        isMasterOverride: false,
        waitingForLabel: 'Master',
      };
    }
    return {
      canRespond: false,
      isPrimaryResponder: false,
      isMasterOverride: false,
      waitingForLabel: 'Master',
    };
  }

  const ownerId = prompt.defenderOwnerId!.trim();
  if (localPlayerId && localPlayerId === ownerId) {
    return {
      canRespond: true,
      isPrimaryResponder: true,
      isMasterOverride: false,
      waitingForLabel: '',
    };
  }

  const label = defenderOwnerName?.trim() || 'Difensore';
  if (isMaster) {
    return {
      canRespond: true,
      isPrimaryResponder: false,
      isMasterOverride: true,
      waitingForLabel: label,
    };
  }

  return {
    canRespond: false,
    isPrimaryResponder: false,
    isMasterOverride: false,
    waitingForLabel: label,
  };
}

export type ArenaTurnBannerPhase =
  | 'no_combatants'
  | 'initiative_needed'
  | 'paused'
  | 'reaction_pending'
  | 'resolve_hit'
  | 'blocking_status'
  | 'end_round'
  | 'active_turn';

export type ArenaTurnBannerTone =
  | 'idle'
  | 'action_you'
  | 'reaction_you'
  | 'waiting'
  | 'paused'
  | 'warning'
  | 'round_end';

export interface ResolveArenaTurnBannerInput {
  combatantCount: number;
  turnTracker: TurnTrackerState;
  isLive: boolean;
  isMaster: boolean;
  localPlayerId?: string | null;
  pendingReaction?: PendingReactionPrompt | null;
  pendingReactions?: readonly PendingReactionPrompt[];
  resolveOwnerName?: (ownerId?: string, refId?: string) => string | null;
  isDefenderNpcOrWild?: (prompt: PendingReactionPrompt) => boolean;
  accuracyHit?: boolean;
  hitResolved?: boolean;
  attackerRefId?: string | null;
  attackerOwnerId?: string | null;
  blockingStatusLabel?: string | null;
  shouldEndRound?: boolean;
  currentAttackerRefId?: string | null;
}

export interface ArenaTurnBannerState {
  phase: ArenaTurnBannerPhase;
  tone: ArenaTurnBannerTone;
  actionRequiredByMe: boolean;
  masterCanOverride: boolean;
  headlineIt: string;
  subtextIt: string;
  actorRefId: string | null;
  actorName: string | null;
  ownerLabel: string;
  actionsUsed: number;
  maxActions: number;
  /** @deprecated Legacy v2 dice penalty field kept for backward compatibility; use `nextActionRequiredSuccesses` (Corebook v3.0). */
  actionPenaltyDice: number;
  nextActionRequiredSuccesses: number;
  needsAttackerSync: boolean;
  isMyControlledActor: boolean;
  primaryReactionPromptId: string | null;
}

function collectPendingReactions(
  pendingReaction?: PendingReactionPrompt | null,
  pendingReactions?: readonly PendingReactionPrompt[],
): PendingReactionPrompt[] {
  const seen = new Set<string>();
  const out: PendingReactionPrompt[] = [];
  const push = (prompt?: PendingReactionPrompt | null) => {
    if (!prompt || prompt.status !== 'pending' || seen.has(prompt.id)) return;
    seen.add(prompt.id);
    out.push(prompt);
  };
  if (pendingReactions) {
    for (const pr of pendingReactions) push(pr);
  }
  push(pendingReaction);
  return out;
}

/**
 * Helper puro unificato per il banner "Regia Turno — A chi tocca adesso?"
 * condiviso tra PlayerArenaView e ArenaTab.
 */
export function resolveArenaTurnBannerState(
  input: ResolveArenaTurnBannerInput,
): ArenaTurnBannerState {
  const {
    combatantCount,
    turnTracker,
    isLive,
    isMaster,
    localPlayerId,
    resolveOwnerName,
    isDefenderNpcOrWild,
    accuracyHit,
    hitResolved,
    attackerRefId,
    attackerOwnerId,
    blockingStatusLabel,
    shouldEndRound,
    currentAttackerRefId,
  } = input;

  const activeEntry =
    turnTracker.active && turnTracker.activeTurnRefId
      ? (turnTracker.entries.find((e) => e.refId === turnTracker.activeTurnRefId) ?? null)
      : null;

  const activeOwnerLabel = activeEntry
    ? (resolveOwnerName?.(activeEntry.ownerId, activeEntry.refId)?.trim() ||
      (isMasterControlledActor(activeEntry.ownerId, activeEntry.refId)
        ? 'Master'
        : 'Giocatore'))
    : '';

  const isActiveActorControlledByMe = activeEntry
    ? !isLive
      ? true
      : isMaster
        ? isMasterControlledActor(activeEntry.ownerId, activeEntry.refId) ||
          Boolean(localPlayerId && activeEntry.ownerId === localPlayerId)
        : Boolean(localPlayerId && activeEntry.ownerId === localPlayerId)
    : false;

  const actionsUsed = activeEntry?.actionsUsed ?? 0;
  const maxActions = SOFT_MAX_ACTIONS_PER_ROUND;
  const safeActionsUsed = Number.isFinite(actionsUsed)
    ? Math.max(0, Math.floor(actionsUsed))
    : 0;
  const actionPenaltyDice = safeActionsUsed;
  const nextActionRequiredSuccesses = Math.min(
    SOFT_MAX_ACTIONS_PER_ROUND,
    Math.max(1, safeActionsUsed + 1),
  );
  const needsAttackerSync = Boolean(
    activeEntry &&
      currentAttackerRefId &&
      activeEntry.refId !== currentAttackerRefId &&
      activeEntry.entityKind !== 'trainer',
  );

  const baseState: Omit<
    ArenaTurnBannerState,
    'phase' | 'tone' | 'actionRequiredByMe' | 'masterCanOverride' | 'headlineIt' | 'subtextIt'
  > = {
    actorRefId: activeEntry?.refId ?? null,
    actorName: activeEntry?.displayName ?? null,
    ownerLabel: activeOwnerLabel,
    actionsUsed,
    maxActions,
    actionPenaltyDice,
    nextActionRequiredSuccesses,
    needsAttackerSync,
    isMyControlledActor: isActiveActorControlledByMe,
    primaryReactionPromptId: null,
  };

  // 1. Nessun combattente schierato
  if (combatantCount <= 0) {
    return {
      ...baseState,
      phase: 'no_combatants',
      tone: 'idle',
      actionRequiredByMe: false,
      masterCanOverride: false,
      headlineIt: 'Nessun combattente in Arena',
      subtextIt: isMaster || !isLive
        ? 'Schiera almeno un Pokémon o PNG per iniziare lo scontro.'
        : 'In attesa che il Master schieri i combattenti in Arena.',
    };
  }

  // 2. Combattenti presenti ma iniziativa non avviata
  if (!turnTracker.active) {
    const canStart = !isLive || isMaster;
    return {
      ...baseState,
      phase: 'initiative_needed',
      tone: canStart ? 'action_you' : 'waiting',
      actionRequiredByMe: canStart,
      masterCanOverride: false,
      headlineIt: canStart
        ? "Avvia i turni tirando l'Iniziativa"
        : 'In attesa che il Master avvii i turni',
      subtextIt: canStart
        ? 'Tutti i combattenti schierati verranno ordinati per Iniziativa.'
        : 'I turni inizieranno appena il Master tirerà l’Iniziativa.',
    };
  }

  // 3. Pausa Roleplay attiva
  if (turnTracker.freeplayPaused) {
    return {
      ...baseState,
      phase: 'paused',
      tone: 'paused',
      actionRequiredByMe: false,
      masterCanOverride: isMaster && isLive,
      headlineIt: 'Pausa Roleplay attiva',
      subtextIt: isMaster || !isLive
        ? 'I turni sono sospesi: riprendi lo scontro quando sei pronto.'
        : 'Il Master ha messo in pausa i turni per la fase narrativa.',
    };
  }

  // 4. Una o più reazioni pendenti
  const pendingList = collectPendingReactions(
    input.pendingReaction,
    input.pendingReactions,
  );
  if (pendingList.length > 0) {
    const evaluated = pendingList.map((prompt) => ({
      prompt,
      permission: canUserRespondToPendingReaction({
        prompt,
        isLive,
        isMaster,
        localPlayerId,
        isDefenderNpcOrWild: isDefenderNpcOrWild?.(prompt),
        defenderOwnerName: resolveOwnerName?.(prompt.defenderOwnerId, prompt.defenderRefId),
      }),
    }));

    const primary = evaluated.find((e) => e.permission.isPrimaryResponder);
    if (primary) {
      return {
        ...baseState,
        actorRefId: primary.prompt.defenderRefId,
        actorName: primary.prompt.defenderName,
        ownerLabel: primary.permission.waitingForLabel || activeOwnerLabel,
        primaryReactionPromptId: primary.prompt.id,
        phase: 'reaction_pending',
        tone: 'reaction_you',
        actionRequiredByMe: true,
        masterCanOverride: false,
        headlineIt: `🛡️ TOCCA A TE! Reagisci a ${primary.prompt.moveName} di ${primary.prompt.attackerName}`,
        subtextIt: `${primary.prompt.defenderName} deve scegliere: Schiva, Contrasta o Incassa.`,
      };
    }

    const overrideCandidate = evaluated.find((e) => e.permission.isMasterOverride);
    if (isMaster && overrideCandidate) {
      const waitLabel = overrideCandidate.permission.waitingForLabel || 'Difensore';
      return {
        ...baseState,
        actorRefId: overrideCandidate.prompt.defenderRefId,
        actorName: overrideCandidate.prompt.defenderName,
        ownerLabel: waitLabel,
        primaryReactionPromptId: overrideCandidate.prompt.id,
        phase: 'reaction_pending',
        tone: 'waiting',
        actionRequiredByMe: false,
        masterCanOverride: true,
        headlineIt: `⏳ In attesa della reazione di ${waitLabel}...`,
        subtextIt: `${overrideCandidate.prompt.defenderName} deve reagire a ${overrideCandidate.prompt.moveName} (override Master disponibile).`,
      };
    }

    const first = evaluated[0];
    if (first) {
      const waitLabel = first.permission.waitingForLabel || 'Difensore';
      return {
        ...baseState,
        actorRefId: first.prompt.defenderRefId,
        actorName: first.prompt.defenderName,
        ownerLabel: waitLabel,
        primaryReactionPromptId: first.prompt.id,
        phase: 'reaction_pending',
        tone: 'waiting',
        actionRequiredByMe: false,
        masterCanOverride: false,
        headlineIt: `⏳ In attesa della reazione di ${waitLabel}...`,
        subtextIt: `${first.prompt.defenderName} sta rispondendo a ${first.prompt.moveName} di ${first.prompt.attackerName}.`,
      };
    }
  }

  // 5. Colpo pronto da risolvere
  if (accuracyHit === true && !hitResolved) {
    const canResolve =
      !isLive ||
      isMaster ||
      Boolean(localPlayerId && attackerOwnerId && attackerOwnerId === localPlayerId);
    return {
      ...baseState,
      actorRefId: attackerRefId ?? baseState.actorRefId,
      phase: 'resolve_hit',
      tone: canResolve ? 'action_you' : 'waiting',
      actionRequiredByMe: canResolve,
      masterCanOverride: false,
      headlineIt: canResolve
        ? '⚡ Colpo pronto: premi «Risolvi Colpo»'
        : '⏳ Risoluzione del colpo in corso...',
      subtextIt: canResolve
        ? 'La precisione è riuscita e le reazioni sono chiuse.'
        : 'In attesa che il colpo venga risolto.',
    };
  }

  // 6. Stato bloccante sul combattente di turno
  if (activeEntry && blockingStatusLabel) {
    return {
      ...baseState,
      phase: 'blocking_status',
      tone: 'warning',
      actionRequiredByMe: isActiveActorControlledByMe || (isMaster && isLive),
      masterCanOverride: isMaster && isLive && !isActiveActorControlledByMe,
      headlineIt: `⚡ ${activeEntry.displayName} non può agire — Consuma stato e passa turno`,
      subtextIt: `Bloccato da ${blockingStatusLabel}.`,
    };
  }

  // 7. Fine round
  if (shouldEndRound) {
    const canEnd = !isLive || isMaster;
    return {
      ...baseState,
      phase: 'end_round',
      tone: 'round_end',
      actionRequiredByMe: canEnd,
      masterCanOverride: false,
      headlineIt: `🏁 Tutti hanno agito nel Round ${turnTracker.round} — Chiudi Round`,
      subtextIt: canEnd
        ? 'Applica gli effetti di fine round e inizia il prossimo.'
        : 'In attesa che il Master chiuda il round.',
    };
  }

  // 8. Turno standard
  const actorName = activeEntry?.displayName ?? 'Combattente';
  const penaltySummary = getActionPenaltySummary(actionsUsed);
  const penaltyText = penaltySummary ? ` · ${penaltySummary}` : '';
  return {
    ...baseState,
    phase: 'active_turn',
    tone: isActiveActorControlledByMe ? 'action_you' : 'waiting',
    actionRequiredByMe: isActiveActorControlledByMe,
    masterCanOverride: isMaster && isLive && !isActiveActorControlledByMe,
    headlineIt: isActiveActorControlledByMe
      ? `🎯 È il turno di ${actorName} (Round ${turnTracker.round})`
      : `⏳ Turno di ${actorName} (${activeOwnerLabel})`,
    subtextIt: activeEntry
      ? `Azioni usate: ${actionsUsed}/${maxActions}${penaltyText}${needsAttackerSync ? ' · Attaccante da riallineare' : ''}`
      : `Round ${turnTracker.round} attivo.`,
  };
}

export function getActionPenaltySummary(actionsUsed: number): string {
  const safeActions = Number.isFinite(actionsUsed)
    ? Math.max(0, Math.floor(actionsUsed))
    : 0;
  if (safeActions <= 0) return '';
  const nextDifficulty = Math.min(SOFT_MAX_ACTIONS_PER_ROUND, safeActions + 1);
  return `Diff. azione ${nextDifficulty} successi`;
}


