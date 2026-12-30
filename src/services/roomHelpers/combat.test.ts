import { describe, expect, it } from 'vitest';
import {
  applyBatonPassPayload,
  extractBatonPassPayload,
} from '../../engine/moveFormulas';
import type { WeatherId } from '../../types';
import { makeTestPokemon, makeTestRoomDoc } from '../firestoreTestHarness';
import {
  applyBatonPassSwitchInArena,
  applyCombatHitResolutionInRoomDoc,
  applyCombatantSwitchInRoomDoc,
  applyEndRoundCommitInRoomDoc,
  applyMultiKoReplacementsInArena,
  applyMultiTargetCombatHitInRoomDoc,
  completeBattleWithRewardsInRoomDoc,
  deployMultiKoReplacementsInRoomDoc,
  deployNpcReplacementInRoomDoc,
  resolveCombatHitResolutionState,
  resolveEndRoundCommitState,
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

  describe('resolveEndRoundCommitState', () => {
    it('applies valid weather and falls back to current weather on invalid weather IDs', () => {
      const baseArena = createEmptyArenaState();

      const validRes = resolveEndRoundCommitState({
        arena: baseArena,
        weather: 'none',
        payload: {
          nextRound: 2,
          weather: 'rain',
        },
        now: 1700000000000,
      });
      expect(validRes.nextWeather).toBe('rain');
      expect(validRes.nextArena.round).toBe(2);

      const invalidRes = resolveEndRoundCommitState({
        arena: baseArena,
        weather: 'sunny',
        payload: {
          nextRound: 3,
          weather: 'acid-rain' as unknown as WeatherId,
        },
        now: 1700000000000,
      });
      expect(invalidRes.nextWeather).toBe('sunny');
    });

    it('ignores non-string or whitespace-only logEntry.text without throwing and logs valid text', () => {
      const baseArena = createEmptyArenaState();

      const nonStringRes = resolveEndRoundCommitState({
        arena: baseArena,
        weather: 'none',
        payload: {
          nextRound: 2,
          logEntry: {
            kind: 'info',
            text: 42 as unknown as string,
          },
        },
        now: 1700000000000,
      });
      expect(nonStringRes.nextArena.combatLog).toEqual([]);

      const nullTextRes = resolveEndRoundCommitState({
        arena: baseArena,
        weather: 'none',
        payload: {
          nextRound: 2,
          logEntry: {
            kind: 'info',
            text: null as unknown as string,
          },
        },
        now: 1700000000000,
      });
      expect(nullTextRes.nextArena.combatLog).toEqual([]);

      const whitespaceRes = resolveEndRoundCommitState({
        arena: baseArena,
        weather: 'none',
        payload: {
          nextRound: 2,
          logEntry: {
            kind: 'info',
            text: '   ',
          },
        },
        now: 1700000000000,
      });
      expect(whitespaceRes.nextArena.combatLog).toEqual([]);

      const validTextRes = resolveEndRoundCommitState({
        arena: baseArena,
        weather: 'none',
        payload: {
          nextRound: 2,
          logEntry: {
            kind: 'info',
            text: 'Fine del round 1',
          },
        },
        now: 1700000000000,
      });
      expect(validTextRes.nextArena.combatLog).toHaveLength(1);
      expect(validTextRes.nextArena.combatLog[0].text).toBe('Fine del round 1');
    });

    it('syncs modifiersByRefId and modifierChannelsByRefId on attacker and defender dexterity deltas when tracked', () => {
      const arena = {
        ...createEmptyArenaState(),
        attackerId: 'p1:a1',
        defenderId: 'wild:f1',
        attackerModifiers: { strength: 1, dexterity: 1 },
        attackerModifierChannels: {
          strength: { buff: 1, debuff: 0 },
          dexterity: { buff: 1, debuff: 0 },
        },
        defenderModifiers: { defense: -1 },
        defenderModifierChannels: {
          defense: { buff: 0, debuff: -1 },
        },
        modifiersByRefId: {
          'p1:a1': { strength: 1, dexterity: 1 },
          'wild:f1': { defense: -1 },
          'p2:b1': { special: 2 },
        },
        modifierChannelsByRefId: {
          'p1:a1': {
            strength: { buff: 1, debuff: 0 },
            dexterity: { buff: 1, debuff: 0 },
          },
          'wild:f1': {
            defense: { buff: 0, debuff: -1 },
          },
          'p2:b1': {
            special: { buff: 2, debuff: 0 },
          },
        },
      };

      const res = resolveEndRoundCommitState({
        arena,
        weather: 'none',
        payload: {
          nextRound: 2,
          attackerDexterityDelta: 2,
          defenderDexterityDelta: -1,
        },
        now: 1700000000000,
      });

      expect(res.nextArena.attackerModifiers).toEqual({
        strength: 1,
        dexterity: 2,
      });
      expect(res.nextArena.modifiersByRefId?.['p1:a1']).toEqual({
        strength: 1,
        dexterity: 2,
      });
      expect(res.nextArena.modifierChannelsByRefId?.['p1:a1']).toEqual(
        res.nextArena.attackerModifierChannels,
      );

      expect(res.nextArena.defenderModifiers).toEqual({
        defense: -1,
        dexterity: -1,
      });
      expect(res.nextArena.modifiersByRefId?.['wild:f1']).toEqual({
        defense: -1,
        dexterity: -1,
      });
      expect(res.nextArena.modifierChannelsByRefId?.['wild:f1']).toEqual(
        res.nextArena.defenderModifierChannels,
      );

      // Unrelated combatants remain untouched
      expect(res.nextArena.modifiersByRefId?.['p2:b1']).toEqual({ special: 2 });
    });

    it('leaves modifiersByRefId and modifierChannelsByRefId unchanged when active combatants are not tracked', () => {
      const arena = {
        ...createEmptyArenaState(),
        attackerId: 'p1:a1',
        defenderId: 'wild:f1',
        attackerModifiers: {},
        defenderModifiers: {},
        modifiersByRefId: {
          'p2:b1': { special: 1 },
        },
        modifierChannelsByRefId: {
          'p2:b1': { special: { buff: 1, debuff: 0 } },
        },
      };

      const res = resolveEndRoundCommitState({
        arena,
        weather: 'none',
        payload: {
          nextRound: 2,
          attackerDexterityDelta: 1,
          defenderDexterityDelta: -1,
        },
        now: 1700000000000,
      });

      expect(res.nextArena.attackerModifiers?.dexterity).toBe(1);
      expect(res.nextArena.defenderModifiers?.dexterity).toBe(-1);
      expect(res.nextArena.modifiersByRefId).toEqual({
        'p2:b1': { special: 1 },
      });
      expect(res.nextArena.modifierChannelsByRefId).toEqual({
        'p2:b1': { special: { buff: 1, debuff: 0 } },
      });
    });
  });

  describe('completeBattleWithRewardsInRoomDoc', () => {
    it('caps rewarded player money at 999,999,999 and ignores non-finite moneyDelta', () => {
      const doc = makeTestRoomDoc();
      doc.players.plr_alice.money = 999_999_900;

      const capped = completeBattleWithRewardsInRoomDoc(
        doc,
        {
          grantRewards: true,
          cleanArena: true,
          moneyDelta: 5000,
          trainingPointsDelta: 2,
          targetPlayerIds: ['plr_alice'],
        },
        () => 'patch-reward-cap',
        1700000020000,
      );

      expect(capped.firestoreFields['players.plr_alice.money']).toBe(999_999_999);

      const nonFinite = completeBattleWithRewardsInRoomDoc(
        doc,
        {
          grantRewards: true,
          cleanArena: true,
          moneyDelta: Number.POSITIVE_INFINITY,
          trainingPointsDelta: Number.NaN,
          targetPlayerIds: ['plr_alice'],
        },
        () => 'patch-reward-nan',
        1700000021000,
      );

      expect(nonFinite.firestoreFields['players.plr_alice.money']).toBeUndefined();
    });
  });

  describe('resolveCombatHitResolutionState reactive held-item validation', () => {
    it('does not delete non-Weakness-Policy heldItem (avanzi) when consumeDefenderWeaknessPolicy is set', () => {
      const attacker = makeTestPokemon('atk-1', 'Pikachu');
      const defender = makeTestPokemon('def-1', 'Snorlax', {
        heldItem: 'avanzi',
        currentHp: 8,
      });
      const roomDoc = makeTestRoomDoc();
      roomDoc.players.plr_alice.team = [attacker];
      roomDoc.wildRoster = [defender];
      roomDoc.arena = {
        ...createEmptyArenaState(),
        battleStatus: 'active',
        attackerId: 'plr_alice:atk-1',
        defenderId: 'wild:def-1',
      };

      const res = applyCombatHitResolutionInRoomDoc(
        roomDoc,
        {
          attackerPokemon: attacker,
          defenderPokemon: defender,
          netDamage: 2,
          damageResult: { consumeDefenderWeaknessPolicy: true },
        },
        'patch-no-wp-delete',
        1700000030000,
      );

      const persistedDef = (res.firestoreFields.wildRoster as typeof roomDoc.wildRoster)[0];
      expect(persistedDef.heldItem).toBe('avanzi');
      expect(persistedDef.itemConsumedInBattle).toBeFalsy();
      expect(res.nextArena.defenderModifiers.strength).toBeUndefined();
      expect(res.nextArena.defenderModifiers.special).toBeUndefined();
    });

    it('consumes legitimate vulneropolizza, palloncino, herbs, and berries without payload.itemsMap', () => {
      const attacker = makeTestPokemon('atk-1', 'Pikachu', {
        heldItem: 'erbachiara',
        currentHp: 6,
      });
      const defenderWp = makeTestPokemon('def-wp', 'Tyranitar', {
        heldItem: 'vulneropolizza',
        currentHp: 8,
      });

      const wpRes = resolveCombatHitResolutionState({
        arena: createEmptyArenaState(),
        weather: 'none',
        payload: {
          attackerPokemon: attacker,
          defenderPokemon: defenderWp,
          attackerStatChanges: { defense: -1 },
          damageResult: { consumeDefenderWeaknessPolicy: true },
        },
        now: 1700000031000,
      });
      expect(wpRes.defenderPokemon?.heldItem).toBeUndefined();
      expect(wpRes.defenderPokemon?.itemConsumedInBattle).toBe(true);
      expect(wpRes.nextArena.defenderModifiers.strength).toBe(1);
      expect(wpRes.nextArena.defenderModifiers.special).toBe(1);
      // White Herb on attacker also triggers via built-in HELD_ITEM_EFFECTS
      expect(wpRes.attackerPokemon?.heldItem).toBeUndefined();
      expect(wpRes.attackerPokemon?.itemConsumedInBattle).toBe(true);
      expect(wpRes.nextArena.attackerModifiers.defense ?? 0).toBe(0);

      const defenderBalloon = makeTestPokemon('def-bal', 'Heatran', {
        heldItem: 'palloncino',
        currentHp: 8,
      });
      const balRes = resolveCombatHitResolutionState({
        arena: createEmptyArenaState(),
        weather: 'none',
        payload: {
          attackerPokemon: makeTestPokemon('atk-2', 'Pikachu'),
          defenderPokemon: defenderBalloon,
          damageResult: { popDefenderAirBalloon: true },
        },
        now: 1700000032000,
      });
      expect(balRes.defenderPokemon?.heldItem).toBeUndefined();
      expect(balRes.defenderPokemon?.itemConsumedInBattle).toBe(true);

      // Mental Herb & Sitrus Berry trigger via built-in fallbacks when itemsMap is omitted
      const mentalAtk = makeTestPokemon('atk-mh', 'Alakazam', {
        heldItem: 'mentalerba',
        tauntedRounds: 2,
        currentHp: 6,
      });
      const berryDef = makeTestPokemon('def-br', 'Snorlax', {
        heldItem: 'baccacedro',
        currentHp: 2,
      });
      const herbBerryRes = resolveCombatHitResolutionState({
        arena: createEmptyArenaState(),
        weather: 'none',
        payload: {
          attackerPokemon: mentalAtk,
          defenderPokemon: berryDef,
          defenderSpecies: {
            id: 'snorlax',
            name: 'Snorlax',
            nameIt: 'Snorlax',
            dexNumber: 143,
            baseHp: 6,
            types: ['Normal'],
            attributes: {
              strength: { base: 3, max: 6 },
              dexterity: { base: 1, max: 3 },
              vitality: { base: 3, max: 6 },
              special: { base: 2, max: 5 },
              insight: { base: 3, max: 6 },
            },
            abilities: ['immunità'],
            movesByRank: {
              starter: [],
              rookie: [],
              standard: [],
              advanced: [],
              expert: [],
              ace: [],
              master: [],
            },
          } as unknown as NonNullable<
            Parameters<typeof resolveCombatHitResolutionState>[0]['payload']['defenderSpecies']
          >,
        },
        now: 1700000033000,
      });
      expect(herbBerryRes.attackerPokemon?.heldItem).toBeUndefined();
      expect(herbBerryRes.attackerPokemon?.tauntedRounds).toBe(0);
      expect(herbBerryRes.defenderPokemon?.heldItem).toBeUndefined();
      expect(herbBerryRes.defenderPokemon?.currentHp).toBeGreaterThan(2);
    });

    it('still honors Master-supplied custom weaknessPolicy items in payload.itemsMap', () => {
      const defender = makeTestPokemon('def-custom', 'Metagross', {
        heldItem: 'custom-wp',
        currentHp: 8,
      });
      const res = resolveCombatHitResolutionState({
        arena: createEmptyArenaState(),
        weather: 'none',
        payload: {
          defenderPokemon: defender,
          damageResult: { consumeDefenderWeaknessPolicy: true },
          itemsMap: {
            'custom-wp': {
              id: 'custom-wp',
              nameIt: 'Polizza Homebrew',
              category: 'held',
              price: 1000,
              effectIt: 'Polizza personalizzata del Master.',
              heldEffect: { weaknessPolicy: true },
            },
          },
        },
        now: 1700000034000,
      });
      expect(res.defenderPokemon?.heldItem).toBeUndefined();
      expect(res.defenderPokemon?.itemConsumedInBattle).toBe(true);
      expect(res.nextArena.defenderModifiers.strength).toBe(1);
      expect(res.nextArena.defenderModifiers.special).toBe(1);
    });
  });

  describe('Baton Pass bounds enforcement', () => {
    it('applyBatonPassPayload and extractBatonPassPayload reject non-finite boosts and clamp stages/channels', () => {
      const outgoing = makeTestPokemon('bp-out', 'Ninjask');
      const incoming = makeTestPokemon('bp-in', 'Scizor');

      const extracted = extractBatonPassPayload(
        outgoing,
        {
          strength: 99,
          dexterity: Infinity,
          special: NaN,
          defense: 2.9,
          spDefense: -3,
        },
        {
          strength: { buff: 12, debuff: 0 },
          accuracy: { buff: Infinity, debuff: 0 },
        },
      );
      expect(extracted.statModifiers).toEqual({ strength: 3, defense: 2 });
      expect(extracted.modifierChannels).toEqual({
        strength: { buff: 3, debuff: 0 },
        defense: { buff: 2, debuff: 0 },
      });

      const applied = applyBatonPassPayload(incoming, {
        statModifiers: {
          strength: 50,
          dexterity: Infinity,
          special: NaN,
          defense: 4.8,
        },
        modifierChannels: {
          accuracy: { buff: 9, debuff: 0 },
          spDefense: { buff: NaN, debuff: 0 },
        },
        summaryNotesIt: ['Boost'],
      });
      expect(applied.nextModifiers).toEqual({
        accuracy: 3,
        strength: 6,
        defense: 4,
      });
      expect(applied.nextModifierChannels).toEqual({
        accuracy: { buff: 3, debuff: 0 },
        strength: { buff: 3, debuff: 0 },
        defense: { buff: 3, debuff: 0 },
      });
    });

    it('applyBatonPassSwitchInArena sanitizes nextMods, nextChannels, and refId maps against non-finite and unbounded payloads', () => {
      const outgoing = makeTestPokemon('bp-out-2', 'Ninjask');
      const incoming = makeTestPokemon('bp-in-2', 'Metagross');
      const arena = {
        ...createEmptyArenaState(),
        battleStatus: 'active' as const,
        attackerId: 'p1:bp-out-2',
        defenderId: 'wild:w1',
        modifiersByRefId: {
          'p1:bp-out-2': { strength: 99 },
          'wild:w1': { defense: -99 },
        },
        modifierChannelsByRefId: {
          'p1:bp-out-2': { strength: { buff: 9, debuff: 0 } },
          'wild:w1': { defense: { buff: 0, debuff: 9 } },
        },
      };

      const res = applyBatonPassSwitchInArena({
        arena,
        side: 'attacker',
        outgoingPokemon: outgoing,
        incomingPokemon: incoming,
        incomingRefId: 'p1:bp-in-2',
        batonPassPayload: {
          statModifiers: {
            strength: 99,
            dexterity: Infinity,
            badStat: 5,
          } as unknown as Record<string, number>,
          modifierChannels: {
            special: { buff: 8, debuff: 0 },
            defense: { buff: NaN, debuff: 0 },
            badStat: { buff: 2, debuff: 0 },
          } as unknown as Record<string, { buff: number; debuff: number }>,
          summaryNotesIt: ['Boost'],
        },
        now: 1700000035000,
      });

      expect(res.nextArena.attackerModifiers).toEqual({
        special: 3,
        strength: 6,
      });
      expect(res.nextArena.attackerModifierChannels).toEqual({
        special: { buff: 3, debuff: 0 },
        strength: { buff: 3, debuff: 0 },
      });
      expect(res.nextArena.modifiersByRefId).toEqual({
        'wild:w1': { defense: -6 },
        'p1:bp-in-2': { special: 3, strength: 6 },
      });
      expect(res.nextArena.modifierChannelsByRefId).toEqual({
        'wild:w1': { defense: { buff: 0, debuff: 3 } },
        'p1:bp-in-2': {
          special: { buff: 3, debuff: 0 },
          strength: { buff: 3, debuff: 0 },
        },
      });
    });
  });

  describe('owner-scoped sync isolation with colliding instanceIds', () => {
    function makeCollidingCombatRoom() {
      const attackerMon = makeTestPokemon('shared-1', 'AliceMon', {
        currentHp: 8,
        flinched: true,
      });
      const attackerBench = makeTestPokemon('shared-2', 'AliceBench', {
        currentHp: 8,
      });
      const victimMon = makeTestPokemon('shared-1', 'BobVictim', {
        currentHp: 10,
      });
      const victimBench = makeTestPokemon('shared-2', 'BobBench', {
        currentHp: 10,
      });
      const wildMon = makeTestPokemon('shared-1', 'WildBoss', {
        currentHp: 12,
        isWild: true,
      });
      const npcMon = makeTestPokemon('shared-2', 'NpcAce', {
        currentHp: 14,
        isWild: true,
      });
      const doc = makeTestRoomDoc();
      doc.players = {
        plr_alice: {
          ...doc.players.plr_alice,
          team: [attackerMon, attackerBench],
        },
        plr_bob: {
          playerId: 'plr_bob',
          trainerName: 'Bob',
          trainerRank: 'starter',
          role: 'player',
          team: [victimMon, victimBench],
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'init-bob',
        },
      };
      doc.wildRoster = [wildMon];
      doc.npcRoster = [
        {
          id: 'npc-1',
          name: 'Rocket',
          title: 'Capo',
          rank: 'starter',
          team: [{ ...wildMon }, npcMon],
        },
      ];
      doc.arena = {
        ...createEmptyArenaState(),
        battleStatus: 'active',
        attackerId: 'plr_alice:shared-1',
        defenderId: 'wild:shared-1',
        battlefield: {
          terrain: 'none',
          attackerHazards: [],
          defenderHazards: [],
          attackerScreens: [],
          defenderScreens: [],
          allySideIds: ['plr_alice:shared-1'],
          foeSideIds: ['wild:shared-1'],
        },
      };
      return {
        doc,
        attackerMon,
        attackerBench,
        victimMon,
        victimBench,
        wildMon,
        npcMon,
      };
    }

    it('isolates colliding instanceIds in applyCombatHitResolutionInRoomDoc', () => {
      const { doc, attackerMon, wildMon } = makeCollidingCombatRoom();
      const res = applyCombatHitResolutionInRoomDoc(doc, {
        attackerPokemon: { ...attackerMon, currentHp: 6 },
        defenderPokemon: { ...wildMon, currentHp: 5 },
      });
      expect(res.firestoreFields['players.plr_bob.team']).toBeUndefined();
      const aliceTeam = res.firestoreFields[
        'players.plr_alice.team'
      ] as typeof doc.players.plr_alice.team;
      expect(aliceTeam[0].currentHp).toBe(6);
      const nextWild = res.firestoreFields.wildRoster as typeof doc.wildRoster;
      expect(nextWild[0].currentHp).toBe(5);
      const nextNpc = res.firestoreFields.npcRoster as NonNullable<
        typeof doc.npcRoster
      >;
      expect(nextNpc[0].team[0].currentHp).toBe(5);
    });

    it('isolates colliding instanceIds in applyCombatantSwitchInRoomDoc', () => {
      const { doc, attackerBench } = makeCollidingCombatRoom();
      const res = applyCombatantSwitchInRoomDoc(doc, {
        side: 'attacker',
        outgoingRefId: 'plr_alice:shared-1',
        nextRefId: 'plr_alice:shared-2',
        updatedIncomingPokemon: { ...attackerBench, currentHp: 7 },
      });
      expect(res.firestoreFields['players.plr_bob.team']).toBeUndefined();
      expect(res.firestoreFields.wildRoster).toBeUndefined();
      expect(res.firestoreFields.npcRoster).toBeUndefined();
      const aliceTeam = res.firestoreFields[
        'players.plr_alice.team'
      ] as typeof doc.players.plr_alice.team;
      expect(aliceTeam[0].flinched).toBe(false);
      expect(aliceTeam[1].currentHp).toBe(7);
    });

    it('isolates colliding instanceIds in deployNpcReplacementInRoomDoc', () => {
      const { doc, npcMon } = makeCollidingCombatRoom();
      const res = deployNpcReplacementInRoomDoc(doc, {
        npcTrainerId: 'npc-1',
        nextPokemonId: 'shared-2',
        slot: 'defender',
        replacedCombatantRefId: 'wild:shared-1',
        updatedNextPokemon: { ...npcMon, currentHp: 11 },
      });
      expect(res.ok).toBe(true);
      if (!res.ok || !res.firestoreFields) return;
      expect(res.firestoreFields['players.plr_alice.team']).toBeUndefined();
      expect(res.firestoreFields['players.plr_bob.team']).toBeUndefined();
      const nextNpc = res.firestoreFields.npcRoster as NonNullable<
        typeof doc.npcRoster
      >;
      expect(nextNpc[0].team[1].currentHp).toBe(11);
    });

    it('isolates colliding instanceIds in applyEndRoundCommitInRoomDoc', () => {
      const { doc, attackerMon } = makeCollidingCombatRoom();
      const res = applyEndRoundCommitInRoomDoc(doc, {
        nextRound: 2,
        updatedPokemons: [{ ...attackerMon, currentHp: 4 }],
      });
      expect(res.firestoreFields['players.plr_bob.team']).toBeUndefined();
      expect(res.firestoreFields.wildRoster).toBeUndefined();
      expect(res.firestoreFields.npcRoster).toBeUndefined();
      const aliceTeam = res.firestoreFields[
        'players.plr_alice.team'
      ] as typeof doc.players.plr_alice.team;
      expect(aliceTeam[0].currentHp).toBe(4);
    });

    it('isolates colliding instanceIds in applyMultiTargetCombatHitInRoomDoc', () => {
      const { doc, attackerMon, wildMon } = makeCollidingCombatRoom();
      const res = applyMultiTargetCombatHitInRoomDoc(doc, {
        attackerRefId: 'plr_alice:shared-1',
        updatedAttacker: { ...attackerMon, currentHp: 7 },
        targetResolutions: [
          {
            targetRefId: 'wild:shared-1',
            damageDealt: 8,
            koTriggered: false,
            updatedPokemon: { ...wildMon, currentHp: 4 },
          },
        ],
        logEntries: [],
      });
      expect(res.firestoreFields['players.plr_bob.team']).toBeUndefined();
      const aliceTeam = res.firestoreFields[
        'players.plr_alice.team'
      ] as typeof doc.players.plr_alice.team;
      expect(aliceTeam[0].currentHp).toBe(7);
      const nextWild = res.firestoreFields.wildRoster as typeof doc.wildRoster;
      expect(nextWild[0].currentHp).toBe(4);
    });

    it('isolates colliding instanceIds in deployMultiKoReplacementsInRoomDoc', () => {
      const { doc, attackerMon, attackerBench } = makeCollidingCombatRoom();
      const res = deployMultiKoReplacementsInRoomDoc(doc, {
        replacements: [
          {
            side: 'ally',
            replacedRefId: 'plr_alice:shared-1',
            replacementRefId: 'plr_alice:shared-2',
            replacementDisplayName: 'AliceBench',
            replacementBaseInitiative: 4,
            replacementOwnerId: 'plr_alice',
            outgoingPokemon: attackerMon,
            updatedReplacementPokemon: { ...attackerBench, currentHp: 6 },
          },
        ],
      });
      expect(res.firestoreFields['players.plr_bob.team']).toBeUndefined();
      expect(res.firestoreFields.wildRoster).toBeUndefined();
      expect(res.firestoreFields.npcRoster).toBeUndefined();
      const aliceTeam = res.firestoreFields[
        'players.plr_alice.team'
      ] as typeof doc.players.plr_alice.team;
      expect(aliceTeam[0].flinched).toBe(false);
      expect(aliceTeam[1].currentHp).toBe(6);
    });
  });
});
