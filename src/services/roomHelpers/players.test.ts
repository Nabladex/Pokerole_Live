import { describe, expect, it } from 'vitest';
import { makeTestPokemon, makeTestRoomDoc } from '../firestoreTestHarness';
import { applyMasterUpdatePlayerTrainerInRoomDoc } from './masterEdit';
import { createEmptyArenaState } from './normalize';
import {
  addCaughtOrObtainedPokemonToLists,
  applyDepositPokemonInRoomDoc,
  applyGiftPokemonInRoomDoc,
  applyGroupRewardInRoomDoc,
  applyItemTransferInRoomDoc,
  applyMoneyTransferInRoomDoc,
  depositPokemonToPcBox,
  realignArenaAfterSwitchOut,
  removePokemonFromPcBox,
  swapTeamAndPcBoxPokemon,
  updatePokemonInPcBox,
} from './players';
import { PLAYER_BOUNDS, isSafeRecordKey, sanitizeBoundedInventory } from './shared';

describe('roomHelpers/players', () => {
  describe('PC Box pure list helpers', () => {
    it('swapTeamAndPcBoxPokemon swaps matching instances and rejects missing IDs', () => {
      const pika = makeTestPokemon('team-1', 'Pikachu');
      const bulba = makeTestPokemon('box-1', 'Bulbasaur');

      const failed = swapTeamAndPcBoxPokemon([pika], [bulba], 'missing', 'box-1');
      expect(failed.ok).toBe(false);
      expect(failed.reason).toBeTruthy();

      const ok = swapTeamAndPcBoxPokemon([pika], [bulba], 'team-1', 'box-1');
      expect(ok.ok).toBe(true);
      expect(ok.team.map((p) => p.instanceId)).toEqual(['box-1']);
      expect(ok.pcBox.map((p) => p.instanceId)).toEqual(['team-1']);
    });

    it('removePokemonFromPcBox removes only the matching instanceId', () => {
      const a = makeTestPokemon('box-1', 'Eevee');
      const b = makeTestPokemon('box-2', 'Vulpix');
      const next = removePokemonFromPcBox([a, b], 'box-1');
      expect(next.map((p) => p.instanceId)).toEqual(['box-2']);
    });

    it('updatePokemonInPcBox supports both object patches and updater functions', () => {
      const a = makeTestPokemon('box-1', 'Eevee', { currentHp: 4 });
      const b = makeTestPokemon('box-2', 'Vulpix', { currentHp: 5 });

      const patched = updatePokemonInPcBox([a, b], 'box-1', { nickname: 'Sparky' });
      expect(patched[0].nickname).toBe('Sparky');
      expect(patched[1].nickname).toBe('Vulpix');

      const mapped = updatePokemonInPcBox(patched, 'box-2', (prev) => ({
        ...prev,
        currentHp: prev.currentHp - 2,
      }));
      expect(mapped[1].currentHp).toBe(3);
    });
  });

  describe('realignArenaAfterSwitchOut', () => {
    it('replaces outgoing combatant in primary slot, battlefield sides, and turn tracker', () => {
      const replacement = makeTestPokemon('pika-2', 'Raichu');
      const arena = {
        ...createEmptyArenaState(),
        battleStatus: 'active' as const,
        attackerId: 'p1:pika-1',
        defenderId: 'wild:w-1',
        attackerModifiers: { strength: 2 },
        attackerActionNumber: 3,
        battlefield: {
          terrain: 'none' as const,
          attackerHazards: [],
          defenderHazards: [],
          attackerScreens: [],
          defenderScreens: [],
          battleFormat: '2v2' as const,
          allySideIds: ['p1:pika-1', 'p2:bulba-1'],
          foeSideIds: ['wild:w-1'],
          activeRedirections: [
            {
              refId: 'p1:pika-1',
              kind: 'follow_me' as const,
              side: 'ally' as const,
              sourceLabel: 'Pikachu',
              round: 2,
            },
          ],
        },
        turnTracker: {
          active: true,
          freeplayPaused: false,
          round: 2,
          activeTurnRefId: 'p1:pika-1',
          entries: [
            {
              refId: 'p1:pika-1',
              displayName: 'Pikachu',
              side: 'players' as const,
              baseInitiative: 5,
              initiativeDie: 3,
              initiativeTotal: 8,
              actionsUsed: 1,
              switchesUsedThisRound: 0,
              turnCompleted: false,
              delayed: false,
              entityKind: 'pokemon' as const,
            },
          ],
        },
      };

      const realigned = realignArenaAfterSwitchOut({
        arena,
        playerId: 'p1',
        outgoingInstanceId: 'pika-1',
        replacement,
      });

      expect(realigned.attackerId).toBe('p1:pika-2');
      expect(realigned.attackerModifiers).toEqual({});
      expect(realigned.attackerActionNumber).toBe(1);
      expect(realigned.battlefield?.allySideIds).toEqual(['p1:pika-2', 'p2:bulba-1']);
      expect(realigned.battlefield?.activeRedirections).toEqual([]);
      expect(realigned.turnTracker?.entries[0].refId).toBe('p1:pika-2');
      expect(realigned.turnTracker?.entries[0].displayName).toBe('Raichu');
      expect(realigned.turnTracker?.activeTurnRefId).toBe('p1:pika-2');
    });

    it('removes outgoing combatant cleanly when no replacement is provided', () => {
      const arena = {
        ...createEmptyArenaState(),
        attackerId: 'p1:pika-1',
        defenderId: 'wild:w-1',
        turnTracker: {
          active: true,
          freeplayPaused: false,
          round: 1,
          activeTurnRefId: 'p1:pika-1',
          entries: [
            {
              refId: 'p1:pika-1',
              displayName: 'Pikachu',
              side: 'players' as const,
              baseInitiative: 5,
              initiativeDie: 3,
              initiativeTotal: 8,
              actionsUsed: 0,
              switchesUsedThisRound: 0,
              turnCompleted: false,
              delayed: false,
              entityKind: 'pokemon' as const,
            },
            {
              refId: 'wild:w-1',
              displayName: 'Zubat',
              side: 'foes' as const,
              baseInitiative: 4,
              initiativeDie: 2,
              initiativeTotal: 6,
              actionsUsed: 0,
              switchesUsedThisRound: 0,
              turnCompleted: false,
              delayed: false,
              entityKind: 'pokemon' as const,
            },
          ],
        },
      };

      const realigned = realignArenaAfterSwitchOut({
        arena,
        playerId: 'p1',
        outgoingInstanceId: 'pika-1',
      });

      expect(realigned.attackerId).toBeNull();
      expect(realigned.turnTracker?.entries.map((e) => e.refId)).toEqual(['wild:w-1']);
      expect(realigned.turnTracker?.activeTurnRefId).toBe('wild:w-1');
    });
  });

  describe('inventory prototype key guards', () => {
    const FORBIDDEN_KEYS = [
      'toString',
      'valueOf',
      'constructor',
      'hasOwnProperty',
      '__proto__',
      'prototype',
      ' toString ',
      '   ',
      '',
    ];

    it('isSafeRecordKey rejects prototype and forbidden keys while allowing normal item IDs', () => {
      for (const key of FORBIDDEN_KEYS) {
        expect(isSafeRecordKey(key), `expected ${JSON.stringify(key)} to be rejected`).toBe(false);
      }
      expect(isSafeRecordKey('pozione')).toBe(true);
      expect(isSafeRecordKey('superpozione')).toBe(true);
      expect(isSafeRecordKey('fire-stone')).toBe(true);
    });

    it('sanitizeBoundedInventory drops prototype-shadowing and forbidden keys', () => {
      const raw: Record<string, unknown> = {
        pozione: 3,
        toString: 5,
        valueOf: 2,
        constructor: 1,
        hasOwnProperty: 4,
        prototype: 1,
      };
      Object.defineProperty(raw, '__proto__', {
        value: 9,
        enumerable: true,
        configurable: true,
      });

      const sanitized = sanitizeBoundedInventory(raw);
      expect(sanitized).toEqual({ pozione: 3 });
      expect(Object.prototype.hasOwnProperty.call(sanitized, 'toString')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(sanitized, 'constructor')).toBe(false);
      expect(Object.prototype.hasOwnProperty.call(sanitized, '__proto__')).toBe(false);
    });

    it('applyItemTransferInRoomDoc rejects prototype and forbidden keys without mutating inventories', () => {
      const room = makeTestRoomDoc();
      for (const key of FORBIDDEN_KEYS) {
        const res = applyItemTransferInRoomDoc(room, 'plr_alice', 'plr_bob', key, 1, 'patch-1', 2000);
        expect(res.ok, `expected transfer of ${JSON.stringify(key)} to fail`).toBe(false);
        expect(res.qty).toBe(0);
        expect(res.fromNextInv).toBeUndefined();
        expect(res.toNextInv).toBeUndefined();
        expect(res.firestoreFields).toBeUndefined();
      }
      expect(room.players.plr_alice.inventory).toEqual({
        potion: 3,
        protein: 2,
        'fire-stone': 1,
        'thunder-stone': 1,
      });
      expect(room.players.plr_bob.inventory).toEqual({ 'super-potion': 2 });
    });

    it('applyItemTransferInRoomDoc transfers normal item IDs and ignores non-finite values', () => {
      const room = makeTestRoomDoc();
      const res = applyItemTransferInRoomDoc(room, 'plr_alice', 'plr_bob', ' potion ', 2, 'patch-ok', 2000);
      expect(res.ok).toBe(true);
      expect(res.qty).toBe(2);
      expect(res.fromNextInv?.potion).toBe(1);
      expect(res.toNextInv?.potion).toBe(2);

      // Corrupted non-finite existing quantity on sender should be treated as 0
      const corruptedRoom = makeTestRoomDoc();
      corruptedRoom.players.plr_alice.inventory = { potion: Number.NaN };
      const failed = applyItemTransferInRoomDoc(
        corruptedRoom,
        'plr_alice',
        'plr_bob',
        'potion',
        1,
        'patch-nan',
        2000,
      );
      expect(failed.ok).toBe(false);
    });

    it('applyGroupRewardInRoomDoc ignores prototype and forbidden item keys', () => {
      const room = makeTestRoomDoc();
      for (const key of FORBIDDEN_KEYS) {
        const res = applyGroupRewardInRoomDoc(
          room,
          ['plr_alice', 'plr_bob'],
          { itemId: key, itemQty: 2 },
          () => 'patch-reward',
          2000,
        );
        expect(res.affectedCount, `expected reward of ${JSON.stringify(key)} to affect 0`).toBe(0);
        expect(res.updatedEntries).toEqual({});
        expect(res.firestoreFields).toEqual({});
      }

      // Money reward still applies while forbidden itemId is ignored
      const mixed = applyGroupRewardInRoomDoc(
        room,
        ['plr_alice'],
        { moneyDelta: 250, itemId: 'toString', itemQty: 3 },
        () => 'patch-mixed',
        2000,
      );
      expect(mixed.affectedCount).toBe(1);
      expect(mixed.updatedEntries.plr_alice.money).toBe(1750);
      expect(mixed.firestoreFields['players.plr_alice.inventory']).toBeUndefined();

      // Normal item reward continues to work
      const valid = applyGroupRewardInRoomDoc(
        room,
        ['plr_bob'],
        { itemId: 'pozione', itemQty: 2 },
        () => 'patch-valid',
        2000,
      );
      expect(valid.affectedCount).toBe(1);
      expect(valid.updatedEntries.plr_bob.inventory).toEqual({
        'super-potion': 2,
        pozione: 2,
      });
    });

    it('applyMasterUpdatePlayerTrainerInRoomDoc ignores prototype keys in inventoryDeltas and removeInventoryItemIds', () => {
      const room = makeTestRoomDoc();
      const deltas: Record<string, number> = {
        toString: 2,
        valueOf: 3,
        constructor: 1,
        hasOwnProperty: 4,
        prototype: 1,
        ' toString ': 1,
      };
      Object.defineProperty(deltas, '__proto__', {
        value: 5,
        enumerable: true,
        configurable: true,
      });

      const noOp = applyMasterUpdatePlayerTrainerInRoomDoc(
        room,
        'plr_alice',
        {
          inventoryDeltas: deltas,
          removeInventoryItemIds: ['toString', 'valueOf', 'constructor', 'hasOwnProperty', '__proto__'],
        },
        'patch-master-noop',
        2000,
      );
      expect(noOp.ok).toBe(false);

      // Valid delta alongside forbidden keys applies only the valid key
      const mixed = applyMasterUpdatePlayerTrainerInRoomDoc(
        room,
        'plr_alice',
        {
          inventoryDeltas: { ...deltas, superpozione: 2 },
          removeInventoryItemIds: ['toString', 'protein'],
        },
        'patch-master-ok',
        2000,
      );
      expect(mixed.ok).toBe(true);
      expect(mixed.updatedEntry?.inventory).toEqual({
        potion: 3,
        'fire-stone': 1,
        'thunder-stone': 1,
        superpozione: 2,
      });
      expect(
        Object.prototype.hasOwnProperty.call(mixed.updatedEntry?.inventory ?? {}, 'toString'),
      ).toBe(false);
    });
  });

  describe('PLAYER_BOUNDS enforcement', () => {
    function makeFullInventory(count: number, prefix = 'item'): Record<string, number> {
      const inv: Record<string, number> = {};
      for (let i = 0; i < count; i += 1) {
        inv[`${prefix}-${i}`] = 1;
      }
      return inv;
    }

    function makeFullPcBox(count: number) {
      return Array.from({ length: count }, (_, i) =>
        makeTestPokemon(`pc-${i}`, `Mon${i}`),
      );
    }

    it('applyGroupRewardInRoomDoc clamps money at PLAYER_BOUNDS.money and enforces 300-key inventory cap', () => {
      const base = makeTestRoomDoc();
      const fullInv = makeFullInventory(PLAYER_BOUNDS.inventory);
      const room = makeTestRoomDoc({
        players: {
          ...base.players,
          plr_alice: {
            ...base.players.plr_alice,
            money: PLAYER_BOUNDS.money - 50,
            inventory: fullInv,
          },
        },
      });

      // Money clamps at PLAYER_BOUNDS.money and new key is skipped when at 300 keys
      const newKeyRes = applyGroupRewardInRoomDoc(
        room,
        ['plr_alice'],
        { moneyDelta: 500, itemId: 'brand-new-item', itemQty: 3 },
        () => 'patch-cap-1',
        3000,
      );
      expect(newKeyRes.affectedCount).toBe(1);
      expect(newKeyRes.updatedEntries.plr_alice.money).toBe(PLAYER_BOUNDS.money);
      expect(newKeyRes.firestoreFields['players.plr_alice.money']).toBe(PLAYER_BOUNDS.money);
      const nextInvNew = newKeyRes.updatedEntries.plr_alice.inventory ?? {};
      expect(Object.keys(nextInvNew)).toHaveLength(PLAYER_BOUNDS.inventory);
      expect(Object.prototype.hasOwnProperty.call(nextInvNew, 'brand-new-item')).toBe(false);

      // Existing key is still incremented when already at 300 keys
      const existingKeyRes = applyGroupRewardInRoomDoc(
        room,
        ['plr_alice'],
        { itemId: 'item-0', itemQty: 4 },
        () => 'patch-cap-2',
        3001,
      );
      const nextInvExisting = existingKeyRes.updatedEntries.plr_alice.inventory ?? {};
      expect(Object.keys(nextInvExisting)).toHaveLength(PLAYER_BOUNDS.inventory);
      expect(nextInvExisting['item-0']).toBe(5);
    });

    it('applyMoneyTransferInRoomDoc rejects recipient overflow before debiting sender', () => {
      const base = makeTestRoomDoc();
      const room = makeTestRoomDoc({
        players: {
          ...base.players,
          plr_alice: {
            ...base.players.plr_alice,
            money: 1000,
          },
          plr_bob: {
            ...base.players.plr_bob,
            money: PLAYER_BOUNDS.money - 100,
          },
        },
      });

      const rejected = applyMoneyTransferInRoomDoc(
        room,
        'plr_alice',
        'plr_bob',
        101,
        'patch-money-cap',
        4000,
      );
      expect(rejected.ok).toBe(false);
      expect(rejected.amount).toBe(0);
      expect(rejected.errorIt).toBeTruthy();
      expect(rejected.fromNextMoney).toBeUndefined();
      expect(rejected.toNextMoney).toBeUndefined();
      expect(rejected.firestoreFields).toBeUndefined();
      expect(room.players.plr_alice.money).toBe(1000);
      expect(room.players.plr_bob.money).toBe(PLAYER_BOUNDS.money - 100);

      // Exact boundary succeeds
      const exact = applyMoneyTransferInRoomDoc(
        room,
        'plr_alice',
        'plr_bob',
        100,
        'patch-money-exact',
        4001,
      );
      expect(exact.ok).toBe(true);
      expect(exact.amount).toBe(100);
      expect(exact.fromNextMoney).toBe(900);
      expect(exact.toNextMoney).toBe(PLAYER_BOUNDS.money);
    });

    it('applyItemTransferInRoomDoc rejects new key on capped recipient before debiting sender, allows existing key', () => {
      const base = makeTestRoomDoc();
      const fullInv = makeFullInventory(PLAYER_BOUNDS.inventory);
      const room = makeTestRoomDoc({
        players: {
          ...base.players,
          plr_alice: {
            ...base.players.plr_alice,
            inventory: { potion: 5, 'item-0': 3 },
          },
          plr_bob: {
            ...base.players.plr_bob,
            inventory: fullInv,
          },
        },
      });

      const rejected = applyItemTransferInRoomDoc(
        room,
        'plr_alice',
        'plr_bob',
        'potion',
        2,
        'patch-item-cap',
        5000,
      );
      expect(rejected.ok).toBe(false);
      expect(rejected.qty).toBe(0);
      expect(rejected.errorIt).toBeTruthy();
      expect(rejected.fromNextInv).toBeUndefined();
      expect(rejected.toNextInv).toBeUndefined();
      expect(rejected.firestoreFields).toBeUndefined();
      expect(room.players.plr_alice.inventory?.potion).toBe(5);

      // Existing key on capped recipient succeeds
      const allowed = applyItemTransferInRoomDoc(
        room,
        'plr_alice',
        'plr_bob',
        'item-0',
        2,
        'patch-item-existing',
        5001,
      );
      expect(allowed.ok).toBe(true);
      expect(allowed.qty).toBe(2);
      expect(allowed.fromNextInv?.['item-0']).toBe(1);
      expect(allowed.toNextInv?.['item-0']).toBe(3);
      expect(Object.keys(allowed.toNextInv ?? {})).toHaveLength(PLAYER_BOUNDS.inventory);
    });

    it('enforces PLAYER_BOUNDS.pcBox in depositPokemonToPcBox, addCaughtOrObtainedPokemonToLists, applyDepositPokemonInRoomDoc, and applyGiftPokemonInRoomDoc', () => {
      const fullTeam = Array.from({ length: 6 }, (_, i) =>
        makeTestPokemon(`team-${i}`, `TeamMon${i}`),
      );
      const fullPcBox = makeFullPcBox(PLAYER_BOUNDS.pcBox);
      const incoming = makeTestPokemon('new-1', 'Eevee');

      const depRes = depositPokemonToPcBox(fullTeam, fullPcBox, 'team-1');
      expect(depRes.ok).toBe(false);
      expect(depRes.reason).toBeTruthy();
      expect(depRes.team).toHaveLength(6);
      expect(depRes.pcBox).toHaveLength(PLAYER_BOUNDS.pcBox);

      const addFullRes = addCaughtOrObtainedPokemonToLists(fullTeam, fullPcBox, incoming);
      expect(addFullRes.ok).toBe(false);
      expect(addFullRes.reason).toBeTruthy();
      expect(addFullRes.pcBox).toHaveLength(PLAYER_BOUNDS.pcBox);

      // With room in active team (< 6), adding still succeeds even if pcBox is at 300
      const addTeamRes = addCaughtOrObtainedPokemonToLists(fullTeam.slice(0, 5), fullPcBox, incoming);
      expect(addTeamRes.ok).toBe(true);
      expect(addTeamRes.destination).toBe('added_to_team');
      expect(addTeamRes.team).toHaveLength(6);
      expect(addTeamRes.pcBox).toHaveLength(PLAYER_BOUNDS.pcBox);

      const base = makeTestRoomDoc();
      const cappedRoom = makeTestRoomDoc({
        players: {
          ...base.players,
          plr_alice: {
            ...base.players.plr_alice,
            team: fullTeam,
            pcBox: fullPcBox,
          },
        },
      });

      const roomDeposit = applyDepositPokemonInRoomDoc(
        cappedRoom,
        'plr_alice',
        'team-1',
        'patch-dep-cap',
        6000,
      );
      expect(roomDeposit.ok).toBe(false);
      expect(roomDeposit.reason).toBeTruthy();
      expect(roomDeposit.firestoreFields).toBeUndefined();

      const roomGift = applyGiftPokemonInRoomDoc(
        cappedRoom,
        'plr_alice',
        incoming,
        { sourceLabel: 'Premio' },
        'patch-gift-cap',
        6001,
      );
      expect(roomGift.ok).toBe(false);
      expect(roomGift.reason).toBeTruthy();
      expect(roomGift.firestoreFields).toBeUndefined();
    });
  });
});
