import { describe, expect, it } from 'vitest';
import { makeTestPokemon, makeTestRoomDoc } from '../firestoreTestHarness';
import {
  applyCombatHitResolutionInRoomDoc,
  applyCombatantSwitchInRoomDoc,
  applyMultiKoReplacementsInArena,
  resolveCombatHitResolutionState,
} from './combat';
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

  describe('resolveCombatHitResolutionState & applyCombatHitResolutionInRoomDoc', () => {
    it('applies terrain, screens, hazards, extraUpdatedPokemons, preserves persisted timers, and returns per-stat outcomes', () => {
      const attacker = makeTestPokemon('starter-bulbasaur', 'Bulba Alice');
      const defender = makeTestPokemon('wild-rattata', 'Rattata Selvatico');
      const extraAlly = makeTestPokemon('ally-2', 'Charmander', {
        perishSongRounds: 3,
      });

      const doc = makeTestRoomDoc();
      doc.players['plr_alice'].team = [attacker, extraAlly];
      doc.arena.attackerModifiers = { strength: 1 };
      doc.arena.attackerModifierChannels = { strength: { buff: 1, debuff: 0 } };
      doc.arena.battlefield = {
        terrain: 'none',
        weatherRoundsLeft: 4,
        trickRoomActive: true,
        attackerTailwindRounds: 2,
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: ['light-screen'],
        screenRoundsLeft: {
          attacker: {},
          defender: { 'light-screen': 4 },
        },
      };

      const res = resolveCombatHitResolutionState({
        arena: doc.arena,
        weather: 'rain',
        payload: {
          attackerPokemon: attacker,
          defenderPokemon: defender,
          attackerStatChanges: { strength: 1, special: 2, dexterity: 1 },
          postMoveEffects: {
            nextTerrain: 'electric',
            terrainRounds: 5,
            addAttackerScreen: 'reflect',
            screenRounds: 4,
            addDefenderHazard: 'stealth-rock',
          },
        },
      });

      expect(res.nextArena.battlefield?.terrain).toBe('electric');
      expect(res.nextArena.battlefield?.terrainRoundsLeft).toBe(5);
      expect(res.nextArena.battlefield?.attackerScreens).toContain('reflect');
      expect(res.nextArena.battlefield?.screenRoundsLeft?.attacker?.reflect).toBe(4);
      // Preserves persisted timers on battlefield
      expect(res.nextArena.battlefield?.screenRoundsLeft?.defender?.['light-screen']).toBe(4);
      expect(res.nextArena.battlefield?.weatherRoundsLeft).toBe(4);
      expect(res.nextArena.battlefield?.trickRoomActive).toBe(true);
      expect(res.nextArena.battlefield?.attackerTailwindRounds).toBe(2);
      expect(res.nextArena.battlefield?.defenderHazards).toContain('stealth-rock');

      // Per-stat outcomes report non-stacking unchanged + changed stats
      const strOutcome = res.statChangeOutcomes.find((o) => o.stat === 'strength');
      const spOutcome = res.statChangeOutcomes.find((o) => o.stat === 'special');
      const dexOutcome = res.statChangeOutcomes.find((o) => o.stat === 'dexterity');
      expect(strOutcome?.changed).toBe(false);
      expect(strOutcome?.netValue).toBe(1);
      expect(spOutcome?.changed).toBe(true);
      expect(spOutcome?.netValue).toBe(2);
      expect(dexOutcome?.changed).toBe(true);
      expect(dexOutcome?.netValue).toBe(1);

      // Extra updated Pokemons (e.g. Perish Song) are synced into firestoreFields
      const roomRes = applyCombatHitResolutionInRoomDoc(doc, {
        attackerPokemon: attacker,
        defenderPokemon: defender,
        extraUpdatedPokemons: [extraAlly],
        nextTerrain: 'grassy',
        terrainRoundsLeft: 4,
        liveBattlePatch: { effectsApplied: true },
      });
      expect(roomRes.nextArena.battlefield?.terrain).toBe('grassy');
      expect(roomRes.nextArena.battlefield?.terrainRoundsLeft).toBe(4);
      expect(roomRes.firestoreFields['liveBattle.effectsApplied']).toBe(true);
    });
  });

  describe('applyCombatantSwitchInRoomDoc', () => {
    it('atomically resets outgoing volatiles, swaps slot, syncs sides, preserves pivot state, and applies Sticky Web', () => {
      const outgoing = makeTestPokemon('starter-bulbasaur', 'Bulba Alice', {
        flinched: true,
        trappedRounds: 2,
        choiceLockedMoveId: 'tackle',
        substituteHp: 3,
      });
      const incoming = makeTestPokemon('bench-squirtle', 'Squirtle', {
        currentHp: 6,
      });
      const doc = makeTestRoomDoc();
      doc.players['plr_alice'].team = [outgoing, incoming];
      doc.arena.battleStatus = 'active';
      doc.arena.attackerId = 'plr_alice:starter-bulbasaur';
      doc.arena.defenderId = 'wild:wild-rattata';
      doc.arena.battlefield = {
        terrain: 'misty',
        terrainRoundsLeft: 2,
        attackerHazards: ['stealth-rock', 'sticky-web'],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
        allySideIds: ['plr_alice:starter-bulbasaur'],
        foeSideIds: ['wild:wild-rattata'],
      };

      const res = applyCombatantSwitchInRoomDoc(doc, {
        side: 'attacker',
        nextRefId: 'plr_alice:bench-squirtle',
        outgoingRefId: 'plr_alice:starter-bulbasaur',
        isPivot: true,
        passesStatBoosts: true,
        savedActionNumber: 3,
        savedModifiers: { strength: 2, dexterity: 1, special: 1 },
        savedInit: { baseInitiative: 4, rolledDie: 5, total: 9 } as never,
        updatedIncomingPokemon: { ...incoming, currentHp: 5 },
        incomingDexModifierDelta: -1,
      });

      expect(res.nextArena.attackerId).toBe('plr_alice:bench-squirtle');
      expect(res.nextArena.attackerActionNumber).toBe(3);
      expect(res.nextArena.attackerModifiers).toEqual({
        strength: 2,
        dexterity: 0,
        special: 1,
      });
      expect(res.nextArena.battlefield?.allySideIds).toEqual([
        'plr_alice:bench-squirtle',
      ]);
      expect(res.nextArena.battlefield?.terrainRoundsLeft).toBe(2);
      expect(res.firestoreFields['liveBattle.attackerInit']).toEqual({
        baseInitiative: 4,
        rolledDie: 5,
        total: 9,
      });
      expect(res.firestoreFields['liveBattle.selectedMoveId']).toBe('');
      expect(res.firestoreFields['liveBattle.damageApplied']).toBe(false);
    });
  });
});
