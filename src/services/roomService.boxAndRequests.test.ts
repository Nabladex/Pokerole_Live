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
  clearRoomMasterRequestTransaction,
  completeRoomMasterRequestTransaction,
  depositRoomPokemonToPcBoxTransaction,
  removeRoomPcBoxPokemonTransaction,
  sendRoomMasterRequestTransaction,
  swapRoomTeamWithPcBoxTransaction,
  updateRoomPcBoxPokemonTransaction,
  withdrawRoomPokemonFromPcBoxTransaction,
} from './roomService';
import { createMasterActionRequest } from './roomHelpers';

describe('roomService PC Box and Master Request transactions', () => {
  beforeEach(() => {
    resetFirestoreAndAuthMocks(firestoreMocks);
  });

  describe('depositRoomPokemonToPcBoxTransaction', () => {
    it('returns missing-room error with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await depositRoomPokemonToPcBoxTransaction(
        ' pika-4821 ',
        'plr_alice',
        'alice-pikachu',
      );
      expect(res).toEqual({ ok: false, reason: 'Stanza non trovata.' });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('moves a team pokemon into pcBox and writes updatedAt without undefined', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await depositRoomPokemonToPcBoxTransaction(
        'pika-4821',
        'plr_alice',
        'alice-pikachu',
      );
      expect(res).toEqual({ ok: true });
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      expect(payload['players.plr_alice.team']).toHaveLength(1);
      expect(payload['players.plr_alice.pcBox']).toHaveLength(2);
      assertNoUndefinedDeep(payload);
    });

    it('aborts write on domain guard when pokemon is not in player team', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await depositRoomPokemonToPcBoxTransaction(
        'pika-4821',
        'plr_alice',
        'nonexistent-mon',
      );
      expect(res.ok).toBe(false);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('withdrawRoomPokemonFromPcBoxTransaction', () => {
    it('returns missing-room error with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await withdrawRoomPokemonFromPcBoxTransaction(
        ' pika-4821 ',
        'plr_alice',
        'box-charmander',
      );
      expect(res).toEqual({ ok: false, reason: 'Stanza non trovata.' });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('moves a pcBox pokemon into player team and writes updatedAt', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await withdrawRoomPokemonFromPcBoxTransaction(
        'pika-4821',
        'plr_alice',
        'box-charmander',
      );
      expect(res).toEqual({ ok: true });
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      expect(payload['players.plr_alice.team']).toHaveLength(3);
      expect(payload['players.plr_alice.pcBox']).toHaveLength(0);
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when team already has 6 pokemon', async () => {
      const doc = makeTestRoomDoc();
      doc.players.plr_alice.team = Array.from({ length: 6 }, (_, i) =>
        makeTestPokemon(`team-${i}`, `Mon ${i}`),
      );
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);
      const res = await withdrawRoomPokemonFromPcBoxTransaction(
        'pika-4821',
        'plr_alice',
        'box-charmander',
      );
      expect(res.ok).toBe(false);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('swapRoomTeamWithPcBoxTransaction', () => {
    it('returns missing-room error with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await swapRoomTeamWithPcBoxTransaction(
        ' pika-4821 ',
        'plr_alice',
        'alice-pikachu',
        'box-charmander',
      );
      expect(res).toEqual({ ok: false, reason: 'Stanza non trovata.' });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('swaps a team pokemon with a pcBox pokemon', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await swapRoomTeamWithPcBoxTransaction(
        'pika-4821',
        'plr_alice',
        'alice-pikachu',
        'box-charmander',
      );
      expect(res).toEqual({ ok: true });
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      const nextTeam = payload['players.plr_alice.team'] as Array<{ instanceId: string }>;
      const nextBox = payload['players.plr_alice.pcBox'] as Array<{ instanceId: string }>;
      expect(nextTeam.map((p) => p.instanceId)).toContain('box-charmander');
      expect(nextBox.map((p) => p.instanceId)).toContain('alice-pikachu');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when pcBox pokemon is not found', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await swapRoomTeamWithPcBoxTransaction(
        'pika-4821',
        'plr_alice',
        'alice-pikachu',
        'missing-box-id',
      );
      expect(res.ok).toBe(false);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('removeRoomPcBoxPokemonTransaction', () => {
    it('returns missing-room error with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await removeRoomPcBoxPokemonTransaction(
        ' pika-4821 ',
        'plr_alice',
        'box-charmander',
      );
      expect(res).toEqual({ ok: false, reason: 'Stanza non trovata.' });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('removes a pokemon from pcBox and writes updatedAt', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await removeRoomPcBoxPokemonTransaction(
        'pika-4821',
        'plr_alice',
        'box-charmander',
      );
      expect(res).toEqual({ ok: true });
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(payload['players.plr_alice.pcBox']).toEqual([]);
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when target pokemon does not exist in pcBox', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await removeRoomPcBoxPokemonTransaction(
        'pika-4821',
        'plr_alice',
        'unknown-box-mon',
      );
      expect(res.ok).toBe(false);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('updateRoomPcBoxPokemonTransaction', () => {
    it('returns missing-room error with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await updateRoomPcBoxPokemonTransaction(
        ' pika-4821 ',
        'plr_alice',
        'box-charmander',
        { nickname: 'Ignis' },
      );
      expect(res).toEqual({ ok: false, reason: 'Stanza non trovata.' });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('updates a pcBox pokemon via partial object or updater callback', async () => {
      const tx1 = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res1 = await updateRoomPcBoxPokemonTransaction(
        'pika-4821',
        'plr_alice',
        'box-charmander',
        { nickname: 'Ignis' },
      );
      expect(res1).toEqual({ ok: true });
      expect(tx1.txUpdate).toHaveBeenCalledTimes(1);
      const box1 = tx1.getLastUpdatePayload()!['players.plr_alice.pcBox'] as Array<{
        nickname: string;
      }>;
      expect(box1[0].nickname).toBe('Ignis');
      assertNoUndefinedDeep(tx1.getLastUpdatePayload());

      const tx2 = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res2 = await updateRoomPcBoxPokemonTransaction(
        'pika-4821',
        'plr_alice',
        'box-charmander',
        (prev) => ({ ...prev, happiness: prev.happiness + 1 }),
      );
      expect(res2).toEqual({ ok: true });
      expect(tx2.txUpdate).toHaveBeenCalledTimes(1);
      const box2 = tx2.getLastUpdatePayload()!['players.plr_alice.pcBox'] as Array<{
        happiness: number;
      }>;
      expect(box2[0].happiness).toBe(3);
    });

    it('aborts write when pokemon is missing from pcBox', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await updateRoomPcBoxPokemonTransaction(
        'pika-4821',
        'plr_alice',
        'missing-id',
        { nickname: 'Nobody' },
      );
      expect(res.ok).toBe(false);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('sendRoomMasterRequestTransaction', () => {
    it('returns false with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const req = createMasterActionRequest({
        kind: 'skill_check',
        subject: 'trainer',
        targetPlayerIds: ['plr_alice'],
        reason: 'Tiro Percezione',
      });
      const ok = await sendRoomMasterRequestTransaction(' pika-4821 ', req);
      expect(ok).toBe(false);
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('publishes masterRequest, logs it, and activates arena only for arena_reaction/switch_pokemon', async () => {
      const skillReq = createMasterActionRequest({
        kind: 'skill_check',
        subject: 'trainer',
        targetPlayerIds: ['plr_alice'],
        reason: 'Tiro Percezione',
      });
      const tx1 = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      expect(await sendRoomMasterRequestTransaction('pika-4821', skillReq)).toBe(true);
      const payload1 = tx1.getLastUpdatePayload()!;
      expect(payload1.masterRequest).toEqual(skillReq);
      expect('arena.battleStatus' in payload1).toBe(false);
      expect(Array.isArray(payload1['arena.combatLog'])).toBe(true);
      expect(typeof payload1.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload1);

      const reactionReq = createMasterActionRequest({
        kind: 'arena_reaction',
        reaction: 'dodge',
        subject: 'pokemon',
        targetPlayerIds: ['plr_alice'],
        reason: 'Scegli reazione!',
      });
      const tx2 = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      expect(await sendRoomMasterRequestTransaction('pika-4821', reactionReq)).toBe(true);
      expect(tx2.getLastUpdatePayload()!['arena.battleStatus']).toBe('active');
    });
  });

  describe('completeRoomMasterRequestTransaction', () => {
    it('does nothing when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      await completeRoomMasterRequestTransaction(
        ' pika-4821 ',
        'req-1',
        'plr_alice',
        'Alice',
      );
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('marks matching request as completed by player and appends check log', async () => {
      const activeReq = createMasterActionRequest({
        kind: 'skill_check',
        subject: 'trainer',
        targetPlayerIds: ['plr_alice'],
        reason: 'Tiro Atletica',
      });
      const doc = makeTestRoomDoc({ masterRequest: activeReq });
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      await completeRoomMasterRequestTransaction(
        'pika-4821',
        activeReq.id,
        'plr_alice',
        'Alice',
        '3 successi',
      );

      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect((payload.masterRequest as { completedBy: string[] }).completedBy).toContain(
        'plr_alice',
      );
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when requestId mismatches or player already completed it', async () => {
      const activeReq = {
        ...createMasterActionRequest({
          kind: 'skill_check',
          subject: 'trainer',
          targetPlayerIds: ['plr_alice'],
          reason: 'Tiro',
        }),
        completedBy: ['plr_bob'],
      };

      const txMismatch = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc({ masterRequest: activeReq }),
      );
      await completeRoomMasterRequestTransaction(
        'pika-4821',
        'wrong-id',
        'plr_alice',
        'Alice',
      );
      expect(txMismatch.txUpdate).not.toHaveBeenCalled();

      const txDuplicate = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc({ masterRequest: activeReq }),
      );
      await completeRoomMasterRequestTransaction(
        'pika-4821',
        activeReq.id,
        'plr_bob',
        'Bob',
      );
      expect(txDuplicate.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('clearRoomMasterRequestTransaction', () => {
    it('returns false with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const ok = await clearRoomMasterRequestTransaction(' pika-4821 ');
      expect(ok).toBe(false);
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('returns true with zero writes when there is no active masterRequest', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc({ masterRequest: null }),
      );
      const ok = await clearRoomMasterRequestTransaction('pika-4821');
      expect(ok).toBe(true);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('clears active masterRequest and appends closure log', async () => {
      const activeReq = createMasterActionRequest({
        kind: 'skill_check',
        subject: 'trainer',
        targetPlayerIds: ['plr_alice'],
        reason: 'Tiro',
      });
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc({ masterRequest: activeReq }),
      );
      const ok = await clearRoomMasterRequestTransaction('pika-4821');
      expect(ok).toBe(true);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(payload.masterRequest).toBeNull();
      expect(Array.isArray(payload['arena.combatLog'])).toBe(true);
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });
  });
});
