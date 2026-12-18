import type { Trainer } from '../types/entities';
import type {
  CombatantTurnEntry,
  CombatantTurnSide,
  TurnTrackerState,
} from '../types/rules';
import { rollInitiative } from './dice';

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

export function createDefaultTurnTracker(round = 1): TurnTrackerState {
  return {
    active: false,
    freeplayPaused: false,
    round: Math.max(1, Math.floor(round)),
    activeTurnRefId: null,
    entries: [],
  };
}

export function sortTurnEntries(
  entries: readonly CombatantTurnEntry[],
  options?: { trickRoomActive?: boolean },
): CombatantTurnEntry[] {
  const trickRoom = Boolean(options?.trickRoomActive);
  return [...entries].sort((a, b) => {
    const aDelayed = Boolean(a.delayed) && !a.turnCompleted;
    const bDelayed = Boolean(b.delayed) && !b.turnCompleted;
    if (aDelayed !== bDelayed) {
      return aDelayed ? 1 : -1;
    }

    if (a.initiativeTotal !== b.initiativeTotal) {
      return trickRoom
        ? a.initiativeTotal - b.initiativeTotal
        : b.initiativeTotal - a.initiativeTotal;
    }

    if (a.baseInitiative !== b.baseInitiative) {
      return trickRoom
        ? a.baseInitiative - b.baseInitiative
        : b.baseInitiative - a.baseInitiative;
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

  const sorted = sortTurnEntries(entries, {
    trickRoomActive: options?.trickRoomActive,
  });
  const firstAlive = sorted.find((entry) => (hpByRefId[entry.refId] ?? 0) > 0);

  return {
    active: sorted.length > 0,
    freeplayPaused: false,
    round: Math.max(1, Math.floor(options?.round ?? 1)),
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
  const increment = Math.max(0, Math.floor(count));
  if (increment === 0) return tracker;

  let changed = false;
  const entries = tracker.entries.map((entry) => {
    if (entry.refId !== refId) return entry;
    changed = true;
    return {
      ...entry,
      actionsUsed: Math.max(0, entry.actionsUsed + increment),
    };
  });

  return changed ? { ...tracker, entries } : tracker;
}

export function adjustCombatantActions(
  tracker: TurnTrackerState,
  refId: string,
  delta: number,
): TurnTrackerState {
  const step = Math.trunc(delta);
  if (step === 0) return tracker;

  let changed = false;
  const entries = tracker.entries.map((entry) => {
    if (entry.refId !== refId) return entry;
    changed = true;
    return {
      ...entry,
      actionsUsed: Math.max(0, entry.actionsUsed + step),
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
    rng?: () => number;
  },
): SwitchReplacementResult {
  const oldIndex = tracker.entries.findIndex((entry) => entry.refId === oldRefId);
  if (oldIndex === -1) {
    return {
      tracker,
      switchesUsedThisRound: 0,
      overSwitchLimit: false,
    };
  }

  const oldEntry = tracker.entries[oldIndex];
  const nextActiveTurnRefId =
    tracker.activeTurnRefId === oldRefId
      ? replacement.refId
      : tracker.activeTurnRefId;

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
      baseInitiative: replacement.baseInitiative,
      initiativeDie: oldEntry.initiativeDie,
      initiativeTotal: oldEntry.initiativeTotal,
      actionsUsed: oldEntry.actionsUsed,
    };

    const entries = tracker.entries.map((entry, idx) =>
      idx === oldIndex ? updatedEntry : entry,
    );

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
  const rolled =
    replacement.initiativeDie !== undefined &&
    replacement.initiativeTotal !== undefined
      ? {
          die: replacement.initiativeDie,
          total: replacement.initiativeTotal,
        }
      : rollInitiative(replacement.baseInitiative, options.rng);

  const updatedEntry: CombatantTurnEntry = {
    refId: replacement.refId,
    ...(replacement.ownerId !== undefined
      ? { ownerId: replacement.ownerId }
      : oldEntry.ownerId !== undefined
        ? { ownerId: oldEntry.ownerId }
        : {}),
    displayName: replacement.displayName,
    side: replacement.side ?? oldEntry.side,
    baseInitiative: replacement.baseInitiative,
    initiativeDie: rolled.die,
    initiativeTotal: rolled.total,
    actionsUsed: 0,
    switchesUsedThisRound,
    turnCompleted: oldEntry.turnCompleted,
    delayed: false,
  };

  const replacedEntries = tracker.entries.map((entry, idx) =>
    idx === oldIndex ? updatedEntry : entry,
  );
  const sortedEntries = sortTurnEntries(replacedEntries, {
    trickRoomActive: options.trickRoomActive,
  });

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
    rng?: () => number;
  },
): TurnTrackerState {
  const existingIndex = tracker.entries.findIndex(
    (entry) => entry.refId === combatant.refId,
  );

  let nextEntries: CombatantTurnEntry[];
  if (existingIndex !== -1) {
    const existing = tracker.entries[existingIndex];
    const updated: CombatantTurnEntry = {
      ...existing,
      ...(combatant.ownerId !== undefined ? { ownerId: combatant.ownerId } : {}),
      displayName: combatant.displayName,
      side: combatant.side,
      baseInitiative: combatant.baseInitiative,
      initiativeDie: combatant.initiativeDie ?? existing.initiativeDie,
      initiativeTotal: combatant.initiativeTotal ?? existing.initiativeTotal,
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

  const nextActiveTurnRefId =
    tracker.active && tracker.activeTurnRefId === null
      ? combatant.refId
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
    (entry) => entry.side === otherSide && (hpByRefId[entry.refId] ?? 0) > 0,
  );
  const autoSuggestedDefenderRefId =
    aliveOpponents.length === 1 ? aliveOpponents[0].refId : null;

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
  options?: { nextRound: number; trickRoomActive?: boolean },
): TurnTrackerState {
  const resetEntries = tracker.entries.map((entry) => ({
    ...entry,
    actionsUsed: 0,
    switchesUsedThisRound: 0,
    turnCompleted: false,
    delayed: false,
  }));

  const sortedEntries = sortTurnEntries(resetEntries, {
    trickRoomActive: options?.trickRoomActive,
  });
  const firstAlive = sortedEntries.find(
    (entry) => (hpByRefId[entry.refId] ?? 0) > 0,
  );

  return {
    ...tracker,
    round: Math.max(1, Math.floor(options?.nextRound ?? tracker.round + 1)),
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
 * alpha-2.2.S: Creates a TurnTracker entry for a Trainer with initiative
 * Destrezza + max(Atletica, Allerta) + 1d6.
 */
export function createTrainerTurnEntry(
  trainer: Pick<Trainer, 'name' | 'dexterity' | 'skills'>,
  options?: CreateTrainerTurnEntryOptions,
): CombatantTurnEntry {
  const trainerId = options?.trainerId ?? options?.ownerId ?? trainer.name;
  const refId = options?.refId ?? `trainer:${trainerId}`;
  const athletic = trainer.skills?.athletic ?? 0;
  const alert = trainer.skills?.alert ?? 0;
  const baseInitiative = Math.max(0, (trainer.dexterity ?? 0) + Math.max(athletic, alert));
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

