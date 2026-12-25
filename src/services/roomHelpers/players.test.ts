import { describe, expect, it } from 'vitest';
import { makeTestPokemon } from '../firestoreTestHarness';
import { createEmptyArenaState } from './normalize';
import {
  realignArenaAfterSwitchOut,
  removePokemonFromPcBox,
  swapTeamAndPcBoxPokemon,
  updatePokemonInPcBox,
} from './players';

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
});
