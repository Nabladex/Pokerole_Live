import { describe, expect, it } from 'vitest';
import type { PendingEntryAbilityPrompt } from '../../types';
import { makeTestPokemon, makeTestRoomDoc } from '../firestoreTestHarness';
import {
  applyEntryAbilityPromptInRoomDoc,
  applyStatDeltaMapWithAbilities,
  clearNegativeModifiers,
  cloneModifierChannels,
  dismissEntryAbilityPromptInList,
  ensureBattlefield,
} from './combatAbilities';
import { createEmptyArenaState } from './normalize';

describe('roomHelpers/combatAbilities', () => {
  describe('dismissEntryAbilityPromptInList', () => {
    it('removes only the prompt matching promptId and handles undefined queues', () => {
      const prompts: PendingEntryAbilityPrompt[] = [
        {
          id: 'ea-1',
          combatantRefId: 'p1:pkmn-1',
          pokemonId: 'pkmn-1',
          pokemonName: 'Arcanine',
          side: 'attacker',
          abilityId: 'intimidate',
          abilityNameIt: 'Prepotenza',
          effectKind: 'intimidate',
          summaryIt: 'Riduce Forza avversaria',
        },
        {
          id: 'ea-2',
          combatantRefId: 'wild:w-1',
          pokemonId: 'w-1',
          pokemonName: 'Pelipper',
          side: 'defender',
          abilityId: 'drizzle',
          abilityNameIt: 'Piovischio',
          effectKind: 'weather',
          summaryIt: 'Attiva Pioggia',
          weather: 'rain',
        },
      ];

      const remaining = dismissEntryAbilityPromptInList(prompts, 'ea-1');
      expect(remaining).toHaveLength(1);
      expect(remaining[0].id).toBe('ea-2');
      expect(dismissEntryAbilityPromptInList(undefined, 'ea-1')).toEqual([]);
    });
  });

  describe('cloneModifierChannels', () => {
    it('deep-clones non-zero channels and drops zeroed channels', () => {
      const source = {
        strength: { buff: 2, debuff: -1 },
        dexterity: { buff: 0, debuff: 0 },
        defense: { buff: 0, debuff: -2 },
      };
      const cloned = cloneModifierChannels(source);
      expect(cloned).toEqual({
        strength: { buff: 2, debuff: -1 },
        defense: { buff: 0, debuff: -2 },
      });
      cloned.strength!.buff = 5;
      expect(source.strength.buff).toBe(2);
      expect(cloneModifierChannels(undefined)).toEqual({});
    });
  });

  describe('ensureBattlefield', () => {
    it('provides defaults when battlefield is undefined and preserves provided fields', () => {
      expect(ensureBattlefield(undefined)).toEqual({
        terrain: 'none',
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
      });
      const existing = ensureBattlefield({
        terrain: 'electric',
        attackerHazards: ['stealth-rock'],
        defenderHazards: [],
        attackerScreens: ['reflect'],
        defenderScreens: [],
      });
      expect(existing.terrain).toBe('electric');
      expect(existing.attackerHazards).toEqual(['stealth-rock']);
      expect(existing.attackerScreens).toEqual(['reflect']);
    });
  });

  describe('clearNegativeModifiers', () => {
    it('clears debuff channels while keeping positive buffs intact', () => {
      const arena = {
        ...createEmptyArenaState(),
        attackerModifiers: { strength: 1, defense: -2, dexterity: -1 },
        attackerModifierChannels: {
          strength: { buff: 2, debuff: -1 },
          defense: { buff: 0, debuff: -2 },
        },
      };

      const unchanged = clearNegativeModifiers(arena, 'attacker', []);
      expect(unchanged).toBe(arena);

      const cleared = clearNegativeModifiers(arena, 'attacker', [
        'strength',
        'defense',
        'dexterity',
      ]);
      expect(cleared.attackerModifiers.strength).toBe(2);
      expect(cleared.attackerModifiers.defense).toBe(0);
      expect(cleared.attackerModifiers.dexterity).toBe(0);
      expect(cleared.attackerModifierChannels?.strength).toEqual({ buff: 2, debuff: 0 });
      expect(cleared.attackerModifierChannels?.defense).toEqual({ buff: 0, debuff: 0 });
    });
  });

  describe('applyStatDeltaMapWithAbilities', () => {
    it('applies stat changes without targetPokemon and respects Baton Pass boost lock with/without Master override', () => {
      const arena = createEmptyArenaState();
      const logs: string[] = [];

      const direct = applyStatDeltaMapWithAbilities({
        arena,
        targetSide: 'attacker',
        changes: { strength: 2, dexterity: 0 },
        isSelfInflicted: true,
        logs,
      });
      expect(direct.attackerModifiers.strength).toBe(2);

      const lockedPkmn = makeTestPokemon('p-lock', 'Eevee', {
        batonPassBoostLockRecipientId: 'p-prev',
      });
      const lockLogs: string[] = [];
      const blocked = applyStatDeltaMapWithAbilities({
        arena: createEmptyArenaState(),
        targetSide: 'attacker',
        targetPokemon: lockedPkmn,
        changes: { strength: 1 },
        isSelfInflicted: true,
        logs: lockLogs,
      });
      expect(blocked.attackerModifiers.strength ?? 0).toBe(0);
      expect(lockLogs.some((l) => l.includes('Staffetta'))).toBe(true);

      const overrideLogs: string[] = [];
      const overridden = applyStatDeltaMapWithAbilities({
        arena: createEmptyArenaState(),
        targetSide: 'attacker',
        targetPokemon: lockedPkmn,
        changes: { strength: 1 },
        isSelfInflicted: true,
        logs: overrideLogs,
        allowMasterOverride: true,
      });
      expect(overridden.attackerModifiers.strength).toBe(1);
      expect(overrideLogs.some((l) => l.includes('Override Master'))).toBe(true);
    });
  });

  describe('applyEntryAbilityPromptInRoomDoc', () => {
    it('isolates colliding instanceIds across players and wildRoster when resolving Pressure', () => {
      const aliceMon = makeTestPokemon('shared-1', 'AliceLead', {
        abilityId: 'pressure',
        currentWill: 5,
      });
      const bobMon = makeTestPokemon('shared-1', 'BobVictim', {
        currentWill: 5,
      });
      const wildMon = makeTestPokemon('shared-1', 'WildBoss', {
        isWild: true,
        currentWill: 5,
        attributes: {
          strength: 2,
          dexterity: 2,
          vitality: 4,
          special: 2,
          insight: 4,
        },
      });

      const doc = makeTestRoomDoc();
      doc.players = {
        plr_alice: {
          ...doc.players.plr_alice,
          team: [aliceMon],
        },
        plr_bob: {
          playerId: 'plr_bob',
          trainerName: 'Bob',
          trainerRank: 'starter',
          role: 'player',
          team: [bobMon],
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'init-bob',
        },
      };
      doc.wildRoster = [wildMon];
      doc.arena = {
        ...createEmptyArenaState(),
        battleStatus: 'active',
        attackerId: 'plr_alice:shared-1',
        defenderId: 'wild:shared-1',
        pendingEntryAbilities: [
          {
            id: 'ea-pressure-1',
            combatantRefId: 'plr_alice:shared-1',
            targetRefId: 'wild:shared-1',
            pokemonId: 'shared-1',
            pokemonName: 'AliceLead',
            side: 'attacker',
            abilityId: 'pressure',
            abilityNameIt: 'Pressione',
            effectKind: 'pressure',
            summaryIt: 'Riduce Volontà avversaria',
          },
        ],
      };

      const res = applyEntryAbilityPromptInRoomDoc(
        doc,
        'ea-pressure-1',
        undefined,
        1700000040000,
      );

      expect(res.applied).toBe(true);
      expect(res.firestoreFields['players.plr_alice.team']).toBeUndefined();
      expect(res.firestoreFields['players.plr_bob.team']).toBeUndefined();
      const nextWild = res.firestoreFields.wildRoster as typeof doc.wildRoster;
      expect(nextWild[0].currentWill).toBe(2);
    });
  });
});
