import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import type { MoveData, PokemonSpecies } from '../../types/data';
import type { PokemonInstance } from '../../types/entities';
import {
  applyMoveHealing,
  applyPainSplitNeutralDamage,
  applyPostMoveHealing,
  applyStatusEffect,
  buildBattleContext,
  resolveEffectiveMoveTypeWithContext,
} from './battleContextHelpers';

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'pikachu',
    nickname: 'Pikachu',
    rank: 'standard',
    abilityId: 'statico',
    nature: 'Audace',
    attributes: {
      strength: 3,
      dexterity: 4,
      vitality: 3,
      special: 4,
      insight: 3,
    },
    socialAttributes: {
      tough: 2,
      cool: 2,
      beauty: 2,
      cute: 2,
      clever: 2,
    },
    skills: {
      brawl: 3,
      channel: 3,
      clash: 2,
      evasion: 3,
      alert: 3,
      nature: 2,
    },
    currentHp: 10,
    currentWill: 4,
    trainingPoints: 0,
    happiness: 3,
    loyalty: 3,
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  };
}

function makeSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'eevee',
    dexNumber: 133,
    name: 'Eevee',
    types: ['Normal'],
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    suggestedRank: 'standard',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 0.5,
    weightKg: 6.5,
    descriptionIt: '',
    abilities: ['adattabilita'],
    learnset: [],
    ...overrides,
  };
}

describe('battleContextHelpers', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    setEnMessagesForTests(enMessages);
    setLanguage('it');
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  describe('buildBattleContext', () => {
    it('normalizes missing terrain and weather to none', () => {
      const ctx = buildBattleContext({});
      expect(ctx.terrain).toBe('none');
      expect(ctx.weather).toBe('none');
    });

    it('falls back to fieldContext.weather when weather is omitted', () => {
      const ctx = buildBattleContext({
        terrain: 'misty',
        fieldContext: { weather: 'sunny' },
      });
      expect(ctx.terrain).toBe('misty');
      expect(ctx.weather).toBe('sunny');
    });
  });

  describe('applyStatusEffect', () => {
    it('blocks status on grounded targets under Campo Nebbioso and honors masterOverride', () => {
      const target = makePokemon({ nickname: 'Eevee', abilityId: 'adattabilita' });
      const species = makeSpecies({ types: ['Normal'] });

      const blocked = applyStatusEffect(
        target,
        species,
        'burn1',
        buildBattleContext({ terrain: 'misty', weather: 'none' }),
      );
      expect(blocked.applied).toBe(false);
      expect(blocked.blockedReason).toMatch(/Campo Nebbioso/i);

      const overridden = applyStatusEffect(
        target,
        species,
        'burn1',
        buildBattleContext({
          terrain: 'misty',
          weather: 'none',
          masterOverride: true,
        }),
      );
      expect(overridden.applied).toBe(true);
      expect(overridden.appliedId).toBe('burn1');
    });

    it('blocks sleep on grounded targets under Campo Elettrico while allowing Flying targets', () => {
      const grounded = makePokemon({ nickname: 'Eevee', abilityId: 'adattabilita' });
      const groundedSpecies = makeSpecies({ types: ['Normal'] });
      const flying = makePokemon({ nickname: 'Pidgey', abilityId: 'sguardofermo' });
      const flyingSpecies = makeSpecies({
        id: 'pidgey',
        name: 'Pidgey',
        types: ['Normal', 'Flying'],
      });

      const blocked = applyStatusEffect(
        grounded,
        groundedSpecies,
        'sleep',
        buildBattleContext({ terrain: 'electric', weather: 'none' }),
      );
      expect(blocked.applied).toBe(false);
      expect(blocked.blockedReason).toMatch(/Campo Elettrico/i);

      const allowed = applyStatusEffect(
        flying,
        flyingSpecies,
        'sleep',
        buildBattleContext({ terrain: 'electric', weather: 'none' }),
      );
      expect(allowed.applied).toBe(true);
      expect(allowed.appliedId).toBe('sleep');
    });

    it('enforces Terastallized type immunities (Corebook v3.0 [p. 624])', () => {
      const target = makePokemon({ nickname: 'Eevee', abilityId: 'adattabilita' });
      const species = makeSpecies({ types: ['Normal'] });

      const teraFire = applyStatusEffect(
        target,
        species,
        'burn1',
        buildBattleContext({
          terrain: 'none',
          weather: 'none',
          activeTransform: {
            kind: 'terastallize',
            teraType: 'Fire',
          },
        }),
      );
      expect(teraFire.applied).toBe(false);
      expect(teraFire.blockedReason).toMatch(/immune/i);
    });

    it('enforces weather ability immunities (Fogliamanto in Sole Cocente) and Rompiforma bypass', () => {
      const leafGuardTarget = makePokemon({
        nickname: 'Leafeon',
        abilityId: 'leaf-guard',
      });
      const grassSpecies = makeSpecies({
        id: 'leafeon',
        name: 'Leafeon',
        types: ['Grass'],
      });

      const blockedInSun = applyStatusEffect(
        leafGuardTarget,
        grassSpecies,
        'paralysis',
        buildBattleContext({ terrain: 'none', weather: 'sunny' }),
      );
      expect(blockedInSun.applied).toBe(false);
      expect(blockedInSun.blockedReason).toBeTruthy();

      const bypassedByTeravolt = applyStatusEffect(
        leafGuardTarget,
        grassSpecies,
        'paralysis',
        buildBattleContext({
          terrain: 'none',
          weather: 'sunny',
          attackerAbility: 'teravolt',
        }),
      );
      expect(bypassedByTeravolt.applied).toBe(true);
      expect(bypassedByTeravolt.appliedId).toBe('paralysis');
    });
  });

  describe('applyMoveHealing & applyPostMoveHealing', () => {
    it('allows Riposo, sunny Sintesi, sunny Mattindoro, and night Lucelunare to heal 5 HP as Cura Completa without hitting the 3 HP cap', () => {
      const wounded = makePokemon({ currentHp: 2, battleHpHealedThisRound: 0 });
      const maxHp = 10;

      const riposo = applyMoveHealing({
        pokemon: wounded,
        maxHp,
        move: { id: 'riposo', name: 'Rest', nameIt: 'Riposo', healHp: 5 },
        context: buildBattleContext({ weather: 'none', terrain: 'none' }),
      });
      expect(riposo.appliedHealHp).toBe(5);
      expect(riposo.wasCapped).toBe(false);
      expect(riposo.updatedPokemon.currentHp).toBe(7);

      const sintesiSun = applyMoveHealing({
        pokemon: wounded,
        maxHp,
        move: { id: 'sintesi', name: 'Synthesis', nameIt: 'Sintesi', healHp: 3 },
        context: buildBattleContext({ weather: 'sunny', terrain: 'none' }),
      });
      expect(sintesiSun.appliedHealHp).toBe(5);
      expect(sintesiSun.wasCapped).toBe(false);

      const mattindoroSun = applyMoveHealing({
        pokemon: wounded,
        maxHp,
        move: { id: 'mattindoro', name: 'Morning Sun', nameIt: 'Mattindoro', healHp: 3 },
        context: buildBattleContext({ weather: 'sunny', terrain: 'none' }),
      });
      expect(mattindoroSun.appliedHealHp).toBe(5);
      expect(mattindoroSun.wasCapped).toBe(false);

      const lucelunareNight = applyMoveHealing({
        pokemon: wounded,
        maxHp,
        move: { id: 'lucelunare', name: 'Moonlight', nameIt: 'Lucelunare' },
        context: buildBattleContext({
          weather: 'none',
          terrain: 'none',
          timeOfDay: 'night',
        }),
      });
      expect(lucelunareNight.appliedHealHp).toBe(5);
      expect(lucelunareNight.wasCapped).toBe(false);
    });

    it('reduces Mattindoro and Lucelunare to 1 HP in harsh weather even at night', () => {
      const wounded = makePokemon({ currentHp: 2 });
      const maxHp = 10;

      const mattindoroSand = applyMoveHealing({
        pokemon: wounded,
        maxHp,
        move: { id: 'mattindoro', name: 'Morning Sun', nameIt: 'Mattindoro', healHp: 3 },
        context: buildBattleContext({ weather: 'sandstorm', terrain: 'none' }),
      });
      expect(mattindoroSand.appliedHealHp).toBe(1);

      const lucelunareRainNight = applyMoveHealing({
        pokemon: wounded,
        maxHp,
        move: { id: 'lucelunare', name: 'Moonlight', nameIt: 'Lucelunare' },
        context: buildBattleContext({
          weather: 'rain',
          terrain: 'none',
          timeOfDay: 'night',
        }),
      });
      expect(lucelunareRainNight.appliedHealHp).toBe(1);
    });

    it('enforces 3 HP/Round cap on post-move heals with soft warning and honors masterOverride', () => {
      const attacker = makePokemon({
        currentHp: 3,
        battleHpHealedThisRound: 2,
      });

      const capped = applyPostMoveHealing({
        pokemon: attacker,
        maxHp: 10,
        requestedHealHp: 3,
        context: buildBattleContext({ weather: 'none', terrain: 'none' }),
        sourceLabelIt: 'Malcomune',
      });
      expect(capped.appliedHealHp).toBe(1);
      expect(capped.wasCapped).toBe(true);
      expect(capped.updatedPokemon.currentHp).toBe(4);
      expect(capped.updatedPokemon.battleHpHealedThisRound).toBe(3);
      expect(capped.softWarningIt).toMatch(/Limite cura in lotta/i);

      const overridden = applyPostMoveHealing({
        pokemon: attacker,
        maxHp: 10,
        requestedHealHp: 3,
        context: buildBattleContext({
          weather: 'none',
          terrain: 'none',
          masterOverride: true,
        }),
        sourceLabelIt: 'Malcomune',
      });
      expect(overridden.appliedHealHp).toBe(3);
      expect(overridden.wasCapped).toBe(false);
      expect(overridden.updatedPokemon.currentHp).toBe(6);
      expect(overridden.softWarningIt).toMatch(/Override Master/i);
    });

    it('localizes default move and post-move heal source labels in IT and EN', () => {
      const wounded = makePokemon({ currentHp: 2, battleHpHealedThisRound: 0 });
      const synthesisMove = {
        id: 'sintesi',
        name: 'Synthesis',
        nameIt: 'Sintesi',
        healHp: 3,
      };

      const healIt = applyMoveHealing({
        pokemon: wounded,
        maxHp: 10,
        move: synthesisMove,
        context: buildBattleContext({ weather: 'none', terrain: 'none' }),
        lang: 'it',
      });
      const healEn = applyMoveHealing({
        pokemon: wounded,
        maxHp: 10,
        move: synthesisMove,
        context: buildBattleContext({ weather: 'none', terrain: 'none' }),
        lang: 'en',
      });
      expect(healIt.noteIt).toContain('Sintesi');
      expect(healEn.noteIt).toContain('Synthesis');
      expect(healEn.noteIt).not.toContain('Sintesi');

      const postIt = applyPostMoveHealing({
        pokemon: wounded,
        maxHp: 10,
        requestedHealHp: 2,
        context: buildBattleContext({ weather: 'none', terrain: 'none' }),
        lang: 'it',
      });
      const postEn = applyPostMoveHealing({
        pokemon: wounded,
        maxHp: 10,
        requestedHealHp: 2,
        context: buildBattleContext({ weather: 'none', terrain: 'none' }),
        lang: 'en',
      });
      expect(postIt.noteIt).toContain('Assorbimento / Conchinella');
      expect(postEn.noteIt).toContain('Drain / Shell Bell');
      expect(postEn.noteIt).not.toContain('Assorbimento');
    });
  });

  describe('applyPainSplitNeutralDamage', () => {
    it('deals neutral damage and clamps defender HP to at least 1 HP', () => {
      const healthy = makePokemon({ nickname: 'Snorlax', currentHp: 8 });
      const res1 = applyPainSplitNeutralDamage(healthy, 3);
      expect(res1.appliedDamage).toBe(3);
      expect(res1.updatedDefender.currentHp).toBe(5);
      expect(res1.noteIt).toBe(
        'Malcomune: Snorlax subisce 3 danni neutrali (5 PS rimasti)',
      );

      const lowHp = makePokemon({ nickname: 'Snorlax', currentHp: 2 });
      const res2 = applyPainSplitNeutralDamage(lowHp, 3);
      expect(res2.appliedDamage).toBe(1);
      expect(res2.updatedDefender.currentHp).toBe(1);
      expect(res2.noteIt).toBe(
        'Malcomune: Snorlax subisce 1 danno neutrale (1 PS rimasti)',
      );

      const atOneHp = makePokemon({ nickname: 'Snorlax', currentHp: 1 });
      const res3 = applyPainSplitNeutralDamage(atOneHp, 3);
      expect(res3.appliedDamage).toBe(0);
      expect(res3.updatedDefender).toBe(atOneHp);
    });

    it('localizes Pain Split neutral damage notes in English via active or explicit language', () => {
      const healthy = makePokemon({ nickname: 'Snorlax', currentHp: 8 });
      const lowHp = makePokemon({ nickname: 'Snorlax', currentHp: 2 });

      const explicitPlural = applyPainSplitNeutralDamage(healthy, 3, 'en');
      expect(explicitPlural.noteIt).toBe(
        'Pain Split: Snorlax takes 3 neutral damage (5 HP left)',
      );

      setLanguage('en');
      const ambientSingular = applyPainSplitNeutralDamage(lowHp, 3);
      expect(ambientSingular.noteIt).toBe(
        'Pain Split: Snorlax takes 1 neutral damage (1 HP left)',
      );
    });
  });

  describe('resolveEffectiveMoveTypeWithContext', () => {
    it('resolves Campopulsar type across all terrains', () => {
      const campopulsar: Pick<MoveData, 'id' | 'type'> = {
        id: 'campopulsar',
        type: 'Normal',
      };
      expect(
        resolveEffectiveMoveTypeWithContext(
          campopulsar,
          buildBattleContext({ weather: 'none', terrain: 'electric' }),
        ),
      ).toBe('Electric');
      expect(
        resolveEffectiveMoveTypeWithContext(
          campopulsar,
          buildBattleContext({ weather: 'none', terrain: 'grassy' }),
        ),
      ).toBe('Grass');
      expect(
        resolveEffectiveMoveTypeWithContext(
          campopulsar,
          buildBattleContext({ weather: 'none', terrain: 'psychic' }),
        ),
      ).toBe('Psychic');
      expect(
        resolveEffectiveMoveTypeWithContext(
          campopulsar,
          buildBattleContext({ weather: 'none', terrain: 'misty' }),
        ),
      ).toBe('Fairy');
      expect(
        resolveEffectiveMoveTypeWithContext(
          campopulsar,
          buildBattleContext({ weather: 'none', terrain: 'none' }),
        ),
      ).toBe('Normal');
    });
  });
});
