import type {
  ArenaState,
  CombatLogEntry,
  MoveTarget,
  PendingReactionChoice,
  PendingReactionPrompt,
  TurnTrackerState,
} from '../../types';
import {
  MAX_DICE_POOL_RESULT,
  clampNonNegativeInt,
} from './numericGuards';
import {
  normalizeArenaState,
  normalizePendingReactions,
  normalizeRoomDocument,
} from './normalize';
import {
  EXTENDED_REACTION_CHOICE_LABEL,
  REACTION_ACTION_CONSUMING_CHOICES,
  VALID_REACTION_CHOICES,
  makeLocalLogEntry,
  stripUndefined,
  type PendingReactionExtendedChoice,
  type RoomDocument,
} from './shared';

export function incrementTurnTrackerActionsForRef(
  tracker: TurnTrackerState | undefined,
  refId: string,
  delta: number,
): { nextTracker: TurnTrackerState | undefined; incremented: boolean } {
  const step =
    typeof delta === 'number' && Number.isFinite(delta) ? Math.floor(delta) : 0;
  if (!tracker || !refId || step <= 0) {
    return { nextTracker: tracker, incremented: false };
  }
  let incremented = false;
  const nextEntries = tracker.entries.map((entry) => {
    if (entry.refId !== refId) return entry;
    incremented = true;
    const baseActions =
      typeof entry.actionsUsed === 'number' && Number.isFinite(entry.actionsUsed)
        ? Math.max(0, Math.floor(entry.actionsUsed))
        : 0;
    return {
      ...entry,
      actionsUsed: baseActions + step,
    };
  });
  return {
    nextTracker: incremented ? { ...tracker, entries: nextEntries } : tracker,
    incremented,
  };
}

export interface CreatePendingReactionBatchTarget {
  defenderRefId: string;
  defenderOwnerId?: string;
  defenderName: string;
  redirectedFromRefId?: string;
}

export interface CreatePendingReactionBatchInput {
  batchId?: string;
  attackerRefId: string;
  attackerName: string;
  moveId: string;
  moveName: string;
  moveTarget?: MoveTarget;
  accuracySuccesses: number;
  isNeverMiss?: boolean;
  targets: CreatePendingReactionBatchTarget[];
}

export function createPendingReactionBatch(
  input: CreatePendingReactionBatchInput,
  now: number = Date.now(),
): {
  batchId: string;
  prompts: PendingReactionPrompt[];
  primaryPrompt: PendingReactionPrompt | null;
} {
  const batchId =
    input.batchId && input.batchId.trim().length > 0
      ? input.batchId.trim()
      : `batch_${now.toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

  const prompts: PendingReactionPrompt[] = input.targets.map((target, idx) => ({
    id: `react_${now.toString(36)}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
    batchId,
    attackerRefId: input.attackerRefId,
    attackerName: input.attackerName,
    defenderRefId: target.defenderRefId,
    ...(target.defenderOwnerId ? { defenderOwnerId: target.defenderOwnerId } : {}),
    defenderName: target.defenderName,
    moveId: input.moveId,
    moveName: input.moveName,
    ...(input.moveTarget ? { moveTarget: input.moveTarget } : {}),
    targetIndex: idx,
    accuracySuccesses: clampNonNegativeInt(
      input.accuracySuccesses,
      MAX_DICE_POOL_RESULT,
      0,
    ),
    isNeverMiss: Boolean(input.isNeverMiss),
    status: 'pending',
    createdAt: now,
    ...(target.redirectedFromRefId
      ? { redirectedFromRefId: target.redirectedFromRefId }
      : {}),
  }));

  return {
    batchId,
    prompts,
    primaryPrompt: prompts[0] ?? null,
  };
}

export function applySetPendingReactionsInArena(
  arena: ArenaState,
  prompts: readonly PendingReactionPrompt[],
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
  now: number = Date.now(),
): ArenaState {
  const normalizedArena = normalizeArenaState(arena);
  const normalizedPrompts = normalizePendingReactions(prompts);
  let nextLog = normalizedArena.combatLog ?? [];
  if (logEntry) {
    const entry =
      'id' in logEntry && 'timestamp' in logEntry
        ? logEntry
        : makeLocalLogEntry(normalizedArena.round, logEntry.kind, logEntry.text, now);
    nextLog = [entry, ...nextLog].slice(0, 40);
  }
  return {
    ...normalizedArena,
    pendingReactions: normalizedPrompts,
    pendingReaction: normalizedPrompts[0] ?? null,
    combatLog: nextLog,
  };
}

export function applySetPendingReactionsInRoomDoc(
  roomDoc: RoomDocument,
  prompts: readonly PendingReactionPrompt[],
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
  now: number = Date.now(),
): {
  nextArena: ArenaState;
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const nextArena = applySetPendingReactionsInArena(
    normalizedDoc.arena,
    prompts,
    logEntry,
    now,
  );
  const firestoreFields: Record<string, unknown> = {
    'arena.pendingReactions': nextArena.pendingReactions ?? [],
    'arena.pendingReaction': nextArena.pendingReaction ?? null,
    updatedAt: now,
  };
  if (logEntry) {
    firestoreFields['arena.combatLog'] = nextArena.combatLog;
  }
  return {
    nextArena,
    firestoreFields: stripUndefined(firestoreFields),
  };
}

export interface ResolvePendingReactionByIdInput {
  promptId?: string;
  batchId?: string;
  defenderRefId?: string;
  status?: 'resolved' | 'dismissed';
  choice?: PendingReactionExtendedChoice;
  reactionSuccesses?: number;
  reactionNegatedHit?: boolean;
  reactionDamageReduction?: number;
  clashDamageToAttacker?: number;
  summary?: string;
  clearAfterResolve?: boolean;
  incrementActionOnReaction?: boolean;
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string };
}

export function resolvePendingReactionByIdInArena(params: {
  arena: ArenaState;
  resolution: ResolvePendingReactionByIdInput;
  now?: number;
}): {
  updated: boolean;
  prompt: PendingReactionPrompt | null;
  nextArena: ArenaState;
  actionIncremented: boolean;
  logEntry?: CombatLogEntry;
} {
  const now = params.now ?? Date.now();
  const arena = normalizeArenaState(params.arena);
  const queue = normalizePendingReactions(
    arena.pendingReactions,
    arena.pendingReaction,
  );
  const { resolution } = params;

  const targetIndex = queue.findIndex((p) => {
    if (resolution.promptId && p.id === resolution.promptId) return true;
    if (
      !resolution.promptId &&
      resolution.defenderRefId &&
      p.defenderRefId === resolution.defenderRefId
    ) {
      return resolution.batchId ? p.batchId === resolution.batchId : true;
    }
    return false;
  });

  if (targetIndex === -1) {
    return {
      updated: false,
      prompt: null,
      nextArena: arena,
      actionIncremented: false,
    };
  }

  const current = queue[targetIndex];
  if (!current) {
    return {
      updated: false,
      prompt: null,
      nextArena: arena,
      actionIncremented: false,
    };
  }
  if (current.status !== 'pending') {
    return {
      updated: false,
      prompt: current,
      nextArena: arena,
      actionIncremented: false,
    };
  }

  const nextStatus = resolution.status ?? 'resolved';
  const trimmedSummary = resolution.summary?.trim();
  const legacyChoice =
    resolution.choice && VALID_REACTION_CHOICES.has(resolution.choice as PendingReactionChoice)
      ? (resolution.choice as PendingReactionChoice)
      : undefined;

  const updatedPrompt: PendingReactionPrompt = {
    ...current,
    status: nextStatus,
    ...(legacyChoice !== undefined ? { resolvedChoice: legacyChoice } : {}),
    ...(resolution.choice !== undefined ? { reactionChoice: resolution.choice } : {}),
    ...(resolution.reactionSuccesses !== undefined &&
    Number.isFinite(resolution.reactionSuccesses)
      ? { reactionSuccesses: Math.max(0, Math.floor(resolution.reactionSuccesses)) }
      : {}),
    ...(resolution.reactionNegatedHit !== undefined
      ? { reactionNegatedHit: resolution.reactionNegatedHit }
      : {}),
    ...(resolution.reactionDamageReduction !== undefined &&
    Number.isFinite(resolution.reactionDamageReduction)
      ? { reactionDamageReduction: Math.max(0, resolution.reactionDamageReduction) }
      : {}),
    ...(resolution.clashDamageToAttacker !== undefined &&
    Number.isFinite(resolution.clashDamageToAttacker)
      ? { clashDamageToAttacker: Math.max(0, resolution.clashDamageToAttacker) }
      : {}),
    ...(trimmedSummary
      ? { resolvedSummary: trimmedSummary, reactionSummary: trimmedSummary }
      : {}),
  };

  const nextQueue = queue.map((item, idx) =>
    idx === targetIndex ? updatedPrompt : item,
  );
  const finalQueue =
    nextStatus === 'dismissed' || resolution.clearAfterResolve
      ? nextQueue.filter((item) => item.id !== updatedPrompt.id)
      : nextQueue;

  const shouldIncrementAction =
    Boolean(resolution.incrementActionOnReaction) &&
    nextStatus === 'resolved' &&
    resolution.choice !== undefined &&
    REACTION_ACTION_CONSUMING_CHOICES.has(resolution.choice);

  const trackerRes = shouldIncrementAction
    ? incrementTurnTrackerActionsForRef(
        arena.turnTracker,
        updatedPrompt.defenderRefId,
        1,
      )
    : { nextTracker: arena.turnTracker, incremented: false };

  let nextPendingSingle: PendingReactionPrompt | null = arena.pendingReaction ?? null;
  if (
    !nextPendingSingle ||
    nextPendingSingle.id === updatedPrompt.id ||
    nextPendingSingle.status !== 'pending'
  ) {
    nextPendingSingle = finalQueue.find((p) => p.status === 'pending') ?? null;
  }

  const autoLogText =
    nextStatus === 'dismissed'
      ? `🚫 Finestra reazione chiusa per ${updatedPrompt.defenderName} (${updatedPrompt.moveName})${trimmedSummary ? `: ${trimmedSummary}` : ''}`
      : `🛡️ ${updatedPrompt.defenderName} → ${resolution.choice ? EXTENDED_REACTION_CHOICE_LABEL[resolution.choice] : 'Reazione'} su ${updatedPrompt.moveName}${trimmedSummary ? `: ${trimmedSummary}` : ''}`;

  const logEntry: CombatLogEntry = resolution.logEntry
    ? 'id' in resolution.logEntry && 'timestamp' in resolution.logEntry
      ? resolution.logEntry
      : makeLocalLogEntry(
          arena.round,
          resolution.logEntry.kind,
          resolution.logEntry.text,
          now,
        )
    : makeLocalLogEntry(arena.round, 'reaction', autoLogText, now);

  const nextArena: ArenaState = {
    ...arena,
    pendingReactions: finalQueue,
    pendingReaction: nextPendingSingle,
    ...(trackerRes.nextTracker ? { turnTracker: trackerRes.nextTracker } : {}),
    combatLog: [logEntry, ...(arena.combatLog ?? [])].slice(0, 40),
  };

  return {
    updated: true,
    prompt: updatedPrompt,
    nextArena,
    actionIncremented: trackerRes.incremented,
    logEntry,
  };
}

export function applyResolvePendingReactionByIdInRoomDoc(
  roomDoc: RoomDocument,
  resolution: ResolvePendingReactionByIdInput,
  now: number = Date.now(),
): {
  updated: boolean;
  prompt: PendingReactionPrompt | null;
  nextArena: ArenaState;
  actionIncremented: boolean;
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const res = resolvePendingReactionByIdInArena({
    arena: normalizedDoc.arena,
    resolution,
    now,
  });
  if (!res.updated) {
    return {
      updated: false,
      prompt: res.prompt,
      nextArena: res.nextArena,
      actionIncremented: false,
      firestoreFields: {},
    };
  }
  const fields: Record<string, unknown> = {
    'arena.pendingReactions': res.nextArena.pendingReactions ?? [],
    'arena.pendingReaction': res.nextArena.pendingReaction ?? null,
    'arena.combatLog': res.nextArena.combatLog,
    updatedAt: now,
  };
  if (res.actionIncremented && res.nextArena.turnTracker) {
    fields['arena.turnTracker'] = res.nextArena.turnTracker;
  }
  return {
    updated: true,
    prompt: res.prompt,
    nextArena: res.nextArena,
    actionIncremented: res.actionIncremented,
    firestoreFields: stripUndefined(fields),
  };
}

export function clearPendingReactionBatchInArena(
  arena: ArenaState,
  batchId?: string,
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
  now: number = Date.now(),
): ArenaState {
  const normalizedArena = normalizeArenaState(arena);
  const currentQueue = normalizePendingReactions(
    normalizedArena.pendingReactions,
    normalizedArena.pendingReaction,
  );
  const nextQueue = batchId
    ? currentQueue.filter((p) => p.batchId !== batchId)
    : [];
  const nextSingle = batchId
    ? normalizedArena.pendingReaction?.batchId === batchId
      ? nextQueue.find((p) => p.status === 'pending') ?? null
      : normalizedArena.pendingReaction ?? null
    : null;
  let nextLog = normalizedArena.combatLog ?? [];
  if (logEntry) {
    const entry =
      'id' in logEntry && 'timestamp' in logEntry
        ? logEntry
        : makeLocalLogEntry(normalizedArena.round, logEntry.kind, logEntry.text, now);
    nextLog = [entry, ...nextLog].slice(0, 40);
  }
  return {
    ...normalizedArena,
    pendingReactions: nextQueue,
    pendingReaction: nextSingle,
    combatLog: nextLog,
  };
}

export function applyClearPendingReactionBatchInRoomDoc(
  roomDoc: RoomDocument,
  batchId?: string,
  logEntry?: CombatLogEntry | { kind: CombatLogEntry['kind']; text: string },
  now: number = Date.now(),
): {
  nextArena: ArenaState;
  firestoreFields: Record<string, unknown>;
} {
  const normalizedDoc = normalizeRoomDocument(roomDoc);
  const nextArena = clearPendingReactionBatchInArena(
    normalizedDoc.arena,
    batchId,
    logEntry,
    now,
  );
  const fields: Record<string, unknown> = {
    'arena.pendingReactions': nextArena.pendingReactions ?? [],
    'arena.pendingReaction': nextArena.pendingReaction ?? null,
    updatedAt: now,
  };
  if (logEntry) {
    fields['arena.combatLog'] = nextArena.combatLog;
  }
  return {
    nextArena,
    firestoreFields: stripUndefined(fields),
  };
}

// --- Deduplica batch wildRoster (P7-C04) ---
