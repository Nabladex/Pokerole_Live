import { describe, expect, it } from 'vitest';
import {
  isImmuneToIndirectDamage,
  isImmuneToPowderMove,
  isImmuneToRecoilDamage,
  normalizeAbilityId,
  resolvePostRollAbilityDamageModifiers,
} from './abilities';
import {
  calculateDamagePool,
  resolveMoveRecoilDamage,
  rollDamage,
} from './combat';
import { resolveTargetSecondaryEffects } from './combatEffects';
import { checkClearAmuletStatDropBlock } from './heldItems';
import { inflictStatus, processEndOfRoundStatuses } from './statuses';
import { applyStatDeltaMapWithAbilitiesResult } from '../services/roomHelpers/combatAbilities';
import type {
  ArenaState,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  TypeChart,
  TypeChartEntry,
} from '../types';

const ALWAYS_HIT_RNG = () => 0.99;

const EMPTY_TYPE_ENTRY: TypeChartEntry = {
  nameIt: 'Normale',
  color: '#a8a878',
  resistances: [],
  weaknesses: [],
  immunities: [],
};

const ALL_TYPES: readonly PokemonType[] = [
  'Normal',
  'Fire',
  'Water',
  'Electric',
  'Grass',
  'Ice',
  'Fight',
  'Poison',
  'Ground',
  'Flying',
  'Psychic',
  'Bug',
  'Rock',
  'Ghost',
  'Dragon',
  'Dark',
  'Steel',
  'Fairy',
];

const NEUTRAL_TYPE_CHART: TypeChart = Object.fromEntries(
  ALL_TYPES.map((t) => [t, { ...EMPTY_TYPE_ENTRY, nameIt: t }]),
) as TypeChart;

function mkSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'test-species',
    dexNumber: 1,
    name: 'TestMon',
    types: ['Normal'],
    baseHp: 4,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 20,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['testadura'],
    descriptionIt: '',
    learnset: [],
    ...overrides,
  };
}

function mkMon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'mon-1',
    speciesId: 'test-species',
    nickname: 'TestMon',
    rank: 'rookie',
    abilityId: 'overgrow',
    nature: 'Docile',
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 3,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: {
      brawl: 2,
      channel: 2,
      clash: 2,
      evasion: 2,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      etiquette: 1,
      intimidate: 1,
      perform: 1,
    },
    knownMoveIds: [],
    currentHp: 10,
    currentWill: 5,
    trainingPoints: 0,
    statuses: [],
    happiness: 2,
    loyalty: 2,
    ...overrides,
  };
}

function mkMove(overrides: Partial<MoveData> = {}): MoveData {
  return {
    id: 'azione',
    name: 'Tackle',
    nameIt: 'Azione',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    damageAttributes: ['strength'],
    target: 'single',
    effectIt: '',
    ...overrides,
  };
}

describe('Combat ability hooks — aliases, Testadura, Bolladacqua, Teravolt & Piroturbina', () => {
  describe('Requirement 1 & 2: Ability aliases and recoil immunity helper', () => {
    it('resolves rock-head -> testadura and water-bubble -> bolladacqua', () => {
      expect(normalizeAbilityId('rock-head')).toBe('testadura');
      expect(normalizeAbilityId('testadura')).toBe('testadura');
      expect(normalizeAbilityId('water-bubble')).toBe('bolladacqua');
      expect(normalizeAbilityId('bolladacqua')).toBe('bolladacqua');
    });

    it('isImmuneToRecoilDamage matches Testadura and Magicscudo while isImmuneToIndirectDamage stays Magicscudo-only', () => {
      const rockHead = mkMon({ abilityId: 'rock-head' });
      const testadura = mkMon({ abilityId: 'testadura' });
      const magicGuard = mkMon({ abilityId: 'magicscudo' });
      const weezing = mkMon({
        instanceId: 'opp-weezing',
        abilityId: 'gas-reagente',
      });

      expect(isImmuneToRecoilDamage(rockHead)).toBe(true);
      expect(isImmuneToRecoilDamage(testadura)).toBe(true);
      expect(isImmuneToRecoilDamage(magicGuard)).toBe(true);

      expect(isImmuneToIndirectDamage(rockHead)).toBe(false);
      expect(isImmuneToIndirectDamage(testadura)).toBe(false);
      expect(isImmuneToIndirectDamage(magicGuard)).toBe(true);

      expect(
        isImmuneToRecoilDamage(testadura, { opponents: [weezing] }),
      ).toBe(false);
      expect(
        isImmuneToRecoilDamage(magicGuard, { opponents: [weezing] }),
      ).toBe(false);
    });
  });

  describe('Requirement 3 & 4: Testadura Contraccolpo & Assorbisfera recoil', () => {
    const recoilMove = mkMove({
      id: 'sdoppiatore',
      nameIt: 'Sdoppiatore',
      type: 'Normal',
      category: 'Physical',
      power: 4,
      effectIt: 'Contraccolpo.',
    });

    const mockDamageResult = {
      rolledSuccesses: 4,
      breakdown: {
        isSupport: false,
        immune: false,
      } as Parameters<typeof resolveMoveRecoilDamage>[0]['damageResult']['breakdown'],
    };

    it('blocks Contraccolpo move recoil for Testadura (IT & EN alias) and logs Testadura', () => {
      const aggron = mkMon({ nickname: 'Aggron', abilityId: 'testadura' });
      const resIt = resolveMoveRecoilDamage({
        move: recoilMove,
        damageResult: mockDamageResult,
        attacker: aggron,
        rng: ALWAYS_HIT_RNG,
      });
      expect(resIt.triggered).toBe(true);
      expect(resIt.recoilDamage).toBe(0);
      expect(resIt.blockedByMagicGuard).toBe(false);
      expect(resIt.blockedByAbilityId).toBe('testadura');
      expect(resIt.notes[0]).toContain('Testadura');

      const marowak = mkMon({ nickname: 'Marowak', abilityId: 'rock-head' });
      const resEn = resolveMoveRecoilDamage({
        move: recoilMove,
        damageResult: mockDamageResult,
        attacker: marowak,
        rng: ALWAYS_HIT_RNG,
      });
      expect(resEn.recoilDamage).toBe(0);
      expect(resEn.blockedByAbilityId).toBe('testadura');
    });

    it('preserves blockedByMagicGuard=true and Magicscudo log for Magic Guard', () => {
      const clefable = mkMon({ nickname: 'Clefable', abilityId: 'magicscudo' });
      const res = resolveMoveRecoilDamage({
        move: recoilMove,
        damageResult: mockDamageResult,
        attacker: clefable,
        rng: ALWAYS_HIT_RNG,
      });
      expect(res.triggered).toBe(true);
      expect(res.recoilDamage).toBe(0);
      expect(res.blockedByMagicGuard).toBe(true);
      expect(res.blockedByAbilityId).toBe('magic-guard');
      expect(res.notes[0]).toContain('Magicscudo');
    });

    it('yields to opposing Gas Reagente and to masterOverride on move recoil', () => {
      const aggron = mkMon({
        instanceId: 'atk-aggron',
        nickname: 'Aggron',
        abilityId: 'testadura',
      });
      const weezing = mkMon({
        instanceId: 'def-weezing',
        nickname: 'Weezing',
        abilityId: 'gas-reagente',
      });

      const suppressedByField = resolveMoveRecoilDamage({
        move: recoilMove,
        damageResult: mockDamageResult,
        attacker: aggron,
        fieldContext: { opponents: [weezing] },
        rng: ALWAYS_HIT_RNG,
      });
      expect(suppressedByField.recoilDamage).toBeGreaterThan(0);
      expect(suppressedByField.blockedByAbilityId).toBeUndefined();

      const suppressedByActive = resolveMoveRecoilDamage({
        move: recoilMove,
        damageResult: mockDamageResult,
        attacker: aggron,
        activePokemon: [aggron, weezing],
        rng: ALWAYS_HIT_RNG,
      });
      expect(suppressedByActive.recoilDamage).toBeGreaterThan(0);

      const overridden = resolveMoveRecoilDamage({
        move: recoilMove,
        damageResult: mockDamageResult,
        attacker: aggron,
        masterOverride: true,
        rng: ALWAYS_HIT_RNG,
      });
      expect(overridden.recoilDamage).toBeGreaterThan(0);
      expect(overridden.blockedByAbilityId).toBeUndefined();
    });

    it('blocks Assorbisfera recoil with Testadura while keeping contact damage from Cartavetro & Bitorzolelmo', () => {
      const sp = mkSpecies({ types: ['Rock'] });
      const defSp = mkSpecies({ types: ['Normal'] });
      const aggron = mkMon({
        instanceId: 'atk-aggron',
        nickname: 'Aggron',
        abilityId: 'testadura',
        heldItem: 'assorbisfera',
      });
      const garchomp = mkMon({
        instanceId: 'def-garchomp',
        nickname: 'Garchomp',
        abilityId: 'cartavetro',
        heldItem: 'bitorzolelmo',
      });
      const contactMove = mkMove({
        id: 'azione',
        nameIt: 'Azione',
        type: 'Normal',
        category: 'Physical',
        power: 3,
        isRanged: false,
      });

      const res = rollDamage(
        {
          attacker: aggron,
          attackerSpecies: sp,
          defender: garchomp,
          defenderSpecies: defSp,
          move: contactMove,
          defenseMode: 'videogame',
        },
        NEUTRAL_TYPE_CHART,
        ALWAYS_HIT_RNG,
      );

      expect(res.lifeOrbRecoilToAttacker).toBeUndefined();
      expect(res.lifeOrbNote).toContain('Testadura');
      expect(res.contactRecoilToAttacker).toBe(2);

      // Suppressed by Gas Reagente -> Assorbisfera recoil applies
      const weezing = mkMon({
        instanceId: 'opp-weezing',
        abilityId: 'gas-reagente',
      });
      const suppressedRes = rollDamage(
        {
          attacker: aggron,
          attackerSpecies: sp,
          defender: weezing,
          defenderSpecies: defSp,
          move: contactMove,
          defenseMode: 'videogame',
          activePokemon: [aggron, weezing],
        },
        NEUTRAL_TYPE_CHART,
        ALWAYS_HIT_RNG,
      );
      expect(suppressedRes.lifeOrbRecoilToAttacker).toBeGreaterThan(0);

      // Master override -> Assorbisfera recoil applies
      const overrideRes = rollDamage(
        {
          attacker: aggron,
          attackerSpecies: sp,
          defender: garchomp,
          defenderSpecies: defSp,
          move: contactMove,
          defenseMode: 'videogame',
          masterOverride: true,
        },
        NEUTRAL_TYPE_CHART,
        ALWAYS_HIT_RNG,
      );
      expect(overrideRes.lifeOrbRecoilToAttacker).toBeGreaterThan(0);
    });
  });

  describe('Requirement 5: Bolladacqua (Corebook v3.0 ITA [p. 557])', () => {
    const waterSp = mkSpecies({ types: ['Water'] });
    const normalSp = mkSpecies({ types: ['Normal'] });
    const waterMove = mkMove({
      id: 'pistolacqua',
      nameIt: 'Pistolacqua',
      type: 'Water',
      category: 'Special',
      power: 2,
      damageAttributes: ['special'],
    });
    const normalMove = mkMove({
      id: 'azione',
      nameIt: 'Azione',
      type: 'Normal',
      category: 'Physical',
      power: 2,
    });

    it('adds +2 Water damage dice to abilityBonus and yields to Gas Reagente', () => {
      const araquanid = mkMon({
        instanceId: 'atk-araquanid',
        abilityId: 'bolladacqua',
      });
      const araquanidEn = mkMon({
        instanceId: 'atk-araquanid-en',
        abilityId: 'water-bubble',
      });
      const target = mkMon({
        instanceId: 'def-target',
        abilityId: 'overgrow',
      });
      const weezing = mkMon({
        instanceId: 'def-weezing',
        abilityId: 'gas-reagente',
      });

      const waterPool = calculateDamagePool(
        {
          attacker: araquanid,
          attackerSpecies: waterSp,
          defender: target,
          defenderSpecies: normalSp,
          move: waterMove,
          defenseMode: 'videogame',
        },
        NEUTRAL_TYPE_CHART,
      );
      expect(waterPool.abilityBonus).toBe(2);

      const waterPoolEn = calculateDamagePool(
        {
          attacker: araquanidEn,
          attackerSpecies: waterSp,
          defender: target,
          defenderSpecies: normalSp,
          move: waterMove,
          defenseMode: 'videogame',
        },
        NEUTRAL_TYPE_CHART,
      );
      expect(waterPoolEn.abilityBonus).toBe(2);

      const nonWaterPool = calculateDamagePool(
        {
          attacker: araquanid,
          attackerSpecies: waterSp,
          defender: target,
          defenderSpecies: normalSp,
          move: normalMove,
          defenseMode: 'videogame',
        },
        NEUTRAL_TYPE_CHART,
      );
      expect(nonWaterPool.abilityBonus).toBe(0);

      const suppressedPool = calculateDamagePool(
        {
          attacker: araquanid,
          attackerSpecies: waterSp,
          defender: weezing,
          defenderSpecies: normalSp,
          move: waterMove,
          defenseMode: 'videogame',
          activePokemon: [araquanid, weezing],
        },
        NEUTRAL_TYPE_CHART,
      );
      expect(suppressedPool.abilityBonus).toBe(0);
    });

    it('reduces Fire final damage by 1 with tag (−1 Bolladacqua) and yields to Gas Reagente, Teravolt, and Piroturbina', () => {
      const defender = mkMon({ abilityId: 'bolladacqua' });
      const attacker = mkMon({ abilityId: 'overgrow' });
      const weezing = mkMon({ abilityId: 'gas-reagente' });

      const fireRes = resolvePostRollAbilityDamageModifiers({
        attacker,
        defender,
        moveCategory: 'Special',
        effectiveMoveType: 'Fire',
      });
      expect(fireRes.delta).toBe(-1);
      expect(fireRes.tags).toContain('(−1 Bolladacqua)');

      const waterRes = resolvePostRollAbilityDamageModifiers({
        attacker,
        defender,
        moveCategory: 'Special',
        effectiveMoveType: 'Water',
      });
      expect(waterRes.delta).toBe(0);

      const gasRes = resolvePostRollAbilityDamageModifiers({
        attacker,
        defender,
        moveCategory: 'Special',
        effectiveMoveType: 'Fire',
        fieldContext: { opponents: [weezing] },
      });
      expect(gasRes.delta).toBe(0);

      const teravoltRes = resolvePostRollAbilityDamageModifiers({
        attacker: mkMon({ abilityId: 'teravolt' }),
        defender,
        moveCategory: 'Special',
        effectiveMoveType: 'Fire',
      });
      expect(teravoltRes.delta).toBe(0);

      const turboblazeRes = resolvePostRollAbilityDamageModifiers({
        attacker: mkMon({ abilityId: 'piroturbina' }),
        defender,
        moveCategory: 'Special',
        effectiveMoveType: 'Fire',
      });
      expect(turboblazeRes.delta).toBe(0);

      // Rompiforma does NOT bypass non-immunity flat damage modifiers
      const moldBreakerRes = resolvePostRollAbilityDamageModifiers({
        attacker: mkMon({ abilityId: 'rompiforma' }),
        defender,
        moveCategory: 'Special',
        effectiveMoveType: 'Fire',
      });
      expect(moldBreakerRes.delta).toBe(-1);
    });

    it('exempts Bolladacqua from Burn 1 and Burn 2 infliction and round ticks, keeps Burn 3, and yields to Gas Reagente & Teravolt/Piroturbina', () => {
      const araquanid = mkMon({
        instanceId: 'def-araquanid',
        abilityId: 'water-bubble',
        currentHp: 10,
      });
      const weezing = mkMon({
        instanceId: 'opp-weezing',
        abilityId: 'gas-reagente',
      });

      const b1 = inflictStatus(araquanid, waterSp, 'burn1');
      expect(b1.applied).toBe(true);
      expect(b1.immediateDamage).toBe(0);

      const b2 = inflictStatus(araquanid, waterSp, 'burn2');
      expect(b2.applied).toBe(true);
      expect(b2.immediateDamage).toBe(0);

      const b3 = inflictStatus(araquanid, waterSp, 'burn3');
      expect(b3.applied).toBe(true);
      expect(b3.immediateDamage).toBe(3);

      // Gas Reagente suppresses Bolladacqua on Burn 1 infliction
      const b1Gas = inflictStatus(araquanid, waterSp, 'burn1', {
        fieldContext: { opponents: [weezing] },
      });
      expect(b1Gas.immediateDamage).toBe(1);

      // Teravolt & Piroturbina bypass Bolladacqua on Burn 2 infliction
      const b2Teravolt = inflictStatus(araquanid, waterSp, 'burn2', {
        attackerAbility: 'teravolt',
      });
      expect(b2Teravolt.immediateDamage).toBe(2);

      const b2Piro = inflictStatus(araquanid, waterSp, 'burn2', {
        attackerAbility: 'piroturbina',
      });
      expect(b2Piro.immediateDamage).toBe(2);

      // End-of-round ticks
      const eorBurn1 = processEndOfRoundStatuses(
        {
          ...araquanid,
          statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
        },
        waterSp,
      );
      expect(eorBurn1.totalDamage).toBe(0);

      const eorBurn2 = processEndOfRoundStatuses(
        {
          ...araquanid,
          statuses: [{ id: 'burn2', roundsElapsed: 0, treatmentSuccesses: 0 }],
        },
        waterSp,
      );
      expect(eorBurn2.totalDamage).toBe(0);

      const eorBurn3 = processEndOfRoundStatuses(
        {
          ...araquanid,
          statuses: [{ id: 'burn3', roundsElapsed: 0, treatmentSuccesses: 0 }],
        },
        waterSp,
      );
      expect(eorBurn3.totalDamage).toBe(3);

      // Gas Reagente suppresses Bolladacqua end-of-round burn exemption
      const eorBurn2Gas = processEndOfRoundStatuses(
        {
          ...araquanid,
          statuses: [{ id: 'burn2', roundsElapsed: 0, treatmentSuccesses: 0 }],
        },
        waterSp,
        'videogame',
        { opposingPokemon: [weezing], activePokemon: [araquanid, weezing] },
      );
      expect(eorBurn2Gas.totalDamage).toBe(2);
    });
  });

  describe('Requirement 6 & 7: Teravolt & Piroturbina bypass Ciondolochiaro and powder immunities', () => {
    it('bypasses Ciondolochiaro in checkClearAmuletStatDropBlock for Teravolt & Piroturbina, not Rompiforma, and yields to Gas Reagente', () => {
      const amuletDefender = mkMon({
        instanceId: 'def-amulet',
        nickname: 'Difensore',
        abilityId: 'overgrow',
        heldItem: 'ciondolochiaro',
      });
      const teravoltAtk = mkMon({
        instanceId: 'atk-teravolt',
        abilityId: 'teravolt',
      });
      const piroturbinaAtk = mkMon({
        instanceId: 'atk-piro',
        abilityId: 'piroturbina',
      });
      const moldBreakerAtk = mkMon({
        instanceId: 'atk-mold',
        abilityId: 'rompiforma',
      });
      const weezing = mkMon({
        instanceId: 'opp-weezing',
        abilityId: 'gas-reagente',
      });

      expect(
        checkClearAmuletStatDropBlock(amuletDefender, {
          attacker: teravoltAtk,
        }).blocked,
      ).toBe(false);
      expect(
        checkClearAmuletStatDropBlock(amuletDefender, {
          attacker: piroturbinaAtk,
        }).blocked,
      ).toBe(false);
      expect(
        checkClearAmuletStatDropBlock(amuletDefender, {
          attacker: moldBreakerAtk,
        }).blocked,
      ).toBe(true);
      expect(
        checkClearAmuletStatDropBlock(amuletDefender, {
          attacker: teravoltAtk,
          fieldContext: { opponents: [weezing] },
        }).blocked,
      ).toBe(true);
      expect(
        checkClearAmuletStatDropBlock(
          { ...amuletDefender, abilityId: 'gas-reagente' },
          { attacker: teravoltAtk },
        ).blocked,
      ).toBe(true);
    });

    it('forwards attacker & fieldContext to Clear Amulet in resolveTargetSecondaryEffects and applyStatDeltaMapWithAbilitiesResult', () => {
      const normalSp = mkSpecies({ types: ['Normal'] });
      const amuletDefender = mkMon({
        instanceId: 'def-amulet',
        nickname: 'Difensore',
        abilityId: 'overgrow',
        heldItem: 'ciondolochiaro',
      });
      const teravoltAtk = mkMon({
        instanceId: 'atk-teravolt',
        nickname: 'Zekrom',
        abilityId: 'teravolt',
      });
      const moldBreakerAtk = mkMon({
        instanceId: 'atk-mold',
        nickname: 'Haxorus',
        abilityId: 'rompiforma',
      });
      const growlMove = mkMove({
        id: 'ruggito',
        nameIt: 'Ruggito',
        category: 'Support',
        power: 0,
        effectIt: 'Riduci la Forza del bersaglio di 1.',
        statChanges: [{ target: 'foe', stat: 'strength', delta: -1 }],
      });

      const postTeravolt = resolveTargetSecondaryEffects({
        move: growlMove,
        attacker: teravoltAtk,
        target: amuletDefender,
        targetSpecies: normalSp,
        attackerModifiers: {},
        targetModifiers: {},
      });
      expect(postTeravolt.targetStatDeltas.strength).toBe(-1);

      const postMold = resolveTargetSecondaryEffects({
        move: growlMove,
        attacker: moldBreakerAtk,
        target: amuletDefender,
        targetSpecies: normalSp,
        attackerModifiers: {},
        targetModifiers: {},
      });
      expect(postMold.targetStatDeltas.strength).toBeUndefined();

      const baseArena: ArenaState = {
        attackerId: teravoltAtk.instanceId,
        defenderId: amuletDefender.instanceId,
        attackerModifiers: {},
        defenderModifiers: {},
        round: 1,
        attackerActionNumber: 1,
        defenderActionNumber: 1,
        combatLog: [],
      };
      const logs: string[] = [];
      const roomRes = applyStatDeltaMapWithAbilitiesResult({
        arena: baseArena,
        targetSide: 'defender',
        targetPokemon: amuletDefender,
        sourcePokemon: teravoltAtk,
        changes: { strength: -1 },
        isSelfInflicted: false,
        logs,
      });
      expect(roomRes.arena.defenderModifiers?.strength).toBe(-1);
    });

    it('bypasses Grass type, active Tera Grass, and Visierantisabbia powder immunity for Teravolt & Piroturbina while keeping Rompiforma blocked', () => {
      const grassSp = mkSpecies({ types: ['Grass'] });
      const normalSp = mkSpecies({ types: ['Normal'] });
      const regularMon = mkMon({ abilityId: 'overgrow' });
      const gogglesMon = mkMon({
        abilityId: 'overgrow',
        heldItem: 'visierantisabbia',
      });
      const legacyGogglesMon = mkMon({
        abilityId: 'overgrow',
        heldItem: 'visierafiltrante',
      });
      const teravoltAtk = mkMon({ abilityId: 'teravolt' });
      const piroturbinaAtk = mkMon({ abilityId: 'piroturbina' });
      const moldBreakerAtk = mkMon({ abilityId: 'rompiforma' });
      const weezing = mkMon({ abilityId: 'gas-reagente' });

      // Grass type
      expect(
        isImmuneToPowderMove(regularMon, grassSp, { attacker: teravoltAtk }),
      ).toBe(false);
      expect(
        isImmuneToPowderMove(regularMon, grassSp, { attacker: piroturbinaAtk }),
      ).toBe(false);
      expect(
        isImmuneToPowderMove(regularMon, grassSp, { attacker: moldBreakerAtk }),
      ).toBe(true);
      expect(
        isImmuneToPowderMove(regularMon, grassSp, {
          attacker: teravoltAtk,
          fieldContext: { opponents: [weezing] },
        }),
      ).toBe(true);

      // Active Tera Grass
      expect(
        isImmuneToPowderMove(regularMon, normalSp, {
          activeTransform: { kind: 'terastallize', teraType: 'Grass' },
          attacker: teravoltAtk,
        }),
      ).toBe(false);
      expect(
        isImmuneToPowderMove(regularMon, normalSp, {
          activeTransform: { kind: 'terastallize', teraType: 'Grass' },
          attacker: piroturbinaAtk,
        }),
      ).toBe(false);
      expect(
        isImmuneToPowderMove(regularMon, normalSp, {
          activeTransform: { kind: 'terastallize', teraType: 'Grass' },
          attacker: moldBreakerAtk,
        }),
      ).toBe(true);

      // Visierantisabbia (canonical & legacy alias)
      expect(
        isImmuneToPowderMove(gogglesMon, normalSp, { attacker: teravoltAtk }),
      ).toBe(false);
      expect(
        isImmuneToPowderMove(legacyGogglesMon, normalSp, {
          attacker: piroturbinaAtk,
        }),
      ).toBe(false);
      expect(
        isImmuneToPowderMove(gogglesMon, normalSp, {
          attacker: moldBreakerAtk,
        }),
      ).toBe(true);
      expect(
        isImmuneToPowderMove(gogglesMon, normalSp, {
          attacker: teravoltAtk,
          fieldContext: { opponents: [weezing] },
        }),
      ).toBe(true);
    });
  });
});
