import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultTurnTracker } from '../engine';
import type { PendingEntryAbilityPrompt, PendingReactionPrompt } from '../types';
import {
  assertNoUndefinedDeep,
  makeTestNpcTrainer,
  makeTestPokemon,
  makeTestRoomDoc,
  resetFirestoreAndAuthMocks,
  setupMissingRoomTransaction,
  setupTransactionDoc,
} from './firestoreTestHarness';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(async () => undefined),
  onSnapshot: vi.fn(),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    runTransaction: firestoreMocks.runTransaction,
    updateDoc: firestoreMocks.updateDoc,
    deleteDoc: firestoreMocks.deleteDoc,
    onSnapshot: firestoreMocks.onSnapshot,
  };
});

import {
  adjustRoomCombatantActionCountTransaction,
  appendRoomCombatLogTransaction,
  applyRoomBatonPassSwitchTransaction,
  applyRoomEntryAbilityPromptTransaction,
  applyRoomMoveStatChangeTransaction,
  clearRoomPendingReactionsTransaction,
  commitRoomCombatHitResolutionTransaction,
  commitRoomCombatantSwitchTransaction,
  commitRoomMultiTargetCombatHitTransaction,
  completeRoomBattleWithRewardsTransaction,
  deployRoomMultiKoReplacementsTransaction,
  deployRoomNpcReplacementTransaction,
  dismissRoomEntryAbilityPromptTransaction,
  enqueueRoomEntryAbilityPromptsTransaction,
  mutateRoomWildRosterTransaction,
  recordRoomBallFetchTransaction,
  removeRoomNpcTrainerTransaction,
  resolveRoomPendingReactionByIdTransaction,
  saveWildBatchToRoomTransaction,
  sendWildToRoomArenaTransaction,
  setRoomBattleFormationTransaction,
  setRoomPendingReactionsTransaction,
  updateRoomBattlefieldTransaction,
  updateRoomTurnTrackerTransaction,
  validateAndApplyRoomIntent,
} from './roomService';
import { createPendingReactionPrompt, makeCombatantRef } from './roomHelpers';

function makeEntryPrompt(
  overrides: Partial<PendingEntryAbilityPrompt> = {},
): PendingEntryAbilityPrompt {
  return {
    id: 'entry-1',
    combatantRefId: 'plr_alice:starter-bulbasaur',
    pokemonId: 'starter-bulbasaur',
    pokemonName: 'Bulba Alice',
    side: 'attacker',
    abilityId: 'intimidate',
    abilityNameIt: 'Prepotenza',
    effectKind: 'intimidate',
    summaryIt: 'Riduce la Forza del bersaglio di -1.',
    ...overrides,
  };
}

function makeReactionPrompt(
  overrides: Partial<PendingReactionPrompt> = {},
): PendingReactionPrompt {
  return {
    ...createPendingReactionPrompt({
      attackerRefId: 'plr_alice:starter-bulbasaur',
      attackerName: 'Bulba Alice',
      defenderRefId: 'wild:wild-rattata',
      defenderName: 'Rattata Selvatico',
      moveId: 'tackle',
      moveName: 'Azione',
      accuracySuccesses: 3,
    }),
    ...overrides,
  };
}

describe('roomService combat, arena, NPC, and wild roster transactions', () => {
  beforeEach(() => {
    resetFirestoreAndAuthMocks(firestoreMocks);
    firestoreMocks.deleteDoc.mockReset();
    firestoreMocks.deleteDoc.mockResolvedValue(undefined);
  });

  describe('applyRoomMoveStatChangeTransaction', () => {
    it('returns unchanged fallback with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await applyRoomMoveStatChangeTransaction(
        ' pika-4821 ',
        'attacker',
        'strength',
        1,
      );
      expect(res).toEqual({ changed: false, netValue: 0, buff: 0, debuff: 0 });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('updates attacker and defender stat channels with updatedAt', async () => {
      const txAtt = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const resAtt = await applyRoomMoveStatChangeTransaction(
        'pika-4821',
        'attacker',
        'strength',
        2,
      );
      expect(resAtt.changed).toBe(true);
      expect(resAtt.netValue).toBe(2);
      const payloadAtt = txAtt.getLastUpdatePayload()!;
      expect(payloadAtt['arena.attackerModifiers.strength']).toBe(2);
      expect(typeof payloadAtt.updatedAt).toBe('number');
      assertNoUndefinedDeep(payloadAtt);

      const txDef = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const resDef = await applyRoomMoveStatChangeTransaction(
        'pika-4821',
        'defender',
        'defense',
        -1,
      );
      expect(resDef.changed).toBe(true);
      expect(resDef.netValue).toBe(-1);
      expect(txDef.getLastUpdatePayload()!['arena.defenderModifiers.defense']).toBe(-1);
    });
  });

  describe('appendRoomCombatLogTransaction', () => {
    it('does nothing when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      await appendRoomCombatLogTransaction(' pika-4821 ', 'info', 'Test log');
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('prepends log entry and caps arena.combatLog at 40 entries', async () => {
      const doc = makeTestRoomDoc();
      doc.arena.combatLog = Array.from({ length: 40 }, (_, i) => ({
        id: `old-${i}`,
        timestamp: '10:00:00',
        round: 1,
        kind: 'info' as const,
        text: `Old ${i}`,
      }));
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      await appendRoomCombatLogTransaction('pika-4821', 'damage', 'Colpo critico!');
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      const nextLog = payload['arena.combatLog'] as Array<{ text: string; kind: string }>;
      expect(nextLog).toHaveLength(40);
      expect(nextLog[0].text).toBe('Colpo critico!');
      expect(nextLog[0].kind).toBe('damage');
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });
  });

  describe('mutateRoomWildRosterTransaction & saveWildBatchToRoomTransaction', () => {
    it('mutateRoomWildRosterTransaction handles missing room and updates wildRoster with optional arenaPatch', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await mutateRoomWildRosterTransaction(' pika-4821 ', (prev) => ({
          nextWild: prev,
        })),
      ).toBe(false);
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const added = makeTestPokemon('wild-zubat', 'Zubat', {
        speciesId: 'zubat',
        isWild: true,
      });
      const ok = await mutateRoomWildRosterTransaction('pika-4821', (prev) => ({
        nextWild: [...prev, added],
        arenaPatch: { 'arena.battleStatus': 'active' },
      }));
      expect(ok).toBe(true);
      const payload = tx.getLastUpdatePayload()!;
      expect(payload.wildRoster).toHaveLength(2);
      expect(payload['arena.battleStatus']).toBe('active');
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('saveWildBatchToRoomTransaction short-circuits on empty batch and merges non-empty batch', async () => {
      expect(await saveWildBatchToRoomTransaction('pika-4821', [])).toBe(true);
      expect(firestoreMocks.runTransaction).not.toHaveBeenCalled();

      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const wild = makeTestPokemon('wild-geodude', 'Geodude', {
        speciesId: 'geodude',
        isWild: true,
      });
      expect(await saveWildBatchToRoomTransaction(' pika-4821 ', [wild])).toBe(true);
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      expect(tx.getLastUpdatePayload()!.wildRoster).toHaveLength(2);
    });
  });

  describe('sendWildToRoomArenaTransaction', () => {
    it('returns false with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const wild = makeTestPokemon('wild-onix', 'Onix', { isWild: true });
      expect(
        await sendWildToRoomArenaTransaction(' pika-4821 ', wild, 'Master Oak'),
      ).toBe(false);
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('merges wild pokemon, activates arena, and resets defender battle state', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const wild = makeTestPokemon('wild-onix', 'Onix', { isWild: true });
      expect(
        await sendWildToRoomArenaTransaction('pika-4821', wild, 'Master Oak'),
      ).toBe(true);
      const payload = tx.getLastUpdatePayload()!;
      expect(payload['arena.battleStatus']).toBe('active');
      expect(payload['arena.defenderId']).toBe(makeCombatantRef('wild', 'wild-onix'));
      expect(payload['arena.defenderActionNumber']).toBe(1);
      expect(payload['arena.round']).toBe(1);
      expect((payload.liveBattle as { lastActorName?: string }).lastActorName).toBe(
        'Master Oak',
      );
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });
  });

  describe('updateRoomTurnTrackerTransaction', () => {
    it('does nothing when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      await updateRoomTurnTrackerTransaction(' pika-4821 ', {
        tracker: createDefaultTurnTracker(),
      });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('writes tracker, activates battleStatus, clamps round/actions, clears pendingReactions, and appends log', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const tracker = { ...createDefaultTurnTracker(), active: true };
      await updateRoomTurnTrackerTransaction('pika-4821', {
        tracker,
        round: 0,
        attackerId: 'plr_alice:starter-bulbasaur',
        defenderId: 'wild:wild-rattata',
        attackerActionNumber: 0,
        defenderActionNumber: 2,
        pendingReaction: null,
        logEntry: { kind: 'info', text: 'Nuovo turno' },
      });
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(payload['arena.battleStatus']).toBe('active');
      expect(payload['arena.round']).toBe(1);
      expect(payload['arena.attackerActionNumber']).toBe(1);
      expect(payload['arena.defenderActionNumber']).toBe(2);
      expect(payload['arena.pendingReaction']).toBeNull();
      expect(payload['arena.pendingReactions']).toEqual([]);
      expect(Array.isArray(payload['arena.combatLog'])).toBe(true);
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });
  });

  describe('adjustRoomCombatantActionCountTransaction', () => {
    it('returns null with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await adjustRoomCombatantActionCountTransaction(
          ' pika-4821 ',
          'plr_alice:starter-bulbasaur',
          { delta: 1 },
        ),
      ).toBeNull();
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('adjusts action count via delta or count and updates matching attacker/defender action number', async () => {
      const doc = makeTestRoomDoc();
      doc.arena.turnTracker = {
        ...createDefaultTurnTracker(),
        active: true,
        entries: [
          {
            refId: 'plr_alice:starter-bulbasaur',
            displayName: 'Bulba Alice',
            side: 'players',
            baseInitiative: 5,
            initiativeDie: 0,
            initiativeTotal: 5,
            actionsUsed: 0,
            turnCompleted: false,
          },
        ],
      };

      const tx1 = setupTransactionDoc(firestoreMocks.runTransaction, doc);
      const next1 = await adjustRoomCombatantActionCountTransaction(
        'pika-4821',
        'plr_alice:starter-bulbasaur',
        { delta: 1 },
      );
      expect(next1?.entries[0].actionsUsed).toBe(1);
      expect(tx1.getLastUpdatePayload()!['arena.attackerActionNumber']).toBe(2);
      assertNoUndefinedDeep(tx1.getLastUpdatePayload());

      const tx2 = setupTransactionDoc(firestoreMocks.runTransaction, doc);
      const next2 = await adjustRoomCombatantActionCountTransaction(
        'pika-4821',
        'plr_alice:starter-bulbasaur',
        { count: 2 },
      );
      expect(next2?.entries[0].actionsUsed).toBe(2);
      expect(tx2.txUpdate).toHaveBeenCalledTimes(1);
    });
  });

  describe('commitRoomCombatHitResolutionTransaction', () => {
    it('returns null with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await commitRoomCombatHitResolutionTransaction(' pika-4821 ', {}),
      ).toBeNull();
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('commits combat hit resolution and writes updatedAt without undefined', async () => {
      const doc = makeTestRoomDoc();
      const damagedWild = { ...doc.wildRoster[0], currentHp: 2 };
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const res = await commitRoomCombatHitResolutionTransaction('pika-4821', {
        defenderPokemon: damagedWild,
        weather: 'sunny',
        clearPendingReaction: true,
      });
      expect(res).not.toBeNull();
      expect(res?.nextWeather).toBe('sunny');
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });
  });

  describe('entry ability prompt transactions', () => {
    it('enqueueRoomEntryAbilityPromptsTransaction handles missing room and enqueues prompts', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await enqueueRoomEntryAbilityPromptsTransaction(
          ' pika-4821 ',
          makeEntryPrompt(),
        ),
      ).toEqual([]);
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const queue = await enqueueRoomEntryAbilityPromptsTransaction(
        'pika-4821',
        makeEntryPrompt(),
      );
      expect(queue).toHaveLength(1);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      assertNoUndefinedDeep(tx.getLastUpdatePayload());
    });

    it('dismissRoomEntryAbilityPromptTransaction handles missing room and dismisses prompt by id', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await dismissRoomEntryAbilityPromptTransaction(' pika-4821 ', 'entry-1'),
      ).toEqual([]);
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const doc = makeTestRoomDoc();
      doc.arena.pendingEntryAbilities = [makeEntryPrompt()];
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const queue = await dismissRoomEntryAbilityPromptTransaction(
        'pika-4821',
        'entry-1',
      );
      expect(queue).toEqual([]);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      assertNoUndefinedDeep(tx.getLastUpdatePayload());
    });

    it('applyRoomEntryAbilityPromptTransaction handles missing room, not-found guard, and valid application', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await applyRoomEntryAbilityPromptTransaction(' pika-4821 ', 'entry-1'),
      ).toBeNull();
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const guardTx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const guardRes = await applyRoomEntryAbilityPromptTransaction(
        'pika-4821',
        'unknown-prompt',
      );
      expect(guardRes?.applied).toBe(false);
      expect(guardTx.txUpdate).not.toHaveBeenCalled();

      const doc = makeTestRoomDoc();
      doc.arena.pendingEntryAbilities = [makeEntryPrompt()];
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const appliedRes = await applyRoomEntryAbilityPromptTransaction(
        'pika-4821',
        'entry-1',
      );
      expect(appliedRes?.applied).toBe(true);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      assertNoUndefinedDeep(tx.getLastUpdatePayload());
    });
  });

  describe('deployRoomNpcReplacementTransaction', () => {
    it('returns missing-room error with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await deployRoomNpcReplacementTransaction(' pika-4821 ', {
        npcTrainerId: 'npc-1',
        nextPokemonId: 'npc-1-p1',
        slot: 'defender',
      });
      expect(res).toEqual({ ok: false, reason: 'Stanza non trovata.' });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('deploys NPC replacement and aborts when NPC trainer is missing', async () => {
      const guardTx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc({ npcRoster: [] }),
      );
      const guardRes = await deployRoomNpcReplacementTransaction('pika-4821', {
        npcTrainerId: 'npc-missing',
        nextPokemonId: 'npc-missing-p1',
        slot: 'defender',
      });
      expect(guardRes.ok).toBe(false);
      expect(guardTx.txUpdate).not.toHaveBeenCalled();

      const npc = makeTestNpcTrainer('npc-1', 'Gary');
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc({ npcRoster: [npc] }),
      );
      const res = await deployRoomNpcReplacementTransaction('pika-4821', {
        npcTrainerId: 'npc-1',
        nextPokemonId: 'npc-1-p1',
        slot: 'defender',
      });
      expect(res.ok).toBe(true);
      expect(res.nextPokemon?.instanceId).toBe('npc-1-p1');
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      assertNoUndefinedDeep(tx.getLastUpdatePayload());
    });
  });

  describe('completeRoomBattleWithRewardsTransaction', () => {
    it('returns null with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await completeRoomBattleWithRewardsTransaction(' pika-4821 ', {
          grantRewards: true,
          moneyDelta: 200,
          cleanArena: true,
        }),
      ).toBeNull();
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('grants battle rewards, cleans arena, and writes updatedAt', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const res = await completeRoomBattleWithRewardsTransaction('pika-4821', {
        grantRewards: true,
        moneyDelta: 300,
        trainingPointsDelta: 1,
        grantVictory: true,
        targetPlayerIds: ['plr_alice'],
        participantPokemonIds: ['starter-bulbasaur'],
        cleanArena: true,
        logMessage: 'Vittoria!',
      });
      expect(res).not.toBeNull();
      expect(res?.affectedPlayerIds).toContain('plr_alice');
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });
  });

  describe('multi-reaction batch transactions', () => {
    it('setRoomPendingReactionsTransaction handles missing room and writes batch', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await setRoomPendingReactionsTransaction(' pika-4821 ', [
          makeReactionPrompt(),
        ]),
      ).toBeNull();
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const p1 = makeReactionPrompt({ id: 'rx-1', batchId: 'batch-1' });
      const arena = await setRoomPendingReactionsTransaction(
        'pika-4821',
        [p1],
        { kind: 'info', text: 'Reazioni 2v2' },
      );
      expect(arena?.pendingReactions).toHaveLength(1);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const batchPayload = tx.getLastUpdatePayload()!;
      expect((batchPayload['arena.pendingReaction'] as { id: string }).id).toBe(
        p1.id,
      );
      expect(
        (batchPayload['arena.pendingReactions'] as Array<{ id: string }>).map(
          (p) => p.id,
        ),
      ).toEqual([p1.id]);
      assertNoUndefinedDeep(batchPayload);
    });

    it('resolveRoomPendingReactionByIdTransaction handles missing room, guard, clearAfterResolve, and legacy single-field recovery', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await resolveRoomPendingReactionByIdTransaction(' pika-4821 ', {
          promptId: 'rx-1',
          choice: 'dodge',
        }),
      ).toBeNull();
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const guardTx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const guardRes = await resolveRoomPendingReactionByIdTransaction(
        'pika-4821',
        { promptId: 'nonexistent', choice: 'dodge' },
      );
      expect(guardRes?.updated).toBe(false);
      expect(guardRes?.prompt).toBeNull();
      expect(guardTx.txUpdate).not.toHaveBeenCalled();

      const doc = makeTestRoomDoc();
      const prompt = makeReactionPrompt({ id: 'rx-1', batchId: 'batch-1' });
      doc.arena.pendingReactions = [prompt];
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const res = await resolveRoomPendingReactionByIdTransaction('pika-4821', {
        promptId: 'rx-1',
        choice: 'dodge',
        reactionSuccesses: 2,
      });
      expect(res?.updated).toBe(true);
      expect(res?.prompt?.status).toBe('resolved');
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      assertNoUndefinedDeep(tx.getLastUpdatePayload());

      // Already-resolved prompt returns existing prompt without writing to Firestore
      const resolvedDoc = makeTestRoomDoc();
      resolvedDoc.arena.pendingReactions = [res!.prompt!];
      const resolvedTx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        resolvedDoc,
      );
      const noopRes = await resolveRoomPendingReactionByIdTransaction(
        'pika-4821',
        { promptId: 'rx-1', choice: 'clash' },
      );
      expect(noopRes?.updated).toBe(false);
      expect(noopRes?.prompt?.id).toBe('rx-1');
      expect(noopRes?.prompt?.status).toBe('resolved');
      expect(resolvedTx.txUpdate).not.toHaveBeenCalled();

      // Legacy room holding only arena.pendingReaction recovers and clears both fields with clearAfterResolve
      const legacyDoc = makeTestRoomDoc();
      const legacyPrompt = makeReactionPrompt({ id: 'rx-legacy' });
      legacyDoc.arena.pendingReaction = legacyPrompt;
      legacyDoc.arena.pendingReactions = [];
      const legacyTx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        legacyDoc,
      );
      const legacyRes = await resolveRoomPendingReactionByIdTransaction(
        'pika-4821',
        {
          promptId: 'rx-legacy',
          choice: 'dodge',
          clearAfterResolve: true,
        },
      );
      expect(legacyRes?.updated).toBe(true);
      expect(legacyRes?.prompt?.status).toBe('resolved');
      expect(legacyTx.txUpdate).toHaveBeenCalledTimes(1);
      const legacyPayload = legacyTx.getLastUpdatePayload()!;
      expect(legacyPayload['arena.pendingReaction']).toBeNull();
      expect(legacyPayload['arena.pendingReactions']).toEqual([]);
      assertNoUndefinedDeep(legacyPayload);
    });

    it('clearRoomPendingReactionsTransaction handles missing room and clears batch', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await clearRoomPendingReactionsTransaction(' pika-4821 ', 'batch-1'),
      ).toBeNull();
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const doc = makeTestRoomDoc();
      doc.arena.pendingReactions = [
        makeReactionPrompt({ id: 'rx-1', batchId: 'batch-1' }),
      ];
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const arena = await clearRoomPendingReactionsTransaction(
        'pika-4821',
        'batch-1',
        { kind: 'info', text: 'Batch chiuso' },
      );
      expect(arena?.pendingReactions).toEqual([]);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      assertNoUndefinedDeep(tx.getLastUpdatePayload());
    });
  });

  describe('2v2 / horde formation, multi-target hit, and multi-KO replacement transactions', () => {
    it('setRoomBattleFormationTransaction handles missing room and writes formation', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await setRoomBattleFormationTransaction(' pika-4821 ', {
          allySideIds: ['plr_alice:starter-bulbasaur'],
          foeSideIds: ['wild:wild-rattata'],
          battleFormat: '2v2',
        }),
      ).toBeNull();
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const arena = await setRoomBattleFormationTransaction('pika-4821', {
        allySideIds: ['plr_alice:starter-bulbasaur', 'plr_bob:bob-squirtle'],
        foeSideIds: ['wild:wild-rattata'],
        battleFormat: '2v2',
      });
      expect(arena?.battlefield?.battleFormat).toBe('2v2');
      expect(arena?.battlefield?.allySideIds).toEqual([
        'plr_alice:starter-bulbasaur',
        'plr_bob:bob-squirtle',
      ]);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      assertNoUndefinedDeep(tx.getLastUpdatePayload());
    });

    it('commitRoomMultiTargetCombatHitTransaction handles missing room and commits target hits', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await commitRoomMultiTargetCombatHitTransaction(' pika-4821 ', {
          attackerRefId: 'plr_alice:starter-bulbasaur',
          targetResolutions: [],
          logEntries: [],
        }),
      ).toBeNull();
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const doc = makeTestRoomDoc();
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);
      const res = await commitRoomMultiTargetCombatHitTransaction('pika-4821', {
        attackerRefId: 'plr_alice:starter-bulbasaur',
        targetResolutions: [
          {
            targetRefId: 'wild:wild-rattata',
            damageDealt: 2,
            koTriggered: false,
            updatedPokemon: { ...doc.wildRoster[0], currentHp: 2 },
          },
        ],
        logEntries: [
          {
            id: 'mt-1',
            timestamp: '12:00:00',
            round: 1,
            kind: 'damage',
            text: 'Surf colpisce!',
          },
        ],
      });
      expect(res?.updatedTargets).toHaveLength(1);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      assertNoUndefinedDeep(tx.getLastUpdatePayload());
    });

    it('deployRoomMultiKoReplacementsTransaction handles missing room and deploys replacements', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await deployRoomMultiKoReplacementsTransaction(' pika-4821 ', {
          replacements: [],
        }),
      ).toBeNull();
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const doc = makeTestRoomDoc();
      doc.arena.battlefield = {
        terrain: 'none',
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
        allySideIds: ['plr_alice:starter-bulbasaur'],
        foeSideIds: ['wild:wild-rattata'],
      };
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);
      const res = await deployRoomMultiKoReplacementsTransaction('pika-4821', {
        replacements: [
          {
            side: 'ally',
            replacedRefId: 'plr_alice:starter-bulbasaur',
            replacementRefId: 'plr_alice:alice-pikachu',
            replacementDisplayName: 'Pika Alice',
            replacementBaseInitiative: 6,
            updatedReplacementPokemon: doc.players.plr_alice.team[1],
          },
        ],
      });
      expect(res?.nextArena.battlefield?.allySideIds).toContain(
        'plr_alice:alice-pikachu',
      );
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      assertNoUndefinedDeep(tx.getLastUpdatePayload());
    });
  });

  describe('applyRoomBatonPassSwitchTransaction', () => {
    it('returns null with zero writes when room or either pokemon does not exist', async () => {
      const missingTx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await applyRoomBatonPassSwitchTransaction(' pika-4821 ', {
          side: 'attacker',
          outgoingPokemonId: 'starter-bulbasaur',
          incomingPokemonId: 'alice-pikachu',
          incomingRefId: 'plr_alice:alice-pikachu',
        }),
      ).toBeNull();
      expect(missingTx.getLastRef()?.id).toBe('PIKA-4821');
      expect(missingTx.txUpdate).not.toHaveBeenCalled();

      const guardTx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      expect(
        await applyRoomBatonPassSwitchTransaction('pika-4821', {
          side: 'attacker',
          outgoingPokemonId: 'starter-bulbasaur',
          incomingPokemonId: 'missing-incoming',
          incomingRefId: 'plr_alice:missing-incoming',
        }),
      ).toBeNull();
      expect(guardTx.txUpdate).not.toHaveBeenCalled();
    });

    it('switches active pokemon on side, transfers baton pass boosts, and writes updatedAt', async () => {
      const doc = makeTestRoomDoc();
      doc.arena.attackerModifiers = { strength: 2 };
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const res = await applyRoomBatonPassSwitchTransaction('pika-4821', {
        side: 'attacker',
        outgoingPokemonId: 'starter-bulbasaur',
        incomingPokemonId: 'alice-pikachu',
        incomingRefId: 'plr_alice:alice-pikachu',
        batonPassPayload: {
          statModifiers: { strength: 2 },
          summaryNotesIt: ['Forza +2'],
        },
      });
      expect(res).not.toBeNull();
      expect(res?.nextArena.attackerId).toBe('plr_alice:alice-pikachu');
      expect(res?.updatedOutgoing.instanceId).toBe('starter-bulbasaur');
      expect(res?.updatedIncoming.instanceId).toBe('alice-pikachu');
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });

    it('reconciles modifiersByRefId, modifierChannelsByRefId, slot transforms, and transformsByRefId on attacker and defender Baton Pass switches', async () => {
      const attackerDoc = makeTestRoomDoc();
      attackerDoc.arena.attackerId = 'plr_alice:starter-bulbasaur';
      attackerDoc.arena.defenderId = 'wild:wild-rattata';
      attackerDoc.arena.attackerModifiers = { strength: 2 };
      attackerDoc.arena.attackerModifierChannels = {
        strength: { buff: 2, debuff: 0 },
      };
      attackerDoc.arena.modifiersByRefId = {
        'plr_alice:starter-bulbasaur': { strength: 2 },
        'wild:wild-rattata': { defense: -1 },
      };
      attackerDoc.arena.modifierChannelsByRefId = {
        'plr_alice:starter-bulbasaur': { strength: { buff: 2, debuff: 0 } },
        'wild:wild-rattata': { defense: { buff: 0, debuff: -1 } },
      };
      attackerDoc.arena.battlefield = {
        terrain: 'none',
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
        allySideIds: ['plr_alice:starter-bulbasaur'],
        foeSideIds: ['wild:wild-rattata'],
        attackerTransform: { kind: 'mega' },
        defenderTransform: { kind: 'dynamax', roundsRemaining: 2 },
        transformsByRefId: {
          'plr_alice:starter-bulbasaur': { kind: 'mega' },
          'wild:wild-rattata': { kind: 'dynamax', roundsRemaining: 2 },
        },
      };

      const txAtt = setupTransactionDoc(
        firestoreMocks.runTransaction,
        attackerDoc,
      );
      const resAtt = await applyRoomBatonPassSwitchTransaction('pika-4821', {
        side: 'attacker',
        outgoingPokemonId: 'starter-bulbasaur',
        incomingPokemonId: 'alice-pikachu',
        incomingRefId: 'plr_alice:alice-pikachu',
        batonPassPayload: {
          statModifiers: { strength: 2 },
          modifierChannels: { strength: { buff: 2, debuff: 0 } },
          summaryNotesIt: ['Forza +2'],
        },
      });
      expect(resAtt).not.toBeNull();
      expect(resAtt!.nextArena.modifiersByRefId).toEqual({
        'plr_alice:alice-pikachu': { strength: 2 },
        'wild:wild-rattata': { defense: -1 },
      });
      expect(resAtt!.nextArena.modifierChannelsByRefId).toEqual({
        'plr_alice:alice-pikachu': { strength: { buff: 2, debuff: 0 } },
        'wild:wild-rattata': { defense: { buff: 0, debuff: -1 } },
      });
      expect(resAtt!.nextArena.battlefield?.attackerTransform).toBeUndefined();
      expect(resAtt!.nextArena.battlefield?.defenderTransform).toEqual({
        kind: 'dynamax',
        roundsRemaining: 2,
      });
      expect(resAtt!.nextArena.battlefield?.transformsByRefId).toEqual({
        'plr_alice:starter-bulbasaur': { kind: 'mega' },
        'wild:wild-rattata': { kind: 'dynamax', roundsRemaining: 2 },
      });
      assertNoUndefinedDeep(txAtt.getLastUpdatePayload());

      // Defender Baton Pass with no passed modifiers clears both outgoing and stale incoming entries
      const defenderDoc = makeTestRoomDoc();
      defenderDoc.players.plr_bob.team.push(
        makeTestPokemon('bob-charmander', 'Charmander Bob'),
      );
      defenderDoc.arena.attackerId = 'plr_alice:starter-bulbasaur';
      defenderDoc.arena.defenderId = 'plr_bob:bob-squirtle';
      defenderDoc.arena.defenderModifiers = {};
      defenderDoc.arena.modifiersByRefId = {
        'plr_alice:starter-bulbasaur': { special: 1 },
        'plr_bob:bob-squirtle': { defense: 2 },
        'plr_bob:bob-charmander': { dexterity: -1 },
      };
      defenderDoc.arena.modifierChannelsByRefId = {
        'plr_alice:starter-bulbasaur': { special: { buff: 1, debuff: 0 } },
        'plr_bob:bob-squirtle': { defense: { buff: 2, debuff: 0 } },
        'plr_bob:bob-charmander': { dexterity: { buff: 0, debuff: -1 } },
      };
      defenderDoc.arena.battlefield = {
        terrain: 'none',
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
        allySideIds: ['plr_alice:starter-bulbasaur'],
        foeSideIds: ['plr_bob:bob-squirtle'],
        defenderTransform: { kind: 'terastallize', teraType: 'Water' },
        transformsByRefId: {
          'plr_bob:bob-squirtle': { kind: 'terastallize', teraType: 'Water' },
        },
      };

      const txDef = setupTransactionDoc(
        firestoreMocks.runTransaction,
        defenderDoc,
      );
      const resDef = await applyRoomBatonPassSwitchTransaction('pika-4821', {
        side: 'defender',
        outgoingPokemonId: 'bob-squirtle',
        incomingPokemonId: 'bob-charmander',
        incomingRefId: 'plr_bob:bob-charmander',
        batonPassPayload: {
          statModifiers: {},
          summaryNotesIt: ['Staffetta'],
        },
      });
      expect(resDef).not.toBeNull();
      expect(resDef!.nextArena.modifiersByRefId).toEqual({
        'plr_alice:starter-bulbasaur': { special: 1 },
      });
      expect(resDef!.nextArena.modifierChannelsByRefId).toEqual({
        'plr_alice:starter-bulbasaur': { special: { buff: 1, debuff: 0 } },
      });
      expect(resDef!.nextArena.battlefield?.defenderTransform).toBeUndefined();
      expect(resDef!.nextArena.battlefield?.transformsByRefId).toEqual({
        'plr_bob:bob-squirtle': { kind: 'terastallize', teraType: 'Water' },
      });
      assertNoUndefinedDeep(txDef.getLastUpdatePayload());
    });
  });

  describe('recordRoomBallFetchTransaction', () => {
    it('returns null with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(
        await recordRoomBallFetchTransaction(
          ' pika-4821 ',
          'plr_alice:starter-bulbasaur',
        ),
      ).toBeNull();
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('records ball fetch usage in arena and writes updatedAt', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      const nextArena = await recordRoomBallFetchTransaction(
        'pika-4821',
        'plr_alice:starter-bulbasaur',
      );
      expect(nextArena).not.toBeNull();
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });
  });

  describe('updateRoomBattlefieldTransaction', () => {
    it('does nothing when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      await updateRoomBattlefieldTransaction(' pika-4821 ', {
        terrain: 'electric',
      });
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('merges battlefield patch, normalizes it, and writes updatedAt', async () => {
      const tx = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeTestRoomDoc(),
      );
      await updateRoomBattlefieldTransaction('pika-4821', {
        terrain: 'grassy',
        trickRoomActive: true,
      });
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      expect(
        (payload['arena.battlefield'] as { terrain: string; trickRoomActive?: boolean })
          .terrain,
      ).toBe('grassy');
      expect(typeof payload.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload);
    });
  });

  describe('removeRoomNpcTrainerTransaction', () => {
    it('returns false with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      expect(await removeRoomNpcTrainerTransaction(' pika-4821 ', 'npc-1')).toBe(
        false,
      );
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('removes NPC from npcRoster and clears activeNpcTrainerId only when matching', async () => {
      const npc1 = makeTestNpcTrainer('npc-1', 'Gary');
      const npc2 = makeTestNpcTrainer('npc-2', 'Misty');

      const docActive = makeTestRoomDoc({ npcRoster: [npc1, npc2] });
      docActive.arena.activeNpcTrainerId = 'npc-1';
      const tx1 = setupTransactionDoc(firestoreMocks.runTransaction, docActive);
      expect(await removeRoomNpcTrainerTransaction('pika-4821', 'npc-1')).toBe(true);
      const payload1 = tx1.getLastUpdatePayload()!;
      expect(payload1.npcRoster).toHaveLength(1);
      expect(payload1['arena.activeNpcTrainerId']).toBeNull();
      expect(typeof payload1.updatedAt).toBe('number');
      assertNoUndefinedDeep(payload1);

      const docInactive = makeTestRoomDoc({ npcRoster: [npc1, npc2] });
      docInactive.arena.activeNpcTrainerId = 'npc-2';
      const tx2 = setupTransactionDoc(firestoreMocks.runTransaction, docInactive);
      expect(await removeRoomNpcTrainerTransaction('pika-4821', 'npc-1')).toBe(true);
      expect('arena.activeNpcTrainerId' in tx2.getLastUpdatePayload()!).toBe(false);
    });
  });

  describe('commitRoomCombatantSwitchTransaction', () => {
    it('returns null with zero writes when room does not exist', async () => {
      const tx = setupMissingRoomTransaction(firestoreMocks.runTransaction);
      const res = await commitRoomCombatantSwitchTransaction(' pika-4821 ', {
        side: 'attacker',
        nextRefId: 'plr_alice:p2',
      });
      expect(res).toBeNull();
      expect(tx.getLastRef()?.id).toBe('PIKA-4821');
      expect(tx.txUpdate).not.toHaveBeenCalled();
    });

    it('commits pivot switch with outgoing volatile reset, saved modifiers, Stealth Rock, Sticky Web, and logs in one transaction', async () => {
      const outgoing = makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
        flinched: true,
        choiceLockedMoveId: 'tackle',
        substituteHp: 3,
      });
      const incoming = makeTestPokemon('bench-pidgey', 'Pidgey', {
        currentHp: 6,
      });
      const doc = makeTestRoomDoc();
      doc.players['plr_alice'].team = [outgoing, incoming];
      doc.arena.battleStatus = 'active';
      doc.arena.attackerId = 'plr_alice:starter-bulbasaur';
      doc.arena.defenderId = 'wild:wild-rattata';
      doc.arena.battlefield = {
        terrain: 'electric',
        terrainRoundsLeft: 3,
        weatherRoundsLeft: 2,
        attackerHazards: ['stealth-rock', 'sticky-web'],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
        allySideIds: ['plr_alice:starter-bulbasaur'],
        foeSideIds: ['wild:wild-rattata'],
      };
      const tx = setupTransactionDoc(firestoreMocks.runTransaction, doc);

      const damagedIncoming = { ...incoming, currentHp: 4 };
      const res = await commitRoomCombatantSwitchTransaction('pika-4821', {
        side: 'attacker',
        nextRefId: 'plr_alice:bench-pidgey',
        outgoingRefId: 'plr_alice:starter-bulbasaur',
        isPivot: true,
        passesStatBoosts: true,
        savedActionNumber: 2,
        savedModifiers: { strength: 2, dexterity: 1, special: 2 },
        savedInit: {
          baseInitiative: 5,
          rolledDie: 4,
          total: 9,
        } as never,
        updatedIncomingPokemon: damagedIncoming,
        incomingDexModifierDelta: -1,
        logEntries: [
          {
            id: 'sw-1',
            timestamp: '12:00:00',
            round: 1,
            kind: 'info',
            text: '🔄 Cambio Pivot (Invertivolt): entra Pidgey.',
          },
        ],
      });

      expect(res).not.toBeNull();
      expect(firestoreMocks.runTransaction).toHaveBeenCalledTimes(1);
      expect(tx.txUpdate).toHaveBeenCalledTimes(1);
      const payload = tx.getLastUpdatePayload()!;
      assertNoUndefinedDeep(payload);
      expect(res!.nextArena.attackerId).toBe('plr_alice:bench-pidgey');
      expect(res!.nextArena.attackerActionNumber).toBe(2);
      expect(res!.nextArena.attackerModifiers).toEqual({
        strength: 2,
        dexterity: 0,
        special: 2,
      });
      expect(res!.nextArena.battlefield?.allySideIds).toEqual([
        'plr_alice:bench-pidgey',
      ]);
      expect(res!.nextArena.battlefield?.terrainRoundsLeft).toBe(3);
      expect(res!.nextArena.battlefield?.weatherRoundsLeft).toBe(2);
      expect(payload['liveBattle.attackerInit']).toEqual({
        baseInitiative: 5,
        rolledDie: 4,
        total: 9,
      });
      expect(res!.nextArena.combatLog[0].text).toContain('Cambio Pivot');
      expect(res!.nextArena.modifiersByRefId?.['plr_alice:starter-bulbasaur']).toBeUndefined();
      expect(res!.nextArena.modifiersByRefId?.['plr_alice:bench-pidgey']).toEqual({
        strength: 2,
        dexterity: 0,
        special: 2,
      });
      expect(res!.nextArena.modifierChannelsByRefId?.['plr_alice:bench-pidgey']).toEqual(
        res!.nextArena.attackerModifierChannels,
      );
    });

    it('reconciles modifiersByRefId, modifierChannelsByRefId, and transforms on standard switches and preserves valid incoming transforms', async () => {
      const outgoing = makeTestPokemon('starter-bulbasaur', 'Bulba Alice');
      const incoming = makeTestPokemon('bench-pidgey', 'Pidgey');
      const doc = makeTestRoomDoc();
      doc.players.plr_alice.team = [outgoing, incoming];
      doc.arena.battleStatus = 'active';
      doc.arena.attackerId = 'plr_alice:starter-bulbasaur';
      doc.arena.defenderId = 'wild:wild-rattata';
      doc.arena.attackerModifiers = { strength: 3 };
      doc.arena.attackerModifierChannels = {
        strength: { buff: 3, debuff: 0 },
      };
      doc.arena.modifiersByRefId = {
        'plr_alice:starter-bulbasaur': { strength: 3 },
        'plr_alice:bench-pidgey': { defense: -2 },
        'wild:wild-rattata': { special: 1 },
      };
      doc.arena.modifierChannelsByRefId = {
        'plr_alice:starter-bulbasaur': { strength: { buff: 3, debuff: 0 } },
        'plr_alice:bench-pidgey': { defense: { buff: 0, debuff: -2 } },
        'wild:wild-rattata': { special: { buff: 1, debuff: 0 } },
      };
      doc.arena.battlefield = {
        terrain: 'none',
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
        allySideIds: ['plr_alice:starter-bulbasaur'],
        foeSideIds: ['wild:wild-rattata'],
        attackerTransform: { kind: 'mega' },
        defenderTransform: { kind: 'dynamax', roundsRemaining: 2 },
        transformsByRefId: {
          'plr_alice:starter-bulbasaur': { kind: 'mega' },
          'wild:wild-rattata': { kind: 'dynamax', roundsRemaining: 2 },
        },
      };

      const txStandard = setupTransactionDoc(
        firestoreMocks.runTransaction,
        doc,
      );
      const standardRes = await commitRoomCombatantSwitchTransaction(
        'pika-4821',
        {
          side: 'attacker',
          outgoingRefId: 'plr_alice:starter-bulbasaur',
          nextRefId: 'plr_alice:bench-pidgey',
        },
      );
      expect(standardRes).not.toBeNull();
      expect(standardRes!.nextArena.attackerModifiers).toEqual({});
      expect(standardRes!.nextArena.attackerModifierChannels).toEqual({});
      expect(standardRes!.nextArena.modifiersByRefId).toEqual({
        'wild:wild-rattata': { special: 1 },
      });
      expect(standardRes!.nextArena.modifierChannelsByRefId).toEqual({
        'wild:wild-rattata': { special: { buff: 1, debuff: 0 } },
      });
      expect(standardRes!.nextArena.battlefield?.attackerTransform).toBeUndefined();
      expect(standardRes!.nextArena.battlefield?.defenderTransform).toEqual({
        kind: 'dynamax',
        roundsRemaining: 2,
      });
      expect(standardRes!.nextArena.battlefield?.transformsByRefId).toEqual({
        'plr_alice:starter-bulbasaur': { kind: 'mega' },
        'wild:wild-rattata': { kind: 'dynamax', roundsRemaining: 2 },
      });
      assertNoUndefinedDeep(txStandard.getLastUpdatePayload());

      // Master switch supplying an explicit incoming transform keeps it while clearing outgoing
      const txMasterIncoming = setupTransactionDoc(
        firestoreMocks.runTransaction,
        doc,
      );
      const masterRes = await commitRoomCombatantSwitchTransaction(
        'pika-4821',
        {
          side: 'attacker',
          outgoingRefId: 'plr_alice:starter-bulbasaur',
          nextRefId: 'plr_alice:bench-pidgey',
          battlefieldPatch: {
            attackerTransform: { kind: 'terastallize', teraType: 'Flying' },
            transformsByRefId: {
              'plr_alice:starter-bulbasaur': { kind: 'mega' },
              'plr_alice:bench-pidgey': {
                kind: 'terastallize',
                teraType: 'Flying',
              },
              'wild:wild-rattata': { kind: 'dynamax', roundsRemaining: 2 },
            },
          },
        },
      );
      expect(masterRes).not.toBeNull();
      expect(masterRes!.nextArena.battlefield?.attackerTransform).toEqual({
        kind: 'terastallize',
        teraType: 'Flying',
      });
      expect(masterRes!.nextArena.battlefield?.transformsByRefId).toEqual({
        'plr_alice:starter-bulbasaur': { kind: 'mega' },
        'plr_alice:bench-pidgey': {
          kind: 'terastallize',
          teraType: 'Flying',
        },
        'wild:wild-rattata': { kind: 'dynamax', roundsRemaining: 2 },
      });
      assertNoUndefinedDeep(txMasterIncoming.getLastUpdatePayload());
    });

    it('rejects non-master player switch when battle is idle or incoming Pokemon is not owned', async () => {
      const doc = makeTestRoomDoc();
      doc.arena.battleStatus = 'idle';
      const txIdle = setupTransactionDoc(firestoreMocks.runTransaction, doc);
      let rejectedReason = '';
      const idleRes = await commitRoomCombatantSwitchTransaction(
        'pika-4821',
        {
          side: 'attacker',
          nextRefId: 'plr_alice:starter-bulbasaur',
        },
        'patch-1',
        {
          playerValidation: {
            playerId: 'plr_alice',
            onRejected: (r) => {
              rejectedReason = r;
            },
          },
        },
      );
      expect(idleRes).toBeNull();
      expect(rejectedReason).toBeTruthy();
      expect(txIdle.txUpdate).not.toHaveBeenCalled();

      doc.arena.battleStatus = 'active';
      const txUnowned = setupTransactionDoc(firestoreMocks.runTransaction, doc);
      rejectedReason = '';
      const unownedRes = await commitRoomCombatantSwitchTransaction(
        'pika-4821',
        {
          side: 'attacker',
          nextRefId: 'wild:wild-rattata',
        },
        'patch-2',
        {
          playerValidation: {
            playerId: 'plr_alice',
            onRejected: (r) => {
              rejectedReason = r;
            },
          },
        },
      );
      expect(unownedRes).toBeNull();
      expect(rejectedReason).toBeTruthy();
      expect(txUnowned.txUpdate).not.toHaveBeenCalled();
    });

    it('rejects bystander or opposing player attempts to switch non-owned slots, mismatched outgoingRefId, or non-owned outgoing/incoming Pokemon updates while allowing valid player self-switches', async () => {
      const aliceStarter = makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
        currentHp: 6,
      });
      const aliceBench = makeTestPokemon('bench-pidgey', 'Pidgey', {
        currentHp: 6,
      });
      const bobStarter = makeTestPokemon('bob-squirtle', 'Squirtle Bob', {
        currentHp: 6,
      });
      const bobBench = makeTestPokemon('bob-charmander', 'Charmander Bob', {
        currentHp: 6,
      });

      const makeActiveDoc = () => {
        const doc = makeTestRoomDoc();
        doc.players.plr_alice.team = [aliceStarter, aliceBench];
        doc.players.plr_bob.team = [bobStarter, bobBench];
        doc.arena.battleStatus = 'active';
        doc.arena.attackerId = 'plr_alice:starter-bulbasaur';
        doc.arena.defenderId = 'wild:wild-rattata';
        doc.arena.battlefield = {
          terrain: 'none',
          attackerHazards: [],
          defenderHazards: [],
          attackerScreens: [],
          defenderScreens: [],
          allySideIds: ['plr_alice:starter-bulbasaur'],
          foeSideIds: ['wild:wild-rattata'],
        };
        return doc;
      };

      // 1. Bystander (plr_bob not participating in active battle) tries to switch out Alice's attacker or wild defender
      const txBystanderAttacker = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeActiveDoc(),
      );
      let rejectedReason = '';
      const bystanderAttackerRes = await commitRoomCombatantSwitchTransaction(
        'pika-4821',
        {
          side: 'attacker',
          nextRefId: 'plr_bob:bob-squirtle',
          outgoingRefId: 'plr_alice:starter-bulbasaur',
        },
        'patch-bystander-1',
        {
          playerValidation: {
            playerId: 'plr_bob',
            onRejected: (r) => {
              rejectedReason = r;
            },
          },
        },
      );
      expect(bystanderAttackerRes).toBeNull();
      expect(rejectedReason).toBeTruthy();
      expect(txBystanderAttacker.txUpdate).not.toHaveBeenCalled();

      const txBystanderWild = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeActiveDoc(),
      );
      rejectedReason = '';
      const bystanderWildRes = await commitRoomCombatantSwitchTransaction(
        'pika-4821',
        {
          side: 'defender',
          nextRefId: 'plr_bob:bob-squirtle',
          outgoingRefId: 'wild:wild-rattata',
        },
        'patch-bystander-2',
        {
          playerValidation: {
            playerId: 'plr_bob',
            onRejected: (r) => {
              rejectedReason = r;
            },
          },
        },
      );
      expect(bystanderWildRes).toBeNull();
      expect(rejectedReason).toBeTruthy();
      expect(txBystanderWild.txUpdate).not.toHaveBeenCalled();

      // 2. Opposing active participant (plr_alice) tries to switch out the wild defender slot
      const txOpposingWild = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeActiveDoc(),
      );
      rejectedReason = '';
      const opposingWildRes = await commitRoomCombatantSwitchTransaction(
        'pika-4821',
        {
          side: 'defender',
          nextRefId: 'plr_alice:bench-pidgey',
          outgoingRefId: 'wild:wild-rattata',
        },
        'patch-opposing-wild',
        {
          playerValidation: {
            playerId: 'plr_alice',
            onRejected: (r) => {
              rejectedReason = r;
            },
          },
        },
      );
      expect(opposingWildRes).toBeNull();
      expect(rejectedReason).toBeTruthy();
      expect(txOpposingWild.txUpdate).not.toHaveBeenCalled();

      // 3. Active participant (plr_alice) tries to switch out another player's defender slot (PvP)
      const pvpDoc = makeActiveDoc();
      pvpDoc.arena.defenderId = 'plr_bob:bob-squirtle';
      pvpDoc.arena.battlefield!.foeSideIds = ['plr_bob:bob-squirtle'];
      const txOpposingPvp = setupTransactionDoc(
        firestoreMocks.runTransaction,
        pvpDoc,
      );
      rejectedReason = '';
      const opposingPvpRes = await commitRoomCombatantSwitchTransaction(
        'pika-4821',
        {
          side: 'defender',
          nextRefId: 'plr_alice:bench-pidgey',
          outgoingRefId: 'plr_bob:bob-squirtle',
        },
        'patch-opposing-pvp',
        {
          playerValidation: {
            playerId: 'plr_alice',
            onRejected: (r) => {
              rejectedReason = r;
            },
          },
        },
      );
      expect(opposingPvpRes).toBeNull();
      expect(rejectedReason).toBeTruthy();
      expect(txOpposingPvp.txUpdate).not.toHaveBeenCalled();

      // 4. Empty target slot (currentSlotRefId === null) is rejected for non-master player
      const emptySlotDoc = makeActiveDoc();
      emptySlotDoc.arena.defenderId = null;
      const txEmptySlot = setupTransactionDoc(
        firestoreMocks.runTransaction,
        emptySlotDoc,
      );
      rejectedReason = '';
      const emptySlotRes = await commitRoomCombatantSwitchTransaction(
        'pika-4821',
        {
          side: 'defender',
          nextRefId: 'plr_alice:bench-pidgey',
        },
        'patch-empty-slot',
        {
          playerValidation: {
            playerId: 'plr_alice',
            onRejected: (r) => {
              rejectedReason = r;
            },
          },
        },
      );
      expect(emptySlotRes).toBeNull();
      expect(rejectedReason).toBeTruthy();
      expect(txEmptySlot.txUpdate).not.toHaveBeenCalled();

      // 5. Mismatched outgoingRefId (forged wild refId or different owned refId)
      const txMismatchedOutgoing = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeActiveDoc(),
      );
      rejectedReason = '';
      const mismatchedOutgoingRes = await commitRoomCombatantSwitchTransaction(
        'pika-4821',
        {
          side: 'attacker',
          nextRefId: 'plr_alice:bench-pidgey',
          outgoingRefId: 'wild:wild-rattata',
        },
        'patch-mismatch-out',
        {
          playerValidation: {
            playerId: 'plr_alice',
            onRejected: (r) => {
              rejectedReason = r;
            },
          },
        },
      );
      expect(mismatchedOutgoingRes).toBeNull();
      expect(rejectedReason).toBeTruthy();
      expect(txMismatchedOutgoing.txUpdate).not.toHaveBeenCalled();

      // 6. Non-owned updatedOutgoingPokemon (spoofed wild instanceId on owned slot)
      const activeDocForSpoof = makeActiveDoc();
      const wildRattata = activeDocForSpoof.wildRoster[0];
      const txSpoofedOutgoing = setupTransactionDoc(
        firestoreMocks.runTransaction,
        activeDocForSpoof,
      );
      rejectedReason = '';
      const spoofedOutgoingRes = await commitRoomCombatantSwitchTransaction(
        'pika-4821',
        {
          side: 'attacker',
          nextRefId: 'plr_alice:bench-pidgey',
          outgoingRefId: 'plr_alice:starter-bulbasaur',
          updatedOutgoingPokemon: { ...wildRattata, currentHp: 0 },
        },
        'patch-spoof-out',
        {
          playerValidation: {
            playerId: 'plr_alice',
            onRejected: (r) => {
              rejectedReason = r;
            },
          },
        },
      );
      expect(spoofedOutgoingRes).toBeNull();
      expect(rejectedReason).toBeTruthy();
      expect(txSpoofedOutgoing.txUpdate).not.toHaveBeenCalled();

      // 7. Non-owned updatedIncomingPokemon (spoofed wild instanceId on owned nextRefId)
      const txSpoofedIncoming = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeActiveDoc(),
      );
      rejectedReason = '';
      const spoofedIncomingRes = await commitRoomCombatantSwitchTransaction(
        'pika-4821',
        {
          side: 'attacker',
          nextRefId: 'plr_alice:bench-pidgey',
          outgoingRefId: 'plr_alice:starter-bulbasaur',
          updatedIncomingPokemon: { ...wildRattata, currentHp: 0 },
        },
        'patch-spoof-in',
        {
          playerValidation: {
            playerId: 'plr_alice',
            onRejected: (r) => {
              rejectedReason = r;
            },
          },
        },
      );
      expect(spoofedIncomingRes).toBeNull();
      expect(rejectedReason).toBeTruthy();
      expect(txSpoofedIncoming.txUpdate).not.toHaveBeenCalled();

      // 8. Valid player self-switch with owned outgoing & incoming Pokemon updates succeeds
      const txValidSelfSwitch = setupTransactionDoc(
        firestoreMocks.runTransaction,
        makeActiveDoc(),
      );
      rejectedReason = '';
      const validRes = await commitRoomCombatantSwitchTransaction(
        'pika-4821',
        {
          side: 'attacker',
          nextRefId: 'plr_alice:bench-pidgey',
          outgoingRefId: 'plr_alice:starter-bulbasaur',
          updatedOutgoingPokemon: { ...aliceStarter, flinched: false },
          updatedIncomingPokemon: { ...aliceBench, currentHp: 5 },
          battlefieldPatch: {
            allySideIds: ['plr_alice:bench-pidgey'],
          },
        },
        'patch-valid-self-switch',
        {
          playerValidation: {
            playerId: 'plr_alice',
            onRejected: (r) => {
              rejectedReason = r;
            },
          },
        },
      );
      expect(validRes).not.toBeNull();
      expect(rejectedReason).toBe('');
      expect(txValidSelfSwitch.txUpdate).toHaveBeenCalledTimes(1);
      expect(validRes!.nextArena.attackerId).toBe('plr_alice:bench-pidgey');
      expect(validRes!.nextArena.battlefield?.allySideIds).toEqual([
        'plr_alice:bench-pidgey',
      ]);
    });
  });

  describe('combat hit active battle participation authorization', () => {
    it('rejects non-participating bystander single-target and multi-target combat hit intents with zero writes', async () => {
      const doc = makeTestRoomDoc();
      doc.arena.battleStatus = 'active';
      doc.arena.attackerId = 'plr_alice:starter-bulbasaur';
      doc.arena.defenderId = 'wild:wild-rattata';

      const aliceMon = doc.players.plr_alice.team[0];
      const wildMon = doc.wildRoster[0];
      const bobMon = doc.players.plr_bob.team[0];

      const txHit = setupTransactionDoc(firestoreMocks.runTransaction, doc);
      const hitRes = await validateAndApplyRoomIntent(
        'PIKA-4821',
        {
          id: 'intent-bystander-hit',
          kind: 'arena_commit_combat_hit',
          playerId: 'plr_bob',
          authUid: 'bob-uid',
          status: 'pending',
          createdAt: 1700000000000,
          payload: {
            payload: {
              attackerPokemon: { ...aliceMon, currentHp: 0 },
              defenderPokemon: { ...wildMon, currentHp: 0 },
              extraUpdatedPokemons: [bobMon],
              weather: 'rain',
            },
          },
        },
        doc,
      );
      expect(hitRes.ok).toBe(false);
      expect(txHit.txUpdate).not.toHaveBeenCalled();

      const txMulti = setupTransactionDoc(firestoreMocks.runTransaction, doc);
      const multiRes = await validateAndApplyRoomIntent(
        'PIKA-4821',
        {
          id: 'intent-bystander-multi',
          kind: 'arena_commit_multi_target_hit',
          playerId: 'plr_bob',
          authUid: 'bob-uid',
          status: 'pending',
          createdAt: 1700000000001,
          payload: {
            payload: {
              attackerRefId: 'plr_bob:bob-squirtle',
              logEntries: [],
              weather: 'sandstorm',
              targetResolutions: [
                {
                  targetRefId: 'wild:wild-rattata',
                  damageDealt: 10,
                  koTriggered: true,
                  updatedPokemon: { ...wildMon, currentHp: 0 },
                },
              ],
            },
          },
        },
        doc,
      );
      expect(multiRes.ok).toBe(false);
      expect(txMulti.txUpdate).not.toHaveBeenCalled();
    });

    it('rejects bystander playerValidation inside combat hit transactions with zero writes', async () => {
      const doc = makeTestRoomDoc();
      doc.arena.battleStatus = 'active';
      doc.arena.attackerId = 'plr_alice:starter-bulbasaur';
      doc.arena.defenderId = 'wild:wild-rattata';

      const wildMon = doc.wildRoster[0];
      const bobMon = doc.players.plr_bob.team[0];

      const txSingle = setupTransactionDoc(firestoreMocks.runTransaction, doc);
      let singleReason = '';
      const singleRes = await commitRoomCombatHitResolutionTransaction(
        'pika-4821',
        {
          defenderPokemon: { ...wildMon, currentHp: 0 },
          extraUpdatedPokemons: [bobMon],
          weather: 'rain',
        },
        'patch-bystander-1',
        {
          playerValidation: {
            playerId: 'plr_bob',
            onRejected: (reason) => {
              singleReason = reason;
            },
          },
        },
      );
      expect(singleRes).toBeNull();
      expect(singleReason).toBeTruthy();
      expect(txSingle.txUpdate).not.toHaveBeenCalled();

      const txMulti = setupTransactionDoc(firestoreMocks.runTransaction, doc);
      let multiReason = '';
      const multiRes = await commitRoomMultiTargetCombatHitTransaction(
        'pika-4821',
        {
          attackerRefId: 'plr_bob:bob-squirtle',
          logEntries: [],
          targetResolutions: [
            {
              targetRefId: 'wild:wild-rattata',
              damageDealt: 4,
              koTriggered: true,
              updatedPokemon: { ...wildMon, currentHp: 0 },
            },
          ],
        },
        'patch-bystander-2',
        {
          playerValidation: {
            playerId: 'plr_bob',
            onRejected: (reason) => {
              multiReason = reason;
            },
          },
        },
      );
      expect(multiRes).toBeNull();
      expect(multiReason).toBeTruthy();
      expect(txMulti.txUpdate).not.toHaveBeenCalled();
    });

    it('rejects active participant multi-target hit when attackerRefId is a benched Pokemon', async () => {
      const doc = makeTestRoomDoc();
      doc.arena.battleStatus = 'active';
      doc.arena.attackerId = 'plr_alice:starter-bulbasaur';
      doc.arena.defenderId = 'wild:wild-rattata';

      const wildMon = doc.wildRoster[0];

      const txMulti = setupTransactionDoc(firestoreMocks.runTransaction, doc);
      const res = await validateAndApplyRoomIntent(
        'PIKA-4821',
        {
          id: 'intent-alice-benched-multi',
          kind: 'arena_commit_multi_target_hit',
          playerId: 'plr_alice',
          authUid: 'alice-uid',
          status: 'pending',
          createdAt: 1700000000002,
          payload: {
            payload: {
              attackerRefId: 'plr_alice:alice-pikachu',
              logEntries: [],
              targetResolutions: [
                {
                  targetRefId: 'wild:wild-rattata',
                  damageDealt: 2,
                  koTriggered: false,
                  updatedPokemon: { ...wildMon, currentHp: 2 },
                },
              ],
            },
          },
        },
        doc,
      );
      expect(res.ok).toBe(false);
      expect(txMulti.txUpdate).not.toHaveBeenCalled();
    });

    it('allows active 1v1 and 2v2 battle participants to commit single-target and multi-target hits', async () => {
      const doc = makeTestRoomDoc();
      doc.arena.battleStatus = 'active';
      doc.arena.attackerId = 'plr_alice:starter-bulbasaur';
      doc.arena.defenderId = 'wild:wild-rattata';

      const wildMon = doc.wildRoster[0];
      const txSingle = setupTransactionDoc(firestoreMocks.runTransaction, doc);
      const aliceHitRes = await validateAndApplyRoomIntent(
        'PIKA-4821',
        {
          id: 'intent-alice-hit',
          kind: 'arena_commit_combat_hit',
          playerId: 'plr_alice',
          authUid: 'alice-uid',
          status: 'pending',
          createdAt: 1700000000003,
          payload: {
            payload: {
              defenderPokemon: { ...wildMon, currentHp: 2 },
              weather: 'sunny',
            },
          },
        },
        doc,
      );
      expect(aliceHitRes.ok).toBe(true);
      expect(txSingle.txUpdate).toHaveBeenCalledTimes(1);

      const txMulti = setupTransactionDoc(firestoreMocks.runTransaction, doc);
      const aliceMultiRes = await validateAndApplyRoomIntent(
        'PIKA-4821',
        {
          id: 'intent-alice-multi',
          kind: 'arena_commit_multi_target_hit',
          playerId: 'plr_alice',
          authUid: 'alice-uid',
          status: 'pending',
          createdAt: 1700000000004,
          payload: {
            payload: {
              attackerRefId: 'plr_alice:starter-bulbasaur',
              logEntries: [],
              targetResolutions: [
                {
                  targetRefId: 'wild:wild-rattata',
                  damageDealt: 2,
                  koTriggered: false,
                  updatedPokemon: { ...wildMon, currentHp: 2 },
                },
              ],
            },
          },
        },
        doc,
      );
      expect(aliceMultiRes.ok).toBe(true);
      expect(txMulti.txUpdate).toHaveBeenCalledTimes(1);

      // 2v2 battle where plr_bob participates via battlefield.allySideIds (not arena.attackerId/defenderId)
      const doc2v2 = makeTestRoomDoc();
      doc2v2.arena.battleStatus = 'active';
      doc2v2.arena.attackerId = 'plr_alice:starter-bulbasaur';
      doc2v2.arena.defenderId = 'wild:wild-rattata';
      doc2v2.players.plr_bob.team.push(
        makeTestPokemon('bob-benched', 'Charmander Bob', {
          speciesId: 'charmander',
          currentHp: 5,
        }),
      );
      doc2v2.arena.battlefield = {
        terrain: 'none',
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
        battleFormat: '2v2',
        allySideIds: ['plr_alice:starter-bulbasaur', 'plr_bob:bob-squirtle'],
        foeSideIds: ['wild:wild-rattata'],
      };

      // Bob passing only his benched Pokemon does not satisfy owned active combatant check
      const txBobBenched = setupTransactionDoc(firestoreMocks.runTransaction, doc2v2);
      const bobBenchedRes = await validateAndApplyRoomIntent(
        'PIKA-4821',
        {
          id: 'intent-bob-2v2-benched',
          kind: 'arena_commit_combat_hit',
          playerId: 'plr_bob',
          authUid: 'bob-uid',
          status: 'pending',
          createdAt: 1700000000005,
          payload: {
            payload: {
              defenderPokemon: { ...wildMon, currentHp: 2 },
              extraUpdatedPokemons: [doc2v2.players.plr_bob.team[1]],
            },
          },
        },
        doc2v2,
      );
      expect(bobBenchedRes.ok).toBe(false);
      expect(txBobBenched.txUpdate).not.toHaveBeenCalled();

      // Bob using his active 2v2 combatant succeeds for single-target and multi-target hits
      const txBobSingle = setupTransactionDoc(firestoreMocks.runTransaction, doc2v2);
      const bobSingleRes = await validateAndApplyRoomIntent(
        'PIKA-4821',
        {
          id: 'intent-bob-2v2-hit',
          kind: 'arena_commit_combat_hit',
          playerId: 'plr_bob',
          authUid: 'bob-uid',
          status: 'pending',
          createdAt: 1700000000006,
          payload: {
            payload: {
              attackerPokemon: doc2v2.players.plr_bob.team[0],
              defenderPokemon: { ...wildMon, currentHp: 2 },
            },
          },
        },
        doc2v2,
      );
      expect(bobSingleRes.ok).toBe(true);
      expect(txBobSingle.txUpdate).toHaveBeenCalledTimes(1);

      const txBobMulti = setupTransactionDoc(firestoreMocks.runTransaction, doc2v2);
      const bobMultiRes = await validateAndApplyRoomIntent(
        'PIKA-4821',
        {
          id: 'intent-bob-2v2-multi',
          kind: 'arena_commit_multi_target_hit',
          playerId: 'plr_bob',
          authUid: 'bob-uid',
          status: 'pending',
          createdAt: 1700000000007,
          payload: {
            payload: {
              attackerRefId: 'plr_bob:bob-squirtle',
              logEntries: [],
              targetResolutions: [
                {
                  targetRefId: 'wild:wild-rattata',
                  damageDealt: 2,
                  koTriggered: false,
                  updatedPokemon: { ...wildMon, currentHp: 2 },
                },
              ],
            },
          },
        },
        doc2v2,
      );
      expect(bobMultiRes.ok).toBe(true);
      expect(txBobMulti.txUpdate).toHaveBeenCalledTimes(1);
    });
  });

  describe('targeted combat hydration (no unrelated player reads)', () => {
    it('hydrates only active combatants and validating player in commitRoomCombatHitResolutionTransaction', async () => {
      const roomDoc = makeTestRoomDoc();
      roomDoc.arena.attackerId = 'plr_alice:starter-bulbasaur';
      roomDoc.arena.defenderId = 'wild:wild-rattata';
      roomDoc.players = {};

      const alicePlayer = {
        playerId: 'plr_alice',
        authUid: 'alice-uid',
        trainerName: 'Alice',
        trainerRank: 'rookie' as const,
        role: 'player' as const,
        team: [makeTestPokemon('starter-bulbasaur', 'Bulba Alice')],
        pcBox: [],
        inventory: {},
        money: 100,
        joinedAt: 1000,
        updatedAt: 1000,
        lastPatchId: 'init',
      };
      const bobPlayer = {
        ...alicePlayer,
        playerId: 'plr_bob',
        authUid: 'bob-uid',
        trainerName: 'Bob',
        team: [makeTestPokemon('bob-squirtle', 'Squirtle Bob')],
      };

      const readPaths: string[] = [];
      firestoreMocks.runTransaction.mockImplementationOnce(
        async (_db: unknown, cb: (tx: unknown) => Promise<unknown>) => {
          const tx = {
            get: vi.fn(async (ref: { path?: string }) => {
              const path = ref?.path ?? '';
              readPaths.push(path);
              if (path === 'rooms/PIKA-4821') {
                return { exists: () => true, data: () => structuredClone(roomDoc) };
              }
              if (path === 'rooms/PIKA-4821/players/plr_alice') {
                return { exists: () => true, data: () => structuredClone(alicePlayer) };
              }
              if (path === 'rooms/PIKA-4821/players/plr_bob') {
                return { exists: () => true, data: () => structuredClone(bobPlayer) };
              }
              return { exists: () => false, data: () => undefined };
            }),
            update: vi.fn(),
            set: vi.fn(),
          };
          return cb(tx);
        },
      );

      const res = await commitRoomCombatHitResolutionTransaction(
        'PIKA-4821',
        {
          attackerPokemon: { ...alicePlayer.team[0], currentHp: 8 },
          defenderPokemon: { ...roomDoc.wildRoster[0], currentHp: 3 },
        },
        'targeted-hit-1',
        {
          playerValidation: {
            playerId: 'plr_alice',
          },
        },
      );

      expect(res).not.toBeNull();
      expect(readPaths).toEqual([
        'rooms/PIKA-4821',
        'rooms/PIKA-4821/players/plr_alice',
      ]);
      expect(readPaths).not.toContain('rooms/PIKA-4821/players/plr_bob');
    });
  });
});
