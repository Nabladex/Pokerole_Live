import { describe, expect, it } from 'vitest';
import { makeTestRoomDoc } from '../firestoreTestHarness';
import {
  applyAdvanceExtendedCheckRoundInRoomDoc,
  applyCampaignJournalInRoomDoc,
  applyCloseExtendedCheckInRoomDoc,
  applyStartExtendedCheckInRoomDoc,
} from './progression';

describe('roomHelpers/progression', () => {
  describe('applyAdvanceExtendedCheckRoundInRoomDoc', () => {
    it('returns ok:false when no extendedCheck is active', () => {
      const doc = makeTestRoomDoc({ extendedCheck: null });
      const res = applyAdvanceExtendedCheckRoundInRoomDoc(doc, 1700000000000);
      expect(res.ok).toBe(false);
      expect(res.extendedCheck).toBeNull();
    });

    it('advances round and marks failed when exceeding maxRounds', () => {
      const base = makeTestRoomDoc();
      const started = applyStartExtendedCheckInRoomDoc(
        base,
        { title: 'Scalata', targetSuccesses: 5, maxRounds: 2 },
        1700000000000,
      );
      const docWithCheck = makeTestRoomDoc({ extendedCheck: started.extendedCheck });

      const r2 = applyAdvanceExtendedCheckRoundInRoomDoc(docWithCheck, 1700000001000);
      expect(r2.ok).toBe(true);
      expect(r2.extendedCheck?.currentRound).toBe(2);
      expect(r2.extendedCheck?.status).toBe('active');

      const docRound2 = makeTestRoomDoc({ extendedCheck: r2.extendedCheck });
      const r3 = applyAdvanceExtendedCheckRoundInRoomDoc(docRound2, 1700000002000);
      expect(r3.ok).toBe(true);
      expect(r3.extendedCheck?.status).toBe('failed');
      expect(r3.firestoreFields?.extendedCheck).toEqual(r3.extendedCheck);
    });
  });

  describe('applyCloseExtendedCheckInRoomDoc', () => {
    it('returns ok:false when no extendedCheck exists and closes active check otherwise', () => {
      const empty = makeTestRoomDoc({ extendedCheck: null });
      expect(applyCloseExtendedCheckInRoomDoc(empty, 'succeeded', 1700000000000)).toEqual({
        ok: false,
        extendedCheck: null,
      });

      const started = applyStartExtendedCheckInRoomDoc(
        empty,
        { title: 'Disinnesco', targetSuccesses: 4 },
        1700000000000,
      );
      const docWithCheck = makeTestRoomDoc({ extendedCheck: started.extendedCheck });
      const closed = applyCloseExtendedCheckInRoomDoc(
        docWithCheck,
        'succeeded',
        1700000005000,
      );
      expect(closed.ok).toBe(true);
      expect(closed.extendedCheck?.status).toBe('succeeded');
      expect(closed.extendedCheck?.closedAt).toBe(1700000005000);
      expect(closed.firestoreFields?.updatedAt).toBe(1700000005000);
    });
  });

  describe('applyCampaignJournalInRoomDoc', () => {
    it('normalizes journal fields and stamps updatedAt', () => {
      const doc = makeTestRoomDoc();
      const res = applyCampaignJournalInRoomDoc(
        doc,
        {
          pinnedSummary: 'Verso Celestopoli',
          objectives: [{ id: 'obj-1', text: 'Sfida Misty', completed: false }],
          entries: [
            {
              id: 'ent-1',
              title: 'Sessione 1',
              body: 'Arrivo in città',
              category: 'recap',
              updatedAt: 1700000000000,
            },
          ],
          updatedAt: 0,
        },
        1700000009000,
      );

      expect(res.campaignJournal.pinnedSummary).toBe('Verso Celestopoli');
      expect(res.campaignJournal.objectives).toHaveLength(1);
      expect(res.campaignJournal.entries).toHaveLength(1);
      expect(res.campaignJournal.updatedAt).toBe(1700000009000);
      expect(res.firestoreFields.campaignJournal).toEqual(res.campaignJournal);
      expect(res.firestoreFields.updatedAt).toBe(1700000009000);
    });
  });
});
