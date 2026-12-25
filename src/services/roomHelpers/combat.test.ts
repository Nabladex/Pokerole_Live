import { describe, expect, it } from 'vitest';
import { makeTestPokemon } from '../firestoreTestHarness';
import { applyMultiKoReplacementsInArena } from './combat';
import { createEmptyArenaState } from './normalize';

describe('roomHelpers/combat', () => {
  describe('applyMultiKoReplacementsInArena', () => {
    it('replaces multiple KO combatants across ally and foe sides and cleans outgoing volatiles', () => {
      const outgoingAlly = makeTestPokemon('a1', 'Pikachu', {
        flinched: true,
        isSeeded: true,
      });
      const incomingAlly = makeTestPokemon('a2', 'Charmander');
      const incomingFoe = makeTestPokemon('f2', 'Geodude');

      const arena = {
        ...createEmptyArenaState(),
        battleStatus: 'active' as const,
        attackerId: 'p1:a1',
        defenderId: 'wild:f1',
        attackerModifiers: { strength: 2 },
        defenderModifiers: { defense: -1 },
        battlefield: {
          terrain: 'none' as const,
          attackerHazards: [],
          defenderHazards: [],
          attackerScreens: [],
          defenderScreens: [],
          battleFormat: '2v2' as const,
          allySideIds: ['p1:a1', 'p2:b1'],
          foeSideIds: ['wild:f1', 'wild:f3'],
        },
        turnTracker: {
          active: true,
          freeplayPaused: false,
          round: 2,
          activeTurnRefId: 'p1:a1',
          entries: [
            {
              refId: 'p1:a1',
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
            {
              refId: 'wild:f1',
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

      const res = applyMultiKoReplacementsInArena(arena, {
        replacements: [
          {
            side: 'ally',
            replacedRefId: 'p1:a1',
            replacementRefId: 'p1:a2',
            replacementDisplayName: 'Charmander',
            replacementBaseInitiative: 4,
            replacementOwnerId: 'p1',
            outgoingPokemon: outgoingAlly,
            updatedReplacementPokemon: incomingAlly,
          },
          {
            side: 'foe',
            replacedRefId: 'wild:f1',
            replacementRefId: 'wild:f2',
            replacementDisplayName: 'Geodude',
            replacementBaseInitiative: 2,
            updatedReplacementPokemon: incomingFoe,
          },
        ],
        logEntries: [
          {
            id: 'log-ko-1',
            timestamp: '12:00:00',
            round: 2,
            kind: 'info',
            text: 'Subentri multi-KO completati',
          },
        ],
      });

      expect(res.nextArena.attackerId).toBe('p1:a2');
      expect(res.nextArena.defenderId).toBe('wild:f2');
      expect(res.nextArena.attackerModifiers).toEqual({});
      expect(res.nextArena.defenderModifiers).toEqual({});
      expect(res.nextArena.battlefield?.allySideIds).toEqual(['p1:a2', 'p2:b1']);
      expect(res.nextArena.battlefield?.foeSideIds).toEqual(['wild:f2', 'wild:f3']);
      expect(res.updatedPokemons.find((p) => p.instanceId === 'a1')?.flinched).toBe(false);
      expect(res.updatedPokemons.find((p) => p.instanceId === 'a1')?.isSeeded).toBe(false);
      expect(res.nextArena.combatLog[0].text).toBe('Subentri multi-KO completati');
    });
  });
});
