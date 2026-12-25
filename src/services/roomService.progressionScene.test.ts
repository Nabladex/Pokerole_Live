import { beforeEach, describe, expect, it, vi } from 'vitest';
import pokedexData from '../../public/data/pokedex.json';
import { createContestState } from '../engine';
import type { CampaignJournalState, PokemonEgg, PokemonSpecies } from '../types';
import {
  assertNoUndefinedDeep,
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
  advanceRoomExtendedCheckRoundTransaction,
  awardRoomPlayerBadgeTransaction,
  awardRoomPlayerRibbonTransaction,
  clearRoomExtendedCheckTransaction,
  closeRoomExtendedCheckTransaction,
  markRoomPokedexTransaction,
  removeRoomEggTransaction,
  rollRoomContestIntroTransaction,
  runRoomManualNewDayTickTransaction,
  saveRoomCampaignJournalTransaction,
  setRoomSceneClockTransaction,
  startRoomExtendedCheckTransaction,
  submitRoomExtendedCheckContributionTransaction,
} from './roomService';
import { applyStartExtendedCheckInRoomDoc } from './roomHelpers';

const speciesMap = Object.fromEntries(
  (pokedexData as PokemonSpecies[]).map((s) => [s.id, s]),
) as Record<string, PokemonSpecies>;

describe('roomService progression, extended checks, eggs, journal, contest, and scene transactions', () => {
  beforeEach(() => {
    resetFirestoreAndAuthMocks(firestoreMocks);
  });

  describe('markRoomPokedexTransaction', () => {
    it('returns null with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await markRoomPokedexTransaction(' pika-4821 ', 'plr_alice', {
        seenSpeciesIds: ['pikachu'],
      });
      expect(res).toBeNull();
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('marks seen and caught species for a player or all players and writes updatedAt', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await markRoomPokedexTransaction('pika-4821', 'all', {
        seenSpeciesIds: ['pikachu'],
        caughtSpeciesIds: ['eevee'],
      });
      expect(res?.updatedPlayerIds.length).toBeGreaterThanOrEqual(2);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when no player matches targetPlayerId', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await markRoomPokedexTransaction('pika-4821', 'plr_unknown', {
        seenSpeciesIds: ['pikachu'],
      });
      expect(res).toEqual({ updatedPlayerIds: [] });
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('awardRoomPlayerBadgeTransaction', () => {
    it('returns null with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await awardRoomPlayerBadgeTransaction(
        ' pika-4821 ',
        'plr_alice',
        'Medaglia Sasso',
      );
      expect(res).toBeNull();
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('awards a badge to player and writes updatedAt', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await awardRoomPlayerBadgeTransaction(
        'pika-4821',
        'plr_alice',
        'Medaglia Sasso',
      );
      expect(res).toEqual({ ok: true, added: true, totalBadges: 1 });
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(payload['players.plr_alice.badges']).toBe(1);
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when target player is missing', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await awardRoomPlayerBadgeTransaction(
        'pika-4821',
        'plr_missing',
        'Medaglia Sasso',
      );
      expect(res?.ok).toBe(false);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('awardRoomPlayerRibbonTransaction', () => {
    it('returns null with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await awardRoomPlayerRibbonTransaction(
        ' pika-4821 ',
        'plr_alice',
        'Fiocco Bellezza',
      );
      expect(res).toBeNull();
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('awards a ribbon to player and writes updatedAt', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await awardRoomPlayerRibbonTransaction(
        'pika-4821',
        'plr_alice',
        'Fiocco Bellezza',
      );
      expect(res).toEqual({ ok: true, added: true, totalRibbons: 1 });
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(payload['players.plr_alice.ribbons']).toEqual(['Fiocco Bellezza']);
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when target player is missing', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await awardRoomPlayerRibbonTransaction(
        'pika-4821',
        'plr_missing',
        'Fiocco Bellezza',
      );
      expect(res?.ok).toBe(false);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('extended check transactions', () => {
    it('startRoomExtendedCheckTransaction handles missing room and starts check', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const missingRes = await startRoomExtendedCheckTransaction(' pika-4821 ', {
        title: 'Ripara il ponte',
        targetSuccesses: 5,
        maxRounds: 3,
      });
      expect(missingRes).toBeNull();
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const started = await startRoomExtendedCheckTransaction('pika-4821', {
        title: 'Ripara il ponte',
        targetSuccesses: 5,
        maxRounds: 3,
      });
      expect(started?.title).toBe('Ripara il ponte');
      expect(started?.status).toBe('active');
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('submitRoomExtendedCheckContributionTransaction handles missing room, guard, and valid contribution', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await submitRoomExtendedCheckContributionTransaction(' pika-4821 ', {
          playerId: 'plr_alice',
          playerName: 'Alice',
          actorName: 'Alice',
          diceRolled: 4,
          successes: 2,
        }),
      ).toBeNull();
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const guardTx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc({ extendedCheck: null }),
      );
      expect(
        await submitRoomExtendedCheckContributionTransaction('pika-4821', {
          playerId: 'plr_alice',
          playerName: 'Alice',
          actorName: 'Alice',
          diceRolled: 4,
          successes: 2,
        }),
      ).toBeNull();
      expect(guardTx.txUpdate).not.toHaveBeenCalled();

      const baseDoc = makeTestRoomDoc();
      const started = applyStartExtendedCheckInRoomDoc(
        baseDoc,
        { title: 'Indagine', targetSuccesses: 5, maxRounds: 3 },
        2000,
      );
      const activeDoc = makeTestRoomDoc({ extendedCheck: started.extendedCheck });
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, activeDoc);

      const updated = await submitRoomExtendedCheckContributionTransaction(
        'pika-4821',
        {
          playerId: 'plr_alice',
          playerName: 'Alice',
          actorName: 'Alice',
          diceRolled: 4,
          successes: 3,
        },
      );
      expect(updated?.currentSuccesses).toBe(3);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      assertNoUndefinedDeep(tx.getLastUpdatePayload());
    });

    it('advanceRoomExtendedCheckRoundTransaction handles missing room, guard, and valid advance', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(await advanceRoomExtendedCheckRoundTransaction(' pika-4821 ')).toBeNull();
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const guardTx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc({ extendedCheck: null }),
      );
      expect(await advanceRoomExtendedCheckRoundTransaction('pika-4821')).toBeNull();
      expect(guardTx.txUpdate).not.toHaveBeenCalled();

      const started = applyStartExtendedCheckInRoomDoc(
        makeTestRoomDoc(),
        { title: 'Indagine', targetSuccesses: 5, maxRounds: 3 },
        2000,
      );
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc({ extendedCheck: started.extendedCheck }),
      );
      const next = await advanceRoomExtendedCheckRoundTransaction('pika-4821');
      expect(next?.currentRound).toBe(2);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      assertNoUndefinedDeep(tx.getLastUpdatePayload());
    });

    it('closeRoomExtendedCheckTransaction handles missing room, guard, and forced closure', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await closeRoomExtendedCheckTransaction(' pika-4821 ', 'succeeded'),
      ).toBeNull();
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const guardTx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc({ extendedCheck: null }),
      );
      expect(
        await closeRoomExtendedCheckTransaction('pika-4821', 'failed'),
      ).toBeNull();
      expect(guardTx.txUpdate).not.toHaveBeenCalled();

      const started = applyStartExtendedCheckInRoomDoc(
        makeTestRoomDoc(),
        { title: 'Indagine', targetSuccesses: 5, maxRounds: 3 },
        2000,
      );
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc({ extendedCheck: started.extendedCheck }),
      );
      const closed = await closeRoomExtendedCheckTransaction('pika-4821', 'succeeded');
      expect(closed?.status).toBe('succeeded');
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      assertNoUndefinedDeep(tx.getLastUpdatePayload());
    });

    it('clearRoomExtendedCheckTransaction handles missing room and clears extendedCheck to null', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      await clearRoomExtendedCheckTransaction(' pika-4821 ');
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      await clearRoomExtendedCheckTransaction('pika-4821');
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(payload.extendedCheck).toBeNull();
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });
  });

  describe('runRoomManualNewDayTickTransaction', () => {
    const newDayOptions = {
      days: 1,
      applyLongRest: true,
      rechargeKeyStone: true,
      advanceDaycare: false,
      healLethalDamage: false,
      consumeRations: false,
      advanceEggs: true,
      triggerHoneyGather: false,
      triggerRegenerator: false,
      triggerPickup: false,
    };

    it('returns null with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await runRoomManualNewDayTickTransaction(' pika-4821 ', {
        targetPlayerIds: ['plr_alice'],
        options: newDayOptions,
        speciesMap,
      });
      expect(res).toBeNull();
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('ticks new day for players and writes updatedAt without undefined', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const report = await runRoomManualNewDayTickTransaction('pika-4821', {
        targetPlayerIds: ['plr_alice'],
        options: newDayOptions,
        speciesMap,
      });
      expect(report).not.toBeNull();
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(payload.lastNewDayReport).toBeDefined();
      expect(payload.sceneClock).toBeDefined();
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });
  });

  describe('removeRoomEggTransaction', () => {
    it('returns false with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await removeRoomEggTransaction(' pika-4821 ', 'plr_alice', 'egg-1'),
      ).toBe(false);
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('removes an existing egg and writes updatedAt', async () => {
      const egg: PokemonEgg = {
        id: 'egg-1',
        label: 'Uovo misterioso',
        speciesId: 'togepi',
        totalDays: 5,
        daysRemaining: 3,
        createdAt: 1000,
      };
      const doc = makeTestRoomDoc();
      doc.players.plr_alice.eggs = [egg];
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      expect(await removeRoomEggTransaction('pika-4821', 'plr_alice', 'egg-1')).toBe(
        true,
      );
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(payload['players.plr_alice.eggs']).toEqual([]);
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('aborts write when eggId is not found', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      expect(
        await removeRoomEggTransaction('pika-4821', 'plr_alice', 'missing-egg'),
      ).toBe(false);
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });
  });

  describe('saveRoomCampaignJournalTransaction', () => {
    it('returns null with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const journal: CampaignJournalState = {
        pinnedSummary: '',
        objectives: [],
        entries: [],
        updatedAt: 2000,
      };
      expect(
        await saveRoomCampaignJournalTransaction(' pika-4821 ', journal),
      ).toBeNull();
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('persists campaign journal and writes updatedAt', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const journal: CampaignJournalState = {
        pinnedSummary: 'Capitolo 1',
        objectives: [],
        entries: [
          {
            id: 'note-1',
            title: 'Sessione 1',
            body: 'Arrivo a Plumbeopoli.',
            category: 'recap',
            updatedAt: 2000,
          },
        ],
        updatedAt: 2000,
      };
      const saved = await saveRoomCampaignJournalTransaction('pika-4821', journal);
      expect(saved?.entries).toHaveLength(1);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });
  });

  describe('rollRoomContestIntroTransaction', () => {
    it('returns missing-room error with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await rollRoomContestIntroTransaction(' pika-4821 ', 'part-1');
      expect(res).toEqual({
        ok: false,
        activeContest: null,
        errorIt: 'Stanza non trovata.',
      });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('rolls intro for a valid contest participant and aborts when no contest is active', async () => {
      const guardTx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc({ activeContest: null }),
      );
      const guardRes = await rollRoomContestIntroTransaction('pika-4821', 'part-1');
      expect(guardRes.ok).toBe(false);
      expect(guardTx.txUpdate).not.toHaveBeenCalled();

      const contest = createContestState({
        title: 'Gara di Cuoripoli',
        category: 'beauty',
        rank: 'rookie',
        participants: [
          {
            id: 'part-1',
            refId: 'plr_alice:starter-bulbasaur',
            name: 'Bulba Alice',
            speciesId: 'bulbasaur',
            ownerPlayerId: 'plr_alice',
            ownerName: 'Alice',
            socialStats: {
              tough: 2,
              cool: 2,
              beauty: 3,
              cute: 2,
              clever: 2,
            },
            performSkill: 2,
          },
        ],
      });
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc({ activeContest: contest }),
      );
      const res = await rollRoomContestIntroTransaction('pika-4821', 'part-1', {
        bonusDice: 1,
        advancePhaseWhenAllDone: true,
      });
      expect(res.ok).toBe(true);
      expect(res.activeContest?.participants[0].introCompleted).toBe(true);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      assertNoUndefinedDeep(tx.getLastUpdatePayload());
    });
  });

  describe('setRoomSceneClockTransaction', () => {
    it('returns false with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const ok = await setRoomSceneClockTransaction(' pika-4821 ', {
        day: 2,
        timeOfDay: 'night',
      });
      expect(ok).toBe(false);
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('merges and normalizes sceneClock patch and writes updatedAt', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const ok = await setRoomSceneClockTransaction('pika-4821', {
        day: 4,
        timeOfDay: 'night',
      });
      expect(ok).toBe(true);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect((payload.sceneClock as { day: number; timeOfDay: string }).day).toBe(4);
      expect((payload.sceneClock as { day: number; timeOfDay: string }).timeOfDay).toBe(
        'night',
      );
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });
  });
});
