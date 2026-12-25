import { describe, expect, it } from 'vitest';
import type { TurnTrackerState } from '../../types';
import { makeTestRoomDoc } from '../firestoreTestHarness';
import {
  applyClearPendingReactionBatchInRoomDoc,
  applySetPendingReactionsInArena,
  clearPendingReactionBatchInArena,
  createPendingReactionBatch,
  incrementTurnTrackerActionsForRef,
} from './combatReactions';
import { createEmptyArenaState } from './normalize';

function makeTracker(actionsUsed = 1): TurnTrackerState {
  return {
    active: true,
    freeplayPaused: false,
    round: 2,
    activeTurnRefId: 'p1:pkmn-1',
    entries: [
      {
        refId: 'p1:pkmn-1',
        displayName: 'Pikachu',
        side: 'players',
        baseInitiative: 5,
        initiativeDie: 4,
        initiativeTotal: 9,
        actionsUsed,
        switchesUsedThisRound: 0,
        turnCompleted: false,
        delayed: false,
        entityKind: 'pokemon',
      },
      {
        refId: 'wild:w-1',
        displayName: 'Zubat',
        side: 'foes',
        baseInitiative: 3,
        initiativeDie: 2,
        initiativeTotal: 5,
        actionsUsed: 0,
        switchesUsedThisRound: 0,
        turnCompleted: false,
        delayed: false,
        entityKind: 'pokemon',
      },
    ],
  };
}

describe('roomHelpers/combatReactions', () => {
  describe('incrementTurnTrackerActionsForRef', () => {
    it('increments actionsUsed for a matching combatant refId', () => {
      const tracker = makeTracker(1);
      const res = incrementTurnTrackerActionsForRef(tracker, 'p1:pkmn-1', 2);
      expect(res.incremented).toBe(true);
      expect(res.nextTracker?.entries[0].actionsUsed).toBe(3);
      expect(res.nextTracker?.entries[1].actionsUsed).toBe(0);
    });

    it('rejects NaN, Infinity, -Infinity, zero, negative, and sub-1 deltas without mutating actionsUsed', () => {
      const tracker = makeTracker(2);
      for (const badDelta of [NaN, Infinity, -Infinity, 0, -1, 0.5]) {
        const res = incrementTurnTrackerActionsForRef(tracker, 'p1:pkmn-1', badDelta);
        expect(res.incremented).toBe(false);
        expect(res.nextTracker).toBe(tracker);
        expect(res.nextTracker?.entries[0].actionsUsed).toBe(2);
      }
    });

    it('returns unchanged when tracker or refId is missing or not found', () => {
      expect(incrementTurnTrackerActionsForRef(undefined, 'p1:pkmn-1', 1)).toEqual({
        nextTracker: undefined,
        incremented: false,
      });
      const tracker = makeTracker(1);
      expect(incrementTurnTrackerActionsForRef(tracker, '', 1).incremented).toBe(false);
      expect(incrementTurnTrackerActionsForRef(tracker, 'missing:id', 1).incremented).toBe(false);
    });

    it('recovers safely if existing actionsUsed is NaN', () => {
      const tracker = makeTracker(NaN);
      const res = incrementTurnTrackerActionsForRef(tracker, 'p1:pkmn-1', 1);
      expect(res.incremented).toBe(true);
      expect(res.nextTracker?.entries[0].actionsUsed).toBe(1);
    });
  });

  describe('applySetPendingReactionsInArena', () => {
    it('sets pendingReactions queue, mirrors primary pendingReaction, and prepends logEntry', () => {
      const arena = { ...createEmptyArenaState(), round: 3 };
      const batch = createPendingReactionBatch(
        {
          batchId: 'batch-1',
          attackerRefId: 'p1:pkmn-1',
          attackerName: 'Pikachu',
          moveId: 'discharge',
          moveName: 'Scarica',
          accuracySuccesses: 3,
          targets: [
            { defenderRefId: 'wild:w-1', defenderName: 'Zubat' },
            { defenderRefId: 'wild:w-2', defenderName: 'Geodude' },
          ],
        },
        1700000000000,
      );

      const next = applySetPendingReactionsInArena(
        arena,
        batch.prompts,
        { kind: 'reaction', text: 'Scarica apre reazioni multi-bersaglio' },
        1700000000000,
      );

      expect(next.pendingReactions).toHaveLength(2);
      expect(next.pendingReaction?.id).toBe(batch.prompts[0].id);
      expect(next.combatLog[0].text).toBe('Scarica apre reazioni multi-bersaglio');
      expect(next.combatLog[0].round).toBe(3);
    });
  });

  describe('clearPendingReactionBatchInArena & applyClearPendingReactionBatchInRoomDoc', () => {
    it('clears only the matching batchId and keeps other batches intact', () => {
      const batchA = createPendingReactionBatch(
        {
          batchId: 'batch-A',
          attackerRefId: 'p1:pkmn-1',
          attackerName: 'Pikachu',
          moveId: 'surf',
          moveName: 'Surf',
          accuracySuccesses: 2,
          targets: [{ defenderRefId: 'wild:w-1', defenderName: 'Zubat' }],
        },
        1700000000000,
      );
      const batchB = createPendingReactionBatch(
        {
          batchId: 'batch-B',
          attackerRefId: 'p1:pkmn-2',
          attackerName: 'Charmander',
          moveId: 'heat-wave',
          moveName: 'Ondacalda',
          accuracySuccesses: 2,
          targets: [{ defenderRefId: 'wild:w-2', defenderName: 'Oddish' }],
        },
        1700000000010,
      );

      const arena = applySetPendingReactionsInArena(createEmptyArenaState(), [
        ...batchA.prompts,
        ...batchB.prompts,
      ]);

      const afterBatchA = clearPendingReactionBatchInArena(
        arena,
        'batch-A',
        { kind: 'info', text: 'Batch A chiuso' },
        1700000000020,
      );
      expect(afterBatchA.pendingReactions).toHaveLength(1);
      expect(afterBatchA.pendingReactions?.[0].batchId).toBe('batch-B');
      expect(afterBatchA.pendingReaction?.batchId).toBe('batch-B');
      expect(afterBatchA.combatLog[0].text).toBe('Batch A chiuso');

      const afterAll = clearPendingReactionBatchInArena(afterBatchA);
      expect(afterAll.pendingReactions).toEqual([]);
      expect(afterAll.pendingReaction).toBeNull();
    });

    it('builds Firestore fields in applyClearPendingReactionBatchInRoomDoc', () => {
      const batch = createPendingReactionBatch(
        {
          batchId: 'batch-X',
          attackerRefId: 'p1:pkmn-1',
          attackerName: 'Pikachu',
          moveId: 'thunderbolt',
          moveName: 'Fulmine',
          accuracySuccesses: 3,
          targets: [{ defenderRefId: 'wild:w-1', defenderName: 'Zubat' }],
        },
        1700000000000,
      );
      const doc = makeTestRoomDoc({
        arena: applySetPendingReactionsInArena(createEmptyArenaState(), batch.prompts),
      });

      const res = applyClearPendingReactionBatchInRoomDoc(
        doc,
        'batch-X',
        { kind: 'info', text: 'Reazioni azzerate' },
        1700000001000,
      );

      expect(res.nextArena.pendingReactions).toEqual([]);
      expect(res.nextArena.pendingReaction).toBeNull();
      expect(res.firestoreFields['arena.pendingReactions']).toEqual([]);
      expect(res.firestoreFields['arena.pendingReaction']).toBeNull();
      expect(Array.isArray(res.firestoreFields['arena.combatLog'])).toBe(true);
      expect(res.firestoreFields.updatedAt).toBe(1700000001000);
    });
  });
});
