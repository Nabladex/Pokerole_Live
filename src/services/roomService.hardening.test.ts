import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  assertNoUndefinedDeep,
  makeTestPokemon,
  makeTestRoomDoc,
  resetFirestoreAndAuthMocks,
  setupMissingRoomTransaction,
  setupTransactionDoc,
} from './firestoreTestHarness';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  onSnapshot: vi.fn(),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    runTransaction: firestoreMocks.runTransaction,
    updateDoc: firestoreMocks.updateDoc,
    onSnapshot: firestoreMocks.onSnapshot,
  };
});

import {
  appendRoomCombatLogTransaction,
  clearRoomExtendedCheckTransaction,
  clearRoomMasterRequestTransaction,
  clearRoomPendingReactionsTransaction,
  completeRoomMasterRequestTransaction,
  sendRoomMasterRequestTransaction,
  sendWildToRoomArenaTransaction,
  setRoomBattleFormationTransaction,
  setRoomPendingReactionsTransaction,
  transferRoomItemTransaction,
  transferRoomMoneyTransaction,
  updateRoomTurnTrackerTransaction,
} from './roomService';
import { createMasterActionRequest, type RoomDocument } from './roomHelpers';

function makeMalformedRoomDoc(overrides: Record<string, unknown> = {}): RoomDocument {
  const base = makeTestRoomDoc();
  return {
    ...base,
    wildRoster: 'not-an-array',
    arena: {
      ...base.arena,
      round: NaN,
      combatLog: { corrupted: true },
    },
    ...overrides,
  } as unknown as RoomDocument;
}

describe('roomService transaction hardening', () => {
  beforeEach(() => {
    resetFirestoreAndAuthMocks(firestoreMocks);
  });

  describe('malformed Firestore documents in the 5 previously unnormalized transactions', () => {
    it('appendRoomCombatLogTransaction normalizes non-array combatLog and NaN round without TypeError', async () => {
      const cap = setupTransactionDoc(firestoreMocks.runTransaction, makeMalformedRoomDoc());

      await appendRoomCombatLogTransaction('pika-1234', 'info', 'Log recuperato');

      expect(cap.txUpdate).toHaveBeenCalledTimes(1);
      const payload = cap.getLastUpdatePayload();
      assertNoUndefinedDeep(payload);
      const nextLog = payload?.['arena.combatLog'] as Array<{ round: number; text: string }>;
      expect(Array.isArray(nextLog)).toBe(true);
      expect(nextLog).toHaveLength(1);
      expect(nextLog[0].text).toBe('Log recuperato');
      expect(nextLog[0].round).toBe(1);
      expect(Number.isFinite(nextLog[0].round)).toBe(true);
    });

    it('sendRoomMasterRequestTransaction succeeds with non-array combatLog', async () => {
      const cap = setupTransactionDoc(firestoreMocks.runTransaction, makeMalformedRoomDoc());
      const req = createMasterActionRequest(
        {
          kind: 'skill_check',
          subject: 'trainer',
          targetPlayerIds: 'all',
          reason: 'Prova di Allerta',
        },
        1700000000000,
      );

      const ok = await sendRoomMasterRequestTransaction('PIKA-1234', req);
      expect(ok).toBe(true);
      expect(cap.txUpdate).toHaveBeenCalledTimes(1);
      const payload = cap.getLastUpdatePayload();
      assertNoUndefinedDeep(payload);
      expect(Array.isArray(payload?.['arena.combatLog'])).toBe(true);
    });

    it('completeRoomMasterRequestTransaction succeeds with non-array combatLog', async () => {
      const req = createMasterActionRequest(
        {
          kind: 'skill_check',
          subject: 'trainer',
          targetPlayerIds: 'all',
          reason: 'Prova di Allerta',
        },
        1700000000000,
      );
      const cap = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeMalformedRoomDoc({ masterRequest: req }),
      );

      await completeRoomMasterRequestTransaction('PIKA-1234', req.id, 'p1', 'Ash', '3 successi');

      expect(cap.txUpdate).toHaveBeenCalledTimes(1);
      const payload = cap.getLastUpdatePayload();
      assertNoUndefinedDeep(payload);
      expect(Array.isArray(payload?.['arena.combatLog'])).toBe(true);
    });

    it('clearRoomMasterRequestTransaction succeeds with non-array combatLog', async () => {
      const req = createMasterActionRequest(
        {
          kind: 'skill_check',
          subject: 'trainer',
          targetPlayerIds: 'all',
          reason: 'Prova di Allerta',
        },
        1700000000000,
      );
      const cap = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeMalformedRoomDoc({ masterRequest: req }),
      );

      const ok = await clearRoomMasterRequestTransaction('PIKA-1234');
      expect(ok).toBe(true);
      expect(cap.txUpdate).toHaveBeenCalledTimes(1);
      const payload = cap.getLastUpdatePayload();
      assertNoUndefinedDeep(payload);
      expect(payload?.masterRequest).toBeNull();
      expect(Array.isArray(payload?.['arena.combatLog'])).toBe(true);
    });

    it('sendWildToRoomArenaTransaction normalizes non-array wildRoster without TypeError', async () => {
      const cap = setupTransactionDoc(firestoreMocks.runTransaction, makeMalformedRoomDoc());
      const wild = makeTestPokemon('wild-99', 'Rattata');

      const ok = await sendWildToRoomArenaTransaction('PIKA-1234', wild, 'Master');
      expect(ok).toBe(true);
      expect(cap.txUpdate).toHaveBeenCalledTimes(1);
      const payload = cap.getLastUpdatePayload();
      assertNoUndefinedDeep(payload);
      const wildRoster = payload?.wildRoster as Array<{ instanceId: string }> | undefined;
      expect(Array.isArray(wildRoster)).toBe(true);
      expect(wildRoster?.[0].instanceId).toBe('wild-99');
    });
  });

  describe('clearRoomExtendedCheckTransaction', () => {
    it('resolves cleanly without throwing or writing when room is deleted/missing', async () => {
      const cap = setupMissingRoomTransaction(firestoreMocks.runTransaction);

      await expect(clearRoomExtendedCheckTransaction('DELETED-ROOM')).resolves.toBeUndefined();
      expect(cap.txUpdate).not.toHaveBeenCalled();
      expect(firestoreMocks.updateDoc).not.toHaveBeenCalled();
    });

    it('clears extendedCheck via transaction when room exists', async () => {
      const cap = setupTransactionDoc(firestoreMocks.runTransaction, makeTestRoomDoc());

      await clearRoomExtendedCheckTransaction('PIKA-1234');
      expect(cap.txUpdate).toHaveBeenCalledTimes(1);
      const payload = cap.getLastUpdatePayload();
      expect(payload?.extendedCheck).toBeNull();
      expect(typeof payload?.updatedAt).toBe('number');
    });
  });

  describe('updateRoomTurnTrackerTransaction finite-integer guards', () => {
    it('never writes NaN, Infinity, -Infinity, or negative numbers for round and action counts', async () => {
      const baseDoc = makeTestRoomDoc();
      baseDoc.arena.round = 3;

      for (const badValue of [NaN, Infinity, -Infinity, -5, 0]) {
        const cap = setupTransactionDoc(firestoreMocks.runTransaction, baseDoc);
        await updateRoomTurnTrackerTransaction('PIKA-1234', {
          tracker: baseDoc.arena.turnTracker!,
          round: badValue,
          attackerActionNumber: badValue,
          defenderActionNumber: badValue,
          logEntry: { kind: 'info', text: 'Update tracker' },
        });

        expect(cap.txUpdate).toHaveBeenCalledTimes(1);
        const payload = cap.getLastUpdatePayload()!;
        assertNoUndefinedDeep(payload);

        const writtenRound = payload['arena.round'] as number;
        const writtenAtk = payload['arena.attackerActionNumber'] as number;
        const writtenDef = payload['arena.defenderActionNumber'] as number;

        expect(Number.isInteger(writtenRound) && writtenRound >= 1).toBe(true);
        expect(Number.isInteger(writtenAtk) && writtenAtk >= 1).toBe(true);
        expect(Number.isInteger(writtenDef) && writtenDef >= 1).toBe(true);
        if (Number.isNaN(badValue) || !Number.isFinite(badValue)) {
          expect(writtenRound).toBe(3);
        } else {
          expect(writtenRound).toBe(1);
        }
        expect(writtenAtk).toBe(1);
        expect(writtenDef).toBe(1);
      }
    });
  });

  describe('additional migrated runRoomTransaction paths', () => {
    it('returns clean missing-room fallbacks and normalizes malformed docs on migrated transactions', async () => {
      setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(await transferRoomMoneyTransaction('MISS', 'p1', 'p2', 100)).toEqual({
        ok: false,
        errorIt: 'Stanza non trovata.',
        amount: 0,
      });

      setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(await transferRoomItemTransaction('MISS', 'p1', 'p2', 'potion', 1)).toEqual({
        ok: false,
        errorIt: 'Stanza non trovata.',
        qty: 0,
      });

      const capReactions = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeMalformedRoomDoc(),
      );
      const nextArena = await setRoomPendingReactionsTransaction('PIKA-1234', [], {
        kind: 'info',
        text: 'Coda pulita',
      });
      expect(nextArena).not.toBeNull();
      expect(capReactions.txUpdate).toHaveBeenCalledTimes(1);

      const capClear = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeMalformedRoomDoc(),
      );
      expect(await clearRoomPendingReactionsTransaction('PIKA-1234')).not.toBeNull();
      expect(capClear.txUpdate).toHaveBeenCalledTimes(1);

      const capFormation = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeMalformedRoomDoc(),
      );
      const formationArena = await setRoomBattleFormationTransaction('PIKA-1234', {
        allySideIds: ['p1:a1'],
        foeSideIds: ['wild:w1'],
      });
      expect(formationArena?.attackerId).toBe('p1:a1');
      expect(capFormation.txUpdate).toHaveBeenCalledTimes(1);
    });
  });
});
