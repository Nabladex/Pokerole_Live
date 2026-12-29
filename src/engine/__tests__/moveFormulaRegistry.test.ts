import { describe, expect, it } from 'vitest';
import {
  calculateDamagePool,
  resolveDamageRollWithDice,
  resolvePostMoveEffects,
  resolveReaction,
  rollDamage,
} from '../combat';
import {
  MOVE_FORMULA_REGISTRY,
  applyBatonPassPayload,
  applyTransformToPokemon,
  checkBatonPassSelfBoostLock,
  clearBatonPassBoostLockOnRecipientFaint,
  clearBatonPassBoostLockOnSceneEnd,
  doesMoveBypassCover,
  doesMoveBypassScreens,
  doesMoveBypassShields,
  doesMoveBypassSubstitute,
  extractBatonPassPayload,
  getEffectiveMoveType,
  resolveDynamicMoveBonus,
  resolveSpecialDamageFormula,
  resolveSpecialPostMoveEffects,
} from '../moveFormulas';
import type {
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';

const TYPE_CHART: TypeChart = {
  Normal: { nameIt: 'Normale', color: '#A8A77A', weaknesses: ['Fight'], resistances: [], immunities: ['Ghost'] },
  Bug: { nameIt: 'Coleottero', color: '#A6B91A', weaknesses: ['Fire', 'Flying', 'Rock'], resistances: ['Fight', 'Grass', 'Ground'], immunities: [] },
  Dark: { nameIt: 'Buio', color: '#705746', weaknesses: ['Fight', 'Bug', 'Fairy'], resistances: ['Ghost', 'Dark'], immunities: ['Psychic'] },
  Dragon: { nameIt: 'Drago', color: '#6F35FC', weaknesses: ['Ice', 'Dragon', 'Fairy'], resistances: ['Fire', 'Water', 'Electric', 'Grass'], immunities: [] },
  Electric: { nameIt: 'Elettro', color: '#F7D02C', weaknesses: ['Ground'], resistances: ['Electric', 'Flying', 'Steel'], immunities: [] },
  Fairy: { nameIt: 'Folletto', color: '#D685AD', weaknesses: ['Poison', 'Steel'], resistances: ['Fight', 'Bug', 'Dark'], immunities: ['Dragon'] },
  Fight: { nameIt: 'Lotta', color: '#C22E28', weaknesses: ['Flying', 'Psychic', 'Fairy'], resistances: ['Bug', 'Rock', 'Dark'], immunities: [] },
  Fire: { nameIt: 'Fuoco', color: '#EE8130', weaknesses: ['Water', 'Ground', 'Rock'], resistances: ['Fire', 'Grass', 'Ice', 'Bug', 'Steel', 'Fairy'], immunities: [] },
  Flying: { nameIt: 'Volante', color: '#A98FF3', weaknesses: ['Electric', 'Ice', 'Rock'], resistances: ['Fight', 'Bug', 'Grass'], immunities: ['Ground'] },
  Ghost: { nameIt: 'Spettro', color: '#735797', weaknesses: ['Ghost', 'Dark'], resistances: ['Poison', 'Bug'], immunities: ['Normal', 'Fight'] },
  Grass: { nameIt: 'Erba', color: '#7AC74C', weaknesses: ['Fire', 'Ice', 'Poison', 'Flying', 'Bug'], resistances: ['Water', 'Electric', 'Grass', 'Ground'], immunities: [] },
  Ground: { nameIt: 'Terra', color: '#E2BF65', weaknesses: ['Water', 'Grass', 'Ice'], resistances: ['Poison', 'Rock'], immunities: ['Electric'] },
  Ice: { nameIt: 'Ghiaccio', color: '#96D9D6', weaknesses: ['Fire', 'Fight', 'Rock', 'Steel'], resistances: ['Ice'], immunities: [] },
  Poison: { nameIt: 'Veleno', color: '#A33EA1', weaknesses: ['Ground', 'Psychic'], resistances: ['Fight', 'Poison', 'Bug', 'Grass', 'Fairy'], immunities: [] },
  Psychic: { nameIt: 'Psico', color: '#F95587', weaknesses: ['Bug', 'Ghost', 'Dark'], resistances: ['Fight', 'Psychic'], immunities: [] },
  Rock: { nameIt: 'Roccia', color: '#B6A136', weaknesses: ['Water', 'Grass', 'Fight', 'Ground', 'Steel'], resistances: ['Normal', 'Fire', 'Poison', 'Flying'], immunities: [] },
  Steel: { nameIt: 'Acciaio', color: '#B7B7CE', weaknesses: ['Fire', 'Fight', 'Ground'], resistances: ['Normal', 'Grass', 'Ice', 'Flying', 'Psychic', 'Bug', 'Rock', 'Dragon', 'Steel', 'Fairy'], immunities: ['Poison'] },
  Water: { nameIt: 'Acqua', color: '#6390F0', weaknesses: ['Electric', 'Grass'], resistances: ['Fire', 'Water', 'Ice', 'Steel'], immunities: [] },
};

function mkSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'test-species',
    dexNumber: 1,
    name: 'Testmon',
    types: ['Normal'],
    baseHp: 5,
    suggestedRank: 'starter',
    evolutiveStage: 'Final',
    evolutionInfoIt: '',
    heightM: 1.0,
    weightKg: 30,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: [],
    descriptionIt: '',
    learnset: [],
    ...overrides,
  };
}

function mkPokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'mon-1',
    speciesId: 'test-species',
    nickname: 'Testmon',
    rank: 'starter',
    abilityId: '',
    nature: 'Audace',
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 3,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: { brawl: 2, channel: 2 },
    currentHp: 8,
    currentWill: 6,
    trainingPoints: 0,
    happiness: 3,
    loyalty: 3,
    knownMoveIds: [],
    statuses: [],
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
    accuracyAttributes: ['strength'],
    accuracySkills: ['brawl'],
    damageAttributes: ['strength'],
    target: 'single',
    effectIt: '',
    ...overrides,
  };
}

describe('combat.ts fixes — Schiacciacorpo, Psyshock family, and Transformed maxHp Pain Penalty', () => {
  it('Schiacciacorpo selects Vitalità from move.damageAttributes even when Forza is higher or lower', () => {
    const bodyPress = mkMove({
      id: 'schiacciacorpo',
      nameIt: 'Schiacciacorpo',
      type: 'Fight',
      category: 'Physical',
      power: 3,
      damageAttributes: ['vitality'],
    });
    const steelSpecies = mkSpecies({ id: 'aggron', types: ['Steel'] });
    const defenderSpecies = mkSpecies({ id: 'normal-def', types: ['Normal'] });

    // Case 1: Vitality (5) > Strength (2)
    const highVit = mkPokemon({
      instanceId: 'atk-1',
      attributes: { strength: 2, dexterity: 2, vitality: 5, special: 1, insight: 2 },
    });
    const def = mkPokemon({
      instanceId: 'def-1',
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
    });
    const res1 = calculateDamagePool(
      {
        attacker: highVit,
        attackerSpecies: steelSpecies,
        defender: def,
        defenderSpecies,
        move: bodyPress,
        defenseMode: 'videogame',
      },
      TYPE_CHART,
    );
    expect(res1.attackStatLabel).toBe('Vitalità');
    expect(res1.attackStatValue).toBe(5);
    // 5 Vitalità + 3 Power - 2 Difesa = 6
    expect(res1.finalDicePool).toBe(6);

    // Case 2: Strength (5) > Vitality (2) — must still use Vitalità because damageAttributes is ['vitality'] only
    const highStr = mkPokemon({
      instanceId: 'atk-2',
      attributes: { strength: 5, dexterity: 2, vitality: 2, special: 1, insight: 2 },
    });
    const res2 = calculateDamagePool(
      {
        attacker: highStr,
        attackerSpecies: steelSpecies,
        defender: def,
        defenderSpecies,
        move: bodyPress,
        defenseMode: 'videogame',
      },
      TYPE_CHART,
    );
    expect(res2.attackStatLabel).toBe('Vitalità');
    expect(res2.attackStatValue).toBe(2);
    // 2 Vitalità + 3 Power - 2 Difesa = 3
    expect(res2.finalDicePool).toBe(3);
  });

  it('Psicoshock, Psicobotta, and Spadamistica subtract Physical Difesa instead of Dif. Sp.', () => {
    const attackerSpecies = mkSpecies({ id: 'alakazam', types: ['Psychic'] });
    const blisseySpecies = mkSpecies({ id: 'blissey', types: ['Normal'] });
    const attacker = mkPokemon({
      instanceId: 'atk',
      attributes: { strength: 1, dexterity: 3, vitality: 2, special: 5, insight: 3 },
    });
    const defender = mkPokemon({
      instanceId: 'def',
      attributes: { strength: 1, dexterity: 2, vitality: 1, special: 3, insight: 5 },
    });

    for (const [id, nameIt, type, power] of [
      ['psicoshock', 'Psicoshock', 'Psychic', 3],
      ['psicobotta', 'Psicobotta', 'Psychic', 4],
      ['spadamistica', 'Spadamistica', 'Fight', 3],
    ] as const) {
      const move = mkMove({
        id,
        nameIt,
        type,
        category: 'Special',
        power,
        damageAttributes: undefined,
      });
      const res = calculateDamagePool(
        {
          attacker,
          attackerSpecies,
          defender,
          defenderSpecies: blisseySpecies,
          move,
          defenseMode: 'videogame',
        },
        TYPE_CHART,
      );
      expect(res.targetDefenseLabel).toBe('Difesa');
      expect(res.targetDefenseValue).toBe(1); // vitality = 1, NOT insight = 5
      expect(res.attackStatLabel).toBe('Speciale');
      expect(res.attackStatValue).toBe(5);
    }

    // Also verifies Snow +1 Def applies to Ice defender, while Sandstorm +1 Sp.Def does NOT apply to Rock defender
    const iceSpecies = mkSpecies({ id: 'glaceon', types: ['Ice'] });
    const rockSpecies = mkSpecies({ id: 'golem', types: ['Rock'] });
    const psyshock = mkMove({
      id: 'psicoshock',
      nameIt: 'Psicoshock',
      type: 'Psychic',
      category: 'Special',
      power: 3,
      damageAttributes: undefined,
    });
    const snowRes = calculateDamagePool(
      {
        attacker,
        attackerSpecies,
        defender,
        defenderSpecies: iceSpecies,
        move: psyshock,
        defenseMode: 'videogame',
        weather: 'snow',
      },
      TYPE_CHART,
    );
    expect(snowRes.targetDefenseValue).toBe(2); // 1 Def + 1 Snow

    const sandRes = calculateDamagePool(
      {
        attacker,
        attackerSpecies,
        defender,
        defenderSpecies: rockSpecies,
        move: psyshock,
        defenseMode: 'videogame',
        weather: 'sandstorm',
      },
      TYPE_CHART,
    );
    expect(sandRes.targetDefenseValue).toBe(1); // Sandstorm boosts Sp.Def, not Physical Def
  });

  it('Transformed attacker uses attackerDerived.maxHp (original Vitality) for Pain Penalty', () => {
    const dittoSpecies = mkSpecies({ id: 'ditto', name: 'Ditto', baseHp: 4, types: ['Normal'] });
    const snorlaxSpecies = mkSpecies({ id: 'snorlax', name: 'Snorlax', baseHp: 10, types: ['Normal'] });

    // Ditto has baseHp 4 + vitality 2 = maxHp 6. At 4 HP, missing 2 HP (< half of 6) -> pain penalty 0.
    // Snorlax has vitality 6. If calculateDamagePool wrongly summed 4 + 6 = 10, at 4 HP Ditto would look <= half HP (pain penalty 1)!
    const ditto = mkPokemon({
      instanceId: 'ditto-1',
      speciesId: 'ditto',
      nickname: 'Ditto',
      attributes: { strength: 2, dexterity: 2, vitality: 2, special: 2, insight: 2 },
      currentHp: 4,
      knownMoveIds: ['trasformazione'],
    });
    const snorlax = mkPokemon({
      instanceId: 'snorlax-1',
      speciesId: 'snorlax',
      nickname: 'Snorlax',
      attributes: { strength: 5, dexterity: 1, vitality: 6, special: 2, insight: 3 },
      currentHp: 16,
      knownMoveIds: ['azione'],
    });

    const transformed = applyTransformToPokemon({
      actor: ditto,
      target: snorlax,
      targetSpecies: snorlaxSpecies,
      actorSpecies: dittoSpecies,
    });
    expect(transformed.ok).toBe(true);
    expect(transformed.updatedActor.attributes.vitality).toBe(6);

    const breakdown = calculateDamagePool(
      {
        attacker: transformed.updatedActor,
        attackerSpecies: dittoSpecies,
        defender: snorlax,
        defenderSpecies: snorlaxSpecies,
        move: mkMove({ id: 'azione', power: 2 }),
        defenseMode: 'videogame',
      },
      TYPE_CHART,
    );
    // Original maxHp = 4 + 2 = 6; at currentHp = 4 (4/6 > half), Pain Penalty MUST be 0
    expect(breakdown.damagePainPenalty).toBe(0);
  });
});

describe('Counter moves and Slavina/Rivincita attackerId === defender.instanceId validation', () => {
  const foeA = mkPokemon({ instanceId: 'foe-A', nickname: 'Foe A' });
  const foeB = mkPokemon({ instanceId: 'foe-B', nickname: 'Foe B' });

  it('rejects Contrattacco, Specchiovelo, Metalscoppio, and Ritorsione when lastDamageTaken came from a different foe, and honors Master override', () => {
    const cases = [
      { id: 'contrattacco', nameIt: 'Contrattacco', category: 'physical' as const },
      { id: 'specchiovelo', nameIt: 'Specchiovelo', category: 'special' as const },
      { id: 'metalscoppio', nameIt: 'Metalscoppio', category: 'physical' as const },
      { id: 'ritorsione', nameIt: 'Ritorsione', category: 'special' as const },
    ];

    for (const c of cases) {
      const move = mkMove({
        id: c.id,
        nameIt: c.nameIt,
        category: c.category === 'special' ? 'Special' : 'Physical',
        power: 0,
      });
      const user = mkPokemon({
        instanceId: 'user-1',
        lastDamageTakenThisRound: {
          amount: 2,
          category: c.category,
          attackerId: 'foe-A',
          damagePoolRolled: 6,
        },
      });

      // Targeting Foe A (matching attacker) -> succeeds with 6 + 2 = 8 d6
      const ok = resolveSpecialDamageFormula({ move, attacker: user, defender: foeA });
      expect(ok?.kind).toBe('reaction-pool');
      expect(ok?.dicePoolOverride).toBe(8);
      expect(ok?.warningIt).toBeUndefined();

      // Targeting Foe B (mismatched attacker) -> fails with 0 damage & soft warning
      const mismatch = resolveSpecialDamageFormula({ move, attacker: user, defender: foeB });
      expect(mismatch?.kind).toBe('fixed');
      expect(mismatch?.fixedDamage).toBe(0);
      expect(mismatch?.warningIt).toContain('Foe B');

      // Targeting Foe B with masterOverride -> succeeds with 8 d6 & override warning
      const overridden = resolveSpecialDamageFormula({
        move,
        attacker: user,
        defender: foeB,
        masterOverride: true,
      });
      expect(overridden?.kind).toBe('reaction-pool');
      expect(overridden?.dicePoolOverride).toBe(8);
      expect(overridden?.warningIt).toContain('Override Master');
    }
  });

  it('Slavina and Rivincita reject cross-target damage from Foe A when targeting Foe B, and honor Master override', () => {
    const user = mkPokemon({
      instanceId: 'user-1',
      lastDamageTakenThisRound: {
        amount: 2,
        category: 'physical',
        attackerId: 'foe-A',
      },
    });

    for (const [id, nameIt] of [
      ['slavina', 'Slavina'],
      ['rivincita', 'Rivincita'],
    ] as const) {
      const move = mkMove({ id, nameIt });

      const matchRes = resolveDynamicMoveBonus({
        move,
        attacker: user,
        defender: foeA,
        attackerDexterity: 3,
        defenderDexterity: 3,
      });
      expect(matchRes.bonusDice).toBe(2);

      const mismatchRes = resolveDynamicMoveBonus({
        move,
        attacker: user,
        defender: foeB,
        attackerDexterity: 3,
        defenderDexterity: 3,
      });
      expect(mismatchRes.bonusDice).toBe(0);
      expect(mismatchRes.warningIt).toContain('Foe B');

      const overrideRes = resolveDynamicMoveBonus({
        move,
        attacker: user,
        defender: foeB,
        attackerDexterity: 3,
        defenderDexterity: 3,
        masterOverride: true,
      });
      expect(overrideRes.bonusDice).toBe(2);
      expect(overrideRes.warningIt).toContain('Override Master');
    }
  });
});

describe('Declarative MOVE_FORMULA_REGISTRY — Corebook v3.0 special formulas', () => {
  it('registers all expected Corebook v3.0 special-formula move IDs', () => {
    const expectedIds = [
      'psicoshock',
      'psicobotta',
      'spadamistica',
      'eruzione',
      'zampillo',
      'flagello',
      'contropiede',
      'ripicca',
      'ritorsione',
      'campopulsar',
      'schiacciatuffo',
      'acquadisale',
      'svegliopacca',
      'maniereforti',
      'ritorno',
      'frustrazione',
      'malcomune',
      'nemesi',
      'rivincita',
      'garanzia',
      'sfogarabbia',
      'picchia-duro',
      'irregolaser',
    ];
    for (const id of expectedIds) {
      expect(MOVE_FORMULA_REGISTRY[id]).toBeDefined();
    }
  });

  it('HP-scaled moves: Eruzione/Zampillo (-1 per missing HP, max -5) and Flagello/Contropiede (+1 per missing HP, max +5)', () => {
    const def = mkPokemon({ instanceId: 'def-1' });
    const injured3 = mkPokemon({ currentHp: 7 }); // maxHp 10 -> 3 missing
    const injured8 = mkPokemon({ currentHp: 2 }); // maxHp 10 -> 8 missing (capped at 5)

    for (const id of ['eruzione', 'zampillo'] as const) {
      const m = mkMove({ id, nameIt: id, category: 'Special', power: 6 });
      expect(
        resolveDynamicMoveBonus({
          move: m,
          attacker: injured3,
          defender: def,
          attackerMaxHp: 10,
          attackerDexterity: 3,
          defenderDexterity: 3,
        }).bonusDice,
      ).toBe(-3);
      expect(
        resolveDynamicMoveBonus({
          move: m,
          attacker: injured8,
          defender: def,
          attackerMaxHp: 10,
          attackerDexterity: 3,
          defenderDexterity: 3,
        }).bonusDice,
      ).toBe(-5);
    }

    for (const id of ['flagello', 'contropiede'] as const) {
      const m = mkMove({ id, nameIt: id, category: 'Physical', power: 1 });
      expect(
        resolveDynamicMoveBonus({
          move: m,
          attacker: injured3,
          defender: def,
          attackerMaxHp: 10,
          attackerDexterity: 3,
          defenderDexterity: 3,
        }).bonusDice,
      ).toBe(3);
      expect(
        resolveDynamicMoveBonus({
          move: m,
          attacker: injured8,
          defender: def,
          attackerMaxHp: 10,
          attackerDexterity: 3,
          defenderDexterity: 3,
        }).bonusDice,
      ).toBe(5);
    }
  });

  it('Ripicca uses defender Forza/Speciale and attacker STAB', () => {
    const darkAttackerSpecies = mkSpecies({ id: 'umbreon', types: ['Dark'] });
    const defenderSpecies = mkSpecies({ id: 'machamp', types: ['Fight'] });
    const attacker = mkPokemon({
      instanceId: 'atk',
      attributes: { strength: 1, dexterity: 3, vitality: 3, special: 1, insight: 3 },
    });
    const defender = mkPokemon({
      instanceId: 'def',
      attributes: { strength: 5, dexterity: 2, vitality: 2, special: 2, insight: 2 },
    });
    const ripicca = mkMove({
      id: 'ripicca',
      nameIt: 'Ripicca',
      type: 'Dark',
      category: 'Physical',
      power: 3,
      damageAttributes: ['strength', 'special'],
    });

    const res = calculateDamagePool(
      {
        attacker,
        attackerSpecies: darkAttackerSpecies,
        defender,
        defenderSpecies,
        move: ripicca,
        defenseMode: 'videogame',
      },
      TYPE_CHART,
    );
    expect(res.attackStatLabel).toBe('Forza (Avv.)');
    expect(res.attackStatValue).toBe(5);
    expect(res.stab).toBe(1);
    // 5 (defender Str) + 3 (power) + 1 (attacker Dark STAB) - 2 (defender Def) = 7
    expect(res.finalDicePool).toBe(7);
  });

  it('Campopulsar shifts type by active Terrain and adds +2 dynamic bonus dice', () => {
    const move = mkMove({
      id: 'campopulsar',
      nameIt: 'Campopulsar',
      type: 'Normal',
      category: 'Special',
      power: 2,
      damageAttributes: undefined,
    });
    expect(getEffectiveMoveType(move, 'none', 'none')).toBe('Normal');
    expect(getEffectiveMoveType(move, 'none', 'electric')).toBe('Electric');
    expect(getEffectiveMoveType(move, 'none', 'grassy')).toBe('Grass');
    expect(getEffectiveMoveType(move, 'none', 'psychic')).toBe('Psychic');
    expect(getEffectiveMoveType(move, 'none', 'misty')).toBe('Fairy');

    const atk = mkPokemon({ instanceId: 'atk' });
    const def = mkPokemon({ instanceId: 'def' });
    const noTerrain = resolveDynamicMoveBonus({
      move,
      attacker: atk,
      defender: def,
      attackerDexterity: 3,
      defenderDexterity: 3,
      terrain: 'none',
    });
    expect(noTerrain.bonusDice).toBe(0);

    const electricTerrain = resolveDynamicMoveBonus({
      move,
      attacker: atk,
      defender: def,
      attackerDexterity: 3,
      defenderDexterity: 3,
      terrain: 'electric',
    });
    expect(electricTerrain.bonusDice).toBe(2);

    // Full calculateDamagePool with Grassy Terrain vs Water target -> Grass type is Super Effective (+1) + +2 Campopulsar + +1 Grassy Terrain
    const breakdown = calculateDamagePool(
      {
        attacker: atk,
        attackerSpecies: mkSpecies({ types: ['Normal'] }),
        defender: def,
        defenderSpecies: mkSpecies({ types: ['Water'] }),
        move,
        defenseMode: 'videogame',
        terrain: 'grassy',
      },
      TYPE_CHART,
    );
    expect(breakdown.typeEffectiveness.modifier).toBe(1);
    expect(breakdown.dynamicBonusDice).toBe(2);
  });

  it('Schiacciatuffo applies dual-type Fight + Flying effectiveness', () => {
    const move = mkMove({
      id: 'schiacciatuffo',
      nameIt: 'Schiacciatuffo',
      type: 'Fight',
      category: 'Physical',
      power: 3,
    });
    const atk = mkPokemon({ instanceId: 'atk' });
    const def = mkPokemon({ instanceId: 'def' });
    const atkSp = mkSpecies({ types: ['Fight', 'Flying'] });

    // vs Grass: Fight (0) + Flying (+1) = +1
    expect(
      calculateDamagePool(
        { attacker: atk, attackerSpecies: atkSp, defender: def, defenderSpecies: mkSpecies({ types: ['Grass'] }), move, defenseMode: 'videogame' },
        TYPE_CHART,
      ).typeEffectiveness.modifier,
    ).toBe(1);

    // vs Grass/Poison: Fight (-1) + Flying (+1) = 0
    expect(
      calculateDamagePool(
        { attacker: atk, attackerSpecies: atkSp, defender: def, defenderSpecies: mkSpecies({ types: ['Grass', 'Poison'] }), move, defenseMode: 'videogame' },
        TYPE_CHART,
      ).typeEffectiveness.modifier,
    ).toBe(0);

    // vs Grass/Dark: Fight (+1) + Flying (+1) = +2
    expect(
      calculateDamagePool(
        { attacker: atk, attackerSpecies: atkSp, defender: def, defenderSpecies: mkSpecies({ types: ['Grass', 'Dark'] }), move, defenseMode: 'videogame' },
        TYPE_CHART,
      ).typeEffectiveness.modifier,
    ).toBe(2);

    // vs Ghost: Fight immune -> immune
    expect(
      calculateDamagePool(
        { attacker: atk, attackerSpecies: atkSp, defender: def, defenderSpecies: mkSpecies({ types: ['Ghost'] }), move, defenseMode: 'videogame' },
        TYPE_CHART,
      ).immune,
    ).toBe(true);

    // vs Electric/Flying: Fight (-1) + Flying (-1) = -2
    expect(
      calculateDamagePool(
        { attacker: atk, attackerSpecies: atkSp, defender: def, defenderSpecies: mkSpecies({ types: ['Electric', 'Flying'] }), move, defenseMode: 'videogame' },
        TYPE_CHART,
      ).typeEffectiveness.modifier,
    ).toBe(-2);
  });

  it('Acquadisale, Svegliopacca (+ wake-up), Maniereforti (+ cure paralysis), Ritorno, and Frustrazione', () => {
    const atk = mkPokemon({ instanceId: 'atk', happiness: 4 });
    const halfHpDef = mkPokemon({ instanceId: 'def', currentHp: 5 });
    const fullHpDef = mkPokemon({ instanceId: 'def', currentHp: 8 });

    // Acquadisale
    const brine = mkMove({ id: 'acquadisale', nameIt: 'Acquadisale', type: 'Water', category: 'Special', power: 2 });
    expect(
      resolveDynamicMoveBonus({
        move: brine,
        attacker: atk,
        defender: halfHpDef,
        defenderMaxHp: 10,
        attackerDexterity: 3,
        defenderDexterity: 3,
      }).bonusDice,
    ).toBe(3);
    expect(
      resolveDynamicMoveBonus({
        move: brine,
        attacker: atk,
        defender: fullHpDef,
        defenderMaxHp: 10,
        attackerDexterity: 3,
        defenderDexterity: 3,
      }).bonusDice,
    ).toBe(0);

    // Svegliopacca
    const sleepingDef = mkPokemon({
      instanceId: 'def-sleep',
      nickname: 'Snorlax',
      statuses: [{ id: 'sleep', roundsElapsed: 1, treatmentSuccesses: 0 }],
    });
    const wakeUpSlap = mkMove({ id: 'svegliopacca', nameIt: 'Svegliopacca', type: 'Fight', category: 'Physical', power: 2 });
    expect(
      resolveDynamicMoveBonus({
        move: wakeUpSlap,
        attacker: atk,
        defender: sleepingDef,
        attackerDexterity: 3,
        defenderDexterity: 3,
      }).bonusDice,
    ).toBe(2);
    const wakePost = resolvePostMoveEffects({
      move: wakeUpSlap,
      damageDealt: 2,
      attacker: atk,
      defender: sleepingDef,
    });
    expect(wakePost.cureDefenderStatuses).toEqual(['sleep']);

    // Maniereforti
    const paralyzedDef = mkPokemon({
      instanceId: 'def-para',
      nickname: 'Pikachu',
      statuses: [{ id: 'paralysis', roundsElapsed: 1, treatmentSuccesses: 0 }],
    });
    const smellingSalts = mkMove({ id: 'maniereforti', nameIt: 'Maniereforti', type: 'Normal', category: 'Physical', power: 3 });
    expect(
      resolveDynamicMoveBonus({
        move: smellingSalts,
        attacker: atk,
        defender: paralyzedDef,
        attackerDexterity: 3,
        defenderDexterity: 3,
      }).bonusDice,
    ).toBe(2);
    const paraPost = resolvePostMoveEffects({
      move: smellingSalts,
      damageDealt: 2,
      attacker: atk,
      defender: paralyzedDef,
    });
    expect(paraPost.cureDefenderStatuses).toEqual(['paralysis']);

    // Ritorno & Frustrazione (happiness = 4 -> Ritorno +4, Frustrazione +1)
    expect(
      resolveDynamicMoveBonus({
        move: mkMove({ id: 'ritorno', nameIt: 'Ritorno', power: 1 }),
        attacker: atk,
        defender: fullHpDef,
        attackerDexterity: 3,
        defenderDexterity: 3,
      }).bonusDice,
    ).toBe(4);
    expect(
      resolveDynamicMoveBonus({
        move: mkMove({ id: 'frustrazione', nameIt: 'Frustrazione', power: 1 }),
        attacker: atk,
        defender: fullHpDef,
        attackerDexterity: 3,
        defenderDexterity: 3,
      }).bonusDice,
    ).toBe(1);
  });

  it('Malcomune enforces half-HP threshold with Master override, deals up to 3 neutral damage (min 1 HP on target), and heals 1 HP per damage dealt', () => {
    const malcomune = mkMove({
      id: 'malcomune',
      nameIt: 'Malcomune',
      type: 'Normal',
      category: 'Support',
      power: 0,
    });
    const ghostSpecies = mkSpecies({ id: 'gengar', types: ['Ghost'], baseHp: 5 });
    const sp = mkSpecies({ id: 'user', baseHp: 5 });

    // User maxHp = 5 + 3 = 8 (half = 4). At 5 HP -> fails with soft warning
    const healthyUser = mkPokemon({ instanceId: 'u1', nickname: 'Duskull', currentHp: 5 });
    const lowUser = mkPokemon({ instanceId: 'u2', nickname: 'Duskull', currentHp: 4 });
    const healthyTarget = mkPokemon({ instanceId: 't1', nickname: 'Gengar', currentHp: 8 });
    const almostKoTarget = mkPokemon({ instanceId: 't2', nickname: 'Gengar', currentHp: 2 });

    const failCalc = calculateDamagePool(
      {
        attacker: healthyUser,
        attackerSpecies: sp,
        defender: healthyTarget,
        defenderSpecies: ghostSpecies,
        move: malcomune,
        defenseMode: 'videogame',
      },
      TYPE_CHART,
    );
    expect(failCalc.fixedDamage).toBe(0);
    expect(failCalc.healAttackerHp).toBe(0);
    expect(failCalc.warningIt).toContain('Malcomune fallisce');

    // Master override allows above half HP
    const overrideCalc = calculateDamagePool(
      {
        attacker: healthyUser,
        attackerSpecies: sp,
        defender: healthyTarget,
        defenderSpecies: ghostSpecies,
        move: malcomune,
        defenseMode: 'videogame',
        masterOverride: true,
      },
      TYPE_CHART,
    );
    expect(overrideCalc.fixedDamage).toBe(3);
    expect(overrideCalc.healAttackerHp).toBe(3);
    expect(overrideCalc.warningIt).toContain('Override Master');

    // At <= half HP against target with 2 HP -> deals only 1 damage (cannot drop below 1 HP) & heals 1 HP
    const cappedCalc = calculateDamagePool(
      {
        attacker: lowUser,
        attackerSpecies: sp,
        defender: almostKoTarget,
        defenderSpecies: ghostSpecies,
        move: malcomune,
        defenseMode: 'videogame',
      },
      TYPE_CHART,
    );
    expect(cappedCalc.fixedDamage).toBe(1);
    expect(cappedCalc.healAttackerHp).toBe(1);

    // Post-move resolver also exposes neutral damage and heal
    const postRes = resolveSpecialPostMoveEffects({
      move: malcomune,
      attacker: lowUser,
      defender: healthyTarget,
      attackerMaxHp: 8,
    });
    expect(postRes.defenderNeutralDamage).toBe(3);
    expect(postRes.attackerHealHp).toBe(3);
  });

  it('Nemesi, Garanzia, Sfogarabbia, Picchia Duro, and Irregolaser resolve via registry', () => {
    const atk = mkPokemon({ instanceId: 'atk-1', nickname: 'Weavile', loyalty: 4 });
    const def = mkPokemon({
      instanceId: 'def-1',
      nickname: 'Garchomp',
      lastDamageTakenThisRound: { amount: 2, category: 'physical', attackerId: 'atk-1' },
    });
    const defHitByOther = mkPokemon({
      instanceId: 'def-2',
      nickname: 'Garchomp',
      lastDamageTakenThisRound: { amount: 2, category: 'physical', attackerId: 'ally-9' },
    });

    // Nemesi
    const nemesi = mkMove({ id: 'nemesi', nameIt: 'Nemesi', power: 3 });
    expect(
      resolveDynamicMoveBonus({
        move: nemesi,
        attacker: atk,
        defender: def,
        attackerDexterity: 3,
        defenderDexterity: 3,
        allyFaintedRecently: true,
      }).bonusDice,
    ).toBe(4);
    expect(
      resolveDynamicMoveBonus({
        move: nemesi,
        attacker: atk,
        defender: def,
        attackerDexterity: 3,
        defenderDexterity: 3,
        allyFaintedRecently: false,
      }).bonusDice,
    ).toBe(0);

    // Garanzia
    const garanzia = mkMove({ id: 'garanzia', nameIt: 'Garanzia', type: 'Dark', power: 2 });
    expect(
      resolveDynamicMoveBonus({
        move: garanzia,
        attacker: atk,
        defender: def,
        attackerDexterity: 3,
        defenderDexterity: 3,
      }).bonusDice,
    ).toBe(2);
    const garanziaMismatch = resolveDynamicMoveBonus({
      move: garanzia,
      attacker: atk,
      defender: defHitByOther,
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(garanziaMismatch.bonusDice).toBe(0);
    expect(garanziaMismatch.warningIt).toContain('Garanzia');

    // Sfogarabbia
    const sfogarabbia = mkMove({ id: 'sfogarabbia', nameIt: 'Sfogarabbia', type: 'Dark', power: 3 });
    expect(
      resolveDynamicMoveBonus({
        move: sfogarabbia,
        attacker: atk,
        defender: def,
        attackerDexterity: 3,
        defenderDexterity: 3,
        statLoweredThisRound: true,
      }).bonusDice,
    ).toBe(3);

    // Picchia Duro (capped at 3 allies -> +6)
    const picchiaDuro = mkMove({ id: 'picchia-duro', nameIt: 'Picchia Duro', type: 'Dark', power: 2 });
    expect(
      resolveDynamicMoveBonus({
        move: picchiaDuro,
        attacker: atk,
        defender: def,
        attackerDexterity: 3,
        defenderDexterity: 3,
        assistingAlliesCount: 5,
      }).bonusDice,
    ).toBe(6);

    // Irregolaser (1d6 random power via deterministic rng)
    const irregolaser = mkMove({
      id: 'irregolaser',
      nameIt: 'Irregolaser',
      type: 'Dragon',
      category: 'Special',
      power: 0,
      damageAttributes: undefined,
    });
    const roll5 = rollDamage(
      {
        attacker: atk,
        attackerSpecies: mkSpecies({ types: ['Dragon'] }),
        defender: def,
        defenderSpecies: mkSpecies({ types: ['Normal'] }),
        move: irregolaser,
        defenseMode: 'videogame',
      },
      TYPE_CHART,
      () => 0.75, // floor(0.75 * 6) + 1 = 5
    );
    expect(roll5.breakdown.dynamicBonusDice).toBe(5);
    expect(roll5.breakdown.movePower).toBe(5);
  });
});

describe('Staffetta (Baton Pass) self-boost lock lifecycle', () => {
  it('records batonPassBoostLockRecipientId on outgoing user, blocks self-boosts with soft warning, honors Master override, and clears on faint or scene end', () => {
    const outgoing = mkPokemon({ instanceId: 'ninjask-1', nickname: 'Ninjask' });
    const incoming = mkPokemon({ instanceId: 'scizor-1', nickname: 'Scizor' });

    const payload = extractBatonPassPayload(outgoing, { dexterity: 2, strength: 1 });
    expect(payload.outgoingPokemonId).toBe('ninjask-1');

    const applied = applyBatonPassPayload(incoming, payload, outgoing);
    expect(applied.outgoingBoostLockRecipientId).toBe('scizor-1');
    expect(applied.updatedOutgoingPokemon?.batonPassBoostLockRecipientId).toBe('scizor-1');
    expect(applied.nextModifiers).toEqual({ dexterity: 2, strength: 1 });

    const lockedUser = applied.updatedOutgoingPokemon!;

    // Blocked self-boost without override
    const blocked = checkBatonPassSelfBoostLock(lockedUser, {
      isSelfInflicted: true,
      changes: { strength: 2 },
    });
    expect(blocked.locked).toBe(true);
    expect(blocked.blocked).toBe(true);
    expect(blocked.warningIt).toContain('Vincolo Staffetta');

    // Allowed self-debuff and external boost
    expect(
      checkBatonPassSelfBoostLock(lockedUser, {
        isSelfInflicted: true,
        changes: { defense: -1 },
      }).blocked,
    ).toBe(false);
    expect(
      checkBatonPassSelfBoostLock(lockedUser, {
        isSelfInflicted: false,
        changes: { strength: 2 },
      }).blocked,
    ).toBe(false);

    // Master override permits self-boost with warning
    const overridden = checkBatonPassSelfBoostLock(lockedUser, {
      isSelfInflicted: true,
      changes: { strength: 2 },
      masterOverride: true,
    });
    expect(overridden.blocked).toBe(false);
    expect(overridden.overriddenByMaster).toBe(true);
    expect(overridden.warningIt).toContain('Override Master');

    // Post-move integration: Gettaguscio blocks positive self-boosts while keeping debuffs
    const shellSmash = mkMove({ id: 'gettaguscio', nameIt: 'Gettaguscio', category: 'Support', power: 0, target: 'self' });
    const postBlocked = resolvePostMoveEffects({
      move: shellSmash,
      damageDealt: 0,
      attacker: lockedUser,
    });
    expect(postBlocked.attackerStatChanges).toEqual({ defense: -2, spDefense: -2 });
    expect(postBlocked.warningIt).toContain('Vincolo Staffetta');

    const postOverride = resolvePostMoveEffects({
      move: shellSmash,
      damageDealt: 0,
      attacker: lockedUser,
      masterOverride: true,
    });
    expect(postOverride.attackerStatChanges).toEqual({
      strength: 2,
      special: 2,
      dexterity: 2,
      defense: -2,
      spDefense: -2,
    });
    expect(postOverride.warningIt).toContain('Override Master');

    // Clears only when the matching recipient faints (Firestore-safe key deletion)
    const stillLocked = clearBatonPassBoostLockOnRecipientFaint(lockedUser, 'other-ally');
    expect(stillLocked.batonPassBoostLockRecipientId).toBe('scizor-1');

    const unlockedOnFaint = clearBatonPassBoostLockOnRecipientFaint(lockedUser, 'scizor-1');
    expect('batonPassBoostLockRecipientId' in unlockedOnFaint).toBe(false);

    // Clears on scene end (Firestore-safe key deletion)
    const unlockedOnSceneEnd = clearBatonPassBoostLockOnSceneEnd(lockedUser);
    expect('batonPassBoostLockRecipientId' in unlockedOnSceneEnd).toBe(false);
  });
});

describe('Defense-ignoring moves & barrier bypasses (Corebook v3.0 ITA)', () => {
  const highDefSpecies = mkSpecies({
    id: 'steelix',
    name: 'Steelix',
    types: ['Steel'],
    baseHp: 6,
  });
  const normalDefenderSpecies = mkSpecies({
    id: 'snorlax',
    name: 'Snorlax',
    types: ['Normal'],
    baseHp: 8,
  });
  const psychicAttackerSpecies = mkSpecies({
    id: 'hoopa',
    name: 'Hoopa',
    types: ['Psychic'],
    baseHp: 6,
  });

  const DEFENSE_IGNORE_MOVES: MoveData[] = [
    mkMove({ id: 'spadasolenne', nameIt: 'Spadasolenne', type: 'Fight', category: 'Physical', power: 3 }),
    mkMove({ id: 'braccioteso', nameIt: 'Braccioteso', type: 'Dark', category: 'Physical', power: 3 }),
    mkMove({ id: 'insidia', nameIt: 'Insidia', type: 'Normal', category: 'Physical', power: 2 }),
    mkMove({ id: 'forodimensionale', nameIt: 'Forodimensionale', type: 'Psychic', category: 'Special', power: 3 }),
    mkMove({ id: 'oscurotuffo', nameIt: 'Oscurotuffo', type: 'Ghost', category: 'Physical', power: 5 }),
    mkMove({ id: 'azzardo', nameIt: 'Azzardo', type: 'Fight', category: 'Special', power: 4 }),
  ];

  it('registers all 6 defense-ignoring moves with ignoreDefenses: true and omits target defense in calculateDamagePool', () => {
    const attacker = mkPokemon({
      instanceId: 'atk-1',
      attributes: { strength: 4, dexterity: 3, vitality: 3, special: 4, insight: 3 },
      currentHp: 10,
    });
    const defender = mkPokemon({
      instanceId: 'def-1',
      attributes: { strength: 3, dexterity: 2, vitality: 5, special: 3, insight: 5 },
      currentHp: 7,
    });

    for (const move of DEFENSE_IGNORE_MOVES) {
      const defSpecies = move.type === 'Ghost' ? highDefSpecies : normalDefenderSpecies;
      const special = resolveSpecialDamageFormula({
        move,
        attacker,
        defender,
        defenderSpecies: defSpecies,
      });
      expect(special?.ignoreDefenses).toBe(true);

      const breakdown = calculateDamagePool(
        {
          attacker,
          attackerSpecies: psychicAttackerSpecies,
          defender,
          defenderSpecies: defSpecies,
          move,
          defenseMode: 'videogame',
        },
        TYPE_CHART,
      );

      expect(breakdown.targetDefenseLabel).toBe('Ignorata');
      expect(breakdown.targetDefenseValue).toBe(0);

      if (move.id === 'azzardo') {
        expect(special?.dicePoolOverride).toBe(defender.currentHp + 4);
        expect(breakdown.finalDicePool).toBe(11);
      } else {
        const expectedStab = move.type === 'Psychic' ? 1 : 0;
        expect(breakdown.finalDicePool).toBe(4 + move.power + expectedStab);
        expect(breakdown.formulaText).toContain('0 Ignorata');
      }
    }
  });

  it('rejects Clashes against all 6 defense-ignoring moves without masterOverride and allows with masterOverride', () => {
    const attacker = mkPokemon({ instanceId: 'atk-clash', nickname: 'Attacker' });
    const defender = mkPokemon({
      instanceId: 'def-clash',
      nickname: 'Defender',
      attributes: { strength: 4, dexterity: 3, vitality: 3, special: 4, insight: 3 },
      skills: { brawl: 3, clash: 3, channel: 3 },
    });
    const clashMove = mkMove({ id: 'azione', nameIt: 'Azione', category: 'Physical', power: 2 });

    for (const move of DEFENSE_IGNORE_MOVES) {
      const blocked = resolveReaction(
        'clash',
        defender,
        normalDefenderSpecies,
        psychicAttackerSpecies,
        2,
        move,
        'videogame',
        TYPE_CHART,
        { attacker, clashMove },
        () => 0.9,
      );
      expect(blocked.allowed).toBe(false);
      expect(blocked.blockedReason).toContain('ignorano le Difese');

      const overridden = resolveReaction(
        'clash',
        defender,
        normalDefenderSpecies,
        psychicAttackerSpecies,
        2,
        move,
        'videogame',
        TYPE_CHART,
        { attacker, clashMove, masterOverride: true },
        () => 0.9,
      );
      expect(overridden.allowed).toBe(true);
    }
  });

  it('bypasses Cover and Substitute for insidia [p. 510]', () => {
    const insidia = mkMove({ id: 'insidia', nameIt: 'Insidia', type: 'Normal', category: 'Physical', power: 2 });
    const regularMove = mkMove({ id: 'azione', nameIt: 'Azione', type: 'Normal', category: 'Physical', power: 2 });
    const attacker = mkPokemon({ attributes: { strength: 3, dexterity: 3, vitality: 3, special: 3, insight: 3 } });
    const defender = mkPokemon({ attributes: { strength: 3, dexterity: 3, vitality: 4, special: 3, insight: 3 }, substituteHp: 2 });

    expect(doesMoveBypassCover(insidia)).toBe(true);
    expect(doesMoveBypassCover(regularMove)).toBe(false);
    expect(doesMoveBypassSubstitute(insidia, attacker)).toBe(true);
    expect(doesMoveBypassSubstitute(regularMove, attacker)).toBe(false);

    const blockedByFullCover = calculateDamagePool(
      {
        attacker,
        attackerSpecies: normalDefenderSpecies,
        defender,
        defenderSpecies: normalDefenderSpecies,
        move: regularMove,
        defenseMode: 'videogame',
        defenderCover: 'full',
      },
      TYPE_CHART,
    );
    expect(blockedByFullCover.immune).toBe(true);

    const insidiaThroughFullCover = calculateDamagePool(
      {
        attacker,
        attackerSpecies: normalDefenderSpecies,
        defender,
        defenderSpecies: normalDefenderSpecies,
        move: insidia,
        defenseMode: 'videogame',
        defenderCover: 'full',
      },
      TYPE_CHART,
    );
    expect(insidiaThroughFullCover.immune).toBe(false);
    expect(insidiaThroughFullCover.targetDefenseLabel).toBe('Ignorata');
    expect(insidiaThroughFullCover.targetDefenseValue).toBe(0);
    // 3 Forza + 2 Mossa + 1 STAB - 0 Ignorata = 6
    expect(insidiaThroughFullCover.finalDicePool).toBe(6);
  });

  it('bypasses Screens and Shields in resolveDamageRollWithDice for forodimensionale [p. 524] and oscurotuffo [p. 533]', () => {
    const attacker = mkPokemon({ attributes: { strength: 4, dexterity: 3, vitality: 3, special: 4, insight: 3 } });
    const defender = mkPokemon({ attributes: { strength: 3, dexterity: 3, vitality: 4, special: 3, insight: 4 } });
    const foro = mkMove({ id: 'forodimensionale', nameIt: 'Forodimensionale', type: 'Psychic', category: 'Special', power: 3 });
    const oscuro = mkMove({ id: 'oscurotuffo', nameIt: 'Oscurotuffo', type: 'Ghost', category: 'Physical', power: 5 });
    const normalSpecial = mkMove({ id: 'psichico', nameIt: 'Psichico', type: 'Psychic', category: 'Special', power: 3 });

    expect(doesMoveBypassScreens(foro)).toBe(true);
    expect(doesMoveBypassShields(foro)).toBe(true);
    expect(doesMoveBypassScreens(oscuro)).toBe(true);
    expect(doesMoveBypassShields(oscuro)).toBe(true);
    expect(doesMoveBypassScreens(normalSpecial)).toBe(false);
    expect(doesMoveBypassShields(normalSpecial)).toBe(false);

    const fixedDice = { dice: [6, 6, 6, 6, 6], successes: 5, diceCount: 5 };

    // Regular move is reduced by Light Screen (-1) and Shield (-3) => 5 - 1 - 3 = 1
    const regBreakdown = calculateDamagePool(
      {
        attacker,
        attackerSpecies: psychicAttackerSpecies,
        defender,
        defenderSpecies: highDefSpecies,
        move: normalSpecial,
        defenseMode: 'videogame',
        defenderScreens: ['light-screen'],
        shieldReduction: 3,
      },
      TYPE_CHART,
    );
    const regRoll = resolveDamageRollWithDice(
      {
        attacker,
        attackerSpecies: psychicAttackerSpecies,
        defender,
        defenderSpecies: highDefSpecies,
        move: normalSpecial,
        defenseMode: 'videogame',
        defenderScreens: ['light-screen'],
        shieldReduction: 3,
      },
      TYPE_CHART,
      regBreakdown,
      fixedDice,
    );
    // Psychic vs Steel is -1 resistance, -1 Light Screen, -3 Shield => 0
    expect(regRoll.finalDamage).toBe(0);

    // Forodimensionale bypasses Light Screen and Shield (-1 resistance only => 5 - 1 = 4)
    const foroInput = {
      attacker,
      attackerSpecies: psychicAttackerSpecies,
      defender,
      defenderSpecies: highDefSpecies,
      move: foro,
      defenseMode: 'videogame' as const,
      defenderScreens: ['light-screen' as const, 'aurora-veil' as const],
      shieldReduction: 3,
    };
    const foroBreakdown = calculateDamagePool(foroInput, TYPE_CHART);
    const foroRoll = resolveDamageRollWithDice(foroInput, TYPE_CHART, foroBreakdown, fixedDice);
    expect(foroRoll.finalDamage).toBe(4);

    // Oscurotuffo bypasses Reflect/Aurora Veil and Shield (Ghost vs Steel is neutral => 5)
    const oscuroInput = {
      attacker,
      attackerSpecies: psychicAttackerSpecies,
      defender,
      defenderSpecies: highDefSpecies,
      move: oscuro,
      defenseMode: 'videogame' as const,
      defenderScreens: ['reflect' as const, 'aurora-veil' as const],
      shieldReduction: 3,
    };
    const oscuroBreakdown = calculateDamagePool(oscuroInput, TYPE_CHART);
    const oscuroRoll = resolveDamageRollWithDice(oscuroInput, TYPE_CHART, oscuroBreakdown, fixedDice);
    expect(oscuroRoll.finalDamage).toBe(5);
  });

  it('azzardo [p. 497] sets dicePoolOverride = defender HP + 4 and records post-move attacker self-faint', () => {
    const azzardo = mkMove({ id: 'azzardo', nameIt: 'Azzardo', type: 'Fight', category: 'Special', power: 4 });
    const attacker = mkPokemon({ nickname: 'Lucario', currentHp: 9 });
    const defender = mkPokemon({ nickname: 'Snorlax', currentHp: 6 });

    const special = resolveSpecialDamageFormula({ move: azzardo, attacker, defender });
    expect(special?.dicePoolOverride).toBe(10);
    expect(special?.ignoreDefenses).toBe(true);

    const postSpecial = resolveSpecialPostMoveEffects({ move: azzardo, attacker, defender });
    expect(postSpecial.attackerSelfHpCost).toBe(9);
    expect(postSpecial.eventsIt.some((e) => e.includes('sviene'))).toBe(true);

    const postFull = resolvePostMoveEffects({ move: azzardo, damageDealt: 5, attacker, defender });
    expect(postFull.attackerSelfHpCost).toBe(9);
  });
});

describe('15 dynamic damage-dice moves across all 8 Corebook v3.0 ITA categories', () => {
  const baseAttacker = mkPokemon({
    instanceId: 'dyn-atk',
    nickname: 'Eevee',
    attributes: { strength: 3, dexterity: 3, vitality: 3, special: 3, insight: 3 },
    currentHp: 8,
    happiness: 4,
  });
  const baseDefender = mkPokemon({
    instanceId: 'dyn-def',
    nickname: 'Target',
    attributes: { strength: 3, dexterity: 3, vitality: 2, special: 3, insight: 2 },
    currentHp: 8,
    statuses: [],
  });
  const firstStageSpecies = mkSpecies({ id: 'eevee', name: 'Eevee', types: ['Normal'], evolutiveStage: 'First', baseHp: 5 });
  const finalStageSpecies = mkSpecies({ id: 'umbreon', name: 'Umbreon', types: ['Dark'], evolutiveStage: 'Final', baseHp: 6 });
  const waterSpecies = mkSpecies({ id: 'squirtle', name: 'Squirtle', types: ['Water'], evolutiveStage: 'First', baseHp: 4 });
  const fireSpecies = mkSpecies({ id: 'charmander', name: 'Charmander', types: ['Fire'], evolutiveStage: 'First', baseHp: 4 });

  it('Missing HP: pressa-dacciaio [p. 458] removes 1 die per missing attacker HP, capped at -5', () => {
    const move = mkMove({ id: 'pressa-dacciaio', nameIt: "Pressa d'Acciaio", type: 'Steel', category: 'Physical', power: 6 });
    expect(
      resolveDynamicMoveBonus({
        move,
        attacker: mkPokemon({ currentHp: 10 }),
        defender: baseDefender,
        attackerMaxHp: 10,
        attackerDexterity: 3,
        defenderDexterity: 3,
      }).bonusDice,
    ).toBe(0);

    expect(
      resolveDynamicMoveBonus({
        move,
        attacker: mkPokemon({ currentHp: 7 }),
        defender: baseDefender,
        attackerMaxHp: 10,
        attackerDexterity: 3,
        defenderDexterity: 3,
      }).bonusDice,
    ).toBe(-3);

    expect(
      resolveDynamicMoveBonus({
        move,
        attacker: mkPokemon({ currentHp: 1 }),
        defender: baseDefender,
        attackerMaxHp: 10,
        attackerDexterity: 3,
        defenderDexterity: 3,
      }).bonusDice,
    ).toBe(-5);
  });

  it('Happiness: eeveempatto [p. 507] and pikasaetta [p. 478] scale with Happiness up to 5 and soft-fail on Final stage unless masterOverride is true', () => {
    const moves = [
      mkMove({ id: 'eeveempatto', nameIt: 'Eeveempatto', type: 'Normal', category: 'Physical', power: 1 }),
      mkMove({ id: 'pikasaetta', nameIt: 'Pikasaetta', type: 'Electric', category: 'Special', power: 1 }),
    ];

    for (const move of moves) {
      // Pre-evolution: scales up to cap 5
      expect(
        resolveDynamicMoveBonus({
          move,
          attacker: mkPokemon({ happiness: 0 }),
          defender: baseDefender,
          attackerSpecies: firstStageSpecies,
          attackerDexterity: 3,
          defenderDexterity: 3,
        }).bonusDice,
      ).toBe(0);

      expect(
        resolveDynamicMoveBonus({
          move,
          attacker: mkPokemon({ happiness: 3 }),
          defender: baseDefender,
          attackerSpecies: firstStageSpecies,
          attackerDexterity: 3,
          defenderDexterity: 3,
        }).bonusDice,
      ).toBe(3);

      expect(
        resolveDynamicMoveBonus({
          move,
          attacker: mkPokemon({ happiness: 8 }),
          defender: baseDefender,
          attackerSpecies: firstStageSpecies,
          attackerDexterity: 3,
          defenderDexterity: 3,
        }).bonusDice,
      ).toBe(5);

      // Final stage without masterOverride: soft failure warning + 0 damage in calculateDamagePool
      const failedDyn = resolveDynamicMoveBonus({
        move,
        attacker: mkPokemon({ nickname: 'Umbreon', happiness: 5 }),
        defender: baseDefender,
        attackerSpecies: finalStageSpecies,
        attackerDexterity: 3,
        defenderDexterity: 3,
      });
      expect(failedDyn.bonusDice).toBe(0);
      expect(failedDyn.moveFailed).toBe(true);
      expect(failedDyn.warningIt).toContain('Stadio Finale');

      const failedPool = calculateDamagePool(
        {
          attacker: mkPokemon({ nickname: 'Umbreon', happiness: 5 }),
          attackerSpecies: finalStageSpecies,
          defender: baseDefender,
          defenderSpecies: firstStageSpecies,
          move,
          defenseMode: 'videogame',
        },
        TYPE_CHART,
      );
      expect(failedPool.fixedDamage).toBe(0);
      expect(failedPool.finalDicePool).toBe(0);
      expect(failedPool.warningIt).toContain('Stadio Finale');

      // Final stage with masterOverride: succeeds with Happiness bonus + Override Master warning
      const overriddenPool = calculateDamagePool(
        {
          attacker: mkPokemon({ nickname: 'Umbreon', happiness: 5 }),
          attackerSpecies: finalStageSpecies,
          defender: baseDefender,
          defenderSpecies: firstStageSpecies,
          move,
          defenseMode: 'videogame',
          masterOverride: true,
        },
        TYPE_CHART,
      );
      expect(overriddenPool.fixedDamage).toBeUndefined();
      expect(overriddenPool.dynamicBonusDice).toBe(5);
      expect(overriddenPool.warningIt).toContain('Override Master');
    }
  });

  it('Active status: livore [p. 532], mille-fielespine [p. 539], and corteo-spettrale [p. 531] add +2 dice when defender has a permanent status', () => {
    const statusMoves = [
      mkMove({ id: 'livore', nameIt: 'Livore', type: 'Ghost', category: 'Special', power: 3 }),
      mkMove({ id: 'mille-fielespine', nameIt: 'Mille Fielespine', type: 'Poison', category: 'Physical', power: 2 }),
      mkMove({ id: 'corteo-spettrale', nameIt: 'Corteo Spettrale', type: 'Ghost', category: 'Special', power: 2 }),
    ];

    for (const move of statusMoves) {
      expect(
        resolveDynamicMoveBonus({
          move,
          attacker: baseAttacker,
          defender: baseDefender,
          attackerDexterity: 3,
          defenderDexterity: 3,
        }).bonusDice,
      ).toBe(0);

      expect(
        resolveDynamicMoveBonus({
          move,
          attacker: baseAttacker,
          defender: mkPokemon({
            statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }],
          }),
          attackerDexterity: 3,
          defenderDexterity: 3,
        }).bonusDice,
      ).toBe(2);
    }
  });

  it('Terrain: psicolama (+2 Electric), elettroimpennata (+3 Electric), and nebbioscoppio (+4 Misty)', () => {
    const psicolama = mkMove({ id: 'psicolama', nameIt: 'Psicolama', type: 'Psychic', category: 'Physical', power: 3 });
    const elettro = mkMove({ id: 'elettroimpennata', nameIt: 'Elettroimpennata', type: 'Electric', category: 'Special', power: 3 });
    const nebbio = mkMove({ id: 'nebbioscoppio', nameIt: 'Nebbioscoppio', type: 'Fairy', category: 'Special', power: 6 });

    expect(resolveDynamicMoveBonus({ move: psicolama, attacker: baseAttacker, defender: baseDefender, attackerDexterity: 3, defenderDexterity: 3, terrain: 'electric' }).bonusDice).toBe(2);
    expect(resolveDynamicMoveBonus({ move: psicolama, attacker: baseAttacker, defender: baseDefender, attackerDexterity: 3, defenderDexterity: 3, terrain: 'psychic' }).bonusDice).toBe(0);

    expect(resolveDynamicMoveBonus({ move: elettro, attacker: baseAttacker, defender: baseDefender, attackerDexterity: 3, defenderDexterity: 3, terrain: 'electric' }).bonusDice).toBe(3);
    expect(resolveDynamicMoveBonus({ move: elettro, attacker: baseAttacker, defender: baseDefender, attackerDexterity: 3, defenderDexterity: 3, terrain: 'none' }).bonusDice).toBe(0);

    expect(resolveDynamicMoveBonus({ move: nebbio, attacker: baseAttacker, defender: baseDefender, attackerDexterity: 3, defenderDexterity: 3, terrain: 'misty' }).bonusDice).toBe(4);
    expect(resolveDynamicMoveBonus({ move: nebbio, attacker: baseAttacker, defender: baseDefender, attackerDexterity: 3, defenderDexterity: 3, terrain: 'electric' }).bonusDice).toBe(0);
  });

  it('Type weakness: turboschianto [p. 501] and fulmiscatto [p. 477] add +4 dice when target is weak via calculateDamagePool', () => {
    const turbo = mkMove({ id: 'turboschianto', nameIt: 'Turboschianto', type: 'Fight', category: 'Physical', power: 4 });
    const fulmi = mkMove({ id: 'fulmiscatto', nameIt: 'Fulmiscatto', type: 'Electric', category: 'Special', power: 4 });

    // Fight vs Normal (weak) => +4
    const turboWeak = calculateDamagePool(
      { attacker: baseAttacker, attackerSpecies: fireSpecies, defender: baseDefender, defenderSpecies: firstStageSpecies, move: turbo, defenseMode: 'videogame' },
      TYPE_CHART,
    );
    expect(turboWeak.dynamicBonusDice).toBe(4);

    // Fight vs Fire (neutral) => 0
    const turboNeutral = calculateDamagePool(
      { attacker: baseAttacker, attackerSpecies: fireSpecies, defender: baseDefender, defenderSpecies: fireSpecies, move: turbo, defenseMode: 'videogame' },
      TYPE_CHART,
    );
    expect(turboNeutral.dynamicBonusDice).toBeUndefined();

    // Electric vs Water (weak) => +4
    const fulmiWeak = calculateDamagePool(
      { attacker: baseAttacker, attackerSpecies: fireSpecies, defender: baseDefender, defenderSpecies: waterSpecies, move: fulmi, defenseMode: 'videogame' },
      TYPE_CHART,
    );
    expect(fulmiWeak.dynamicBonusDice).toBe(4);

    // Electric vs Fire (neutral) => 0
    const fulmiNeutral = calculateDamagePool(
      { attacker: baseAttacker, attackerSpecies: fireSpecies, defender: baseDefender, defenderSpecies: fireSpecies, move: fulmi, defenseMode: 'videogame' },
      TYPE_CHART,
    );
    expect(fulmiNeutral.dynamicBonusDice).toBeUndefined();
  });

  it('Screen breaking: breccia [p. 497] adds +2 dice when defender has an active Screen and triggers post-move Screen removal', () => {
    const breccia = mkMove({ id: 'breccia', nameIt: 'Breccia', type: 'Fight', category: 'Physical', power: 3 });

    const withScreen = calculateDamagePool(
      {
        attacker: baseAttacker,
        attackerSpecies: fireSpecies,
        defender: baseDefender,
        defenderSpecies: fireSpecies,
        move: breccia,
        defenseMode: 'videogame',
        defenderScreens: ['reflect'],
      },
      TYPE_CHART,
    );
    expect(withScreen.dynamicBonusDice).toBe(2);

    const withoutScreen = calculateDamagePool(
      {
        attacker: baseAttacker,
        attackerSpecies: fireSpecies,
        defender: baseDefender,
        defenderSpecies: fireSpecies,
        move: breccia,
        defenseMode: 'videogame',
        defenderScreens: [],
      },
      TYPE_CHART,
    );
    expect(withoutScreen.dynamicBonusDice).toBeUndefined();

    const post = resolvePostMoveEffects({ move: breccia, damageDealt: 2, attacker: baseAttacker, defender: baseDefender });
    expect(post.clearDefenderScreens).toBe(true);
    expect(post.clearAllScreens).toBeUndefined();
  });

  it('First action of round: beccoshock [p. 475] and branchiomorso [p. 460] add +2 dice only when actionNumber === 1', () => {
    const moves = [
      mkMove({ id: 'beccoshock', nameIt: 'Beccoshock', type: 'Electric', category: 'Physical', power: 3 }),
      mkMove({ id: 'branchiomorso', nameIt: 'Branchiomorso', type: 'Water', category: 'Physical', power: 3 }),
    ];

    for (const move of moves) {
      const act1 = calculateDamagePool(
        { attacker: baseAttacker, attackerSpecies: fireSpecies, defender: baseDefender, defenderSpecies: fireSpecies, move, defenseMode: 'videogame', actionNumber: 1 },
        TYPE_CHART,
      );
      expect(act1.dynamicBonusDice).toBe(2);

      const act2 = calculateDamagePool(
        { attacker: baseAttacker, attackerSpecies: fireSpecies, defender: baseDefender, defenderSpecies: fireSpecies, move, defenseMode: 'videogame', actionNumber: 2 },
        TYPE_CHART,
      );
      expect(act2.dynamicBonusDice).toBeUndefined();

      const actOmitted = calculateDamagePool(
        { attacker: baseAttacker, attackerSpecies: fireSpecies, defender: baseDefender, defenderSpecies: fireSpecies, move, defenseMode: 'videogame' },
        TYPE_CHART,
      );
      expect(actOmitted.dynamicBonusDice).toBeUndefined();
    }
  });

  it('Fainted allies: omaggio-ai-ko [p. 532] adds +2 dice per fainted ally, capped at +8', () => {
    const omaggio = mkMove({ id: 'omaggio-ai-ko', nameIt: 'Omaggio ai KO', type: 'Ghost', category: 'Physical', power: 2 });

    expect(
      calculateDamagePool(
        { attacker: baseAttacker, attackerSpecies: fireSpecies, defender: baseDefender, defenderSpecies: fireSpecies, move: omaggio, defenseMode: 'videogame', faintedAlliesCount: 0 },
        TYPE_CHART,
      ).dynamicBonusDice,
    ).toBeUndefined();

    expect(
      calculateDamagePool(
        { attacker: baseAttacker, attackerSpecies: fireSpecies, defender: baseDefender, defenderSpecies: fireSpecies, move: omaggio, defenseMode: 'videogame', faintedAlliesCount: 3 },
        TYPE_CHART,
      ).dynamicBonusDice,
    ).toBe(6);

    expect(
      calculateDamagePool(
        { attacker: baseAttacker, attackerSpecies: fireSpecies, defender: baseDefender, defenderSpecies: fireSpecies, move: omaggio, defenseMode: 'videogame', faintedAlliesCount: 6 },
        TYPE_CHART,
      ).dynamicBonusDice,
    ).toBe(8);
  });

  it('registers all 9 barrier-bypass moves with exact shield/screen/cover/substitute flags', () => {
    const cases: Array<{
      id: string;
      shields: boolean;
      screens: boolean;
      cover: boolean;
      substitute: boolean;
    }> = [
      { id: 'urtodimensionale', shields: true, screens: true, cover: false, substitute: false },
      { id: 'spettrotuffo', shields: true, screens: true, cover: true, substitute: false },
      { id: 'taglio-poderoso', shields: true, screens: true, cover: false, substitute: false },
      { id: 'ipertrapano', shields: true, screens: false, cover: false, substitute: false },
      { id: 'astrocarica', shields: true, screens: true, cover: false, substitute: false },
      { id: 'raggio-dombra', shields: true, screens: true, cover: false, substitute: false },
      { id: 'raggio-d-ombra', shields: true, screens: true, cover: false, substitute: false },
      { id: 'desiderio-fatale', shields: true, screens: true, cover: true, substitute: true },
      { id: 'divinazione', shields: true, screens: true, cover: true, substitute: true },
      { id: 'fintoattacco', shields: true, screens: false, cover: false, substitute: false },
    ];

    for (const c of cases) {
      const m = mkMove({ id: c.id, nameIt: c.id, type: 'Normal', category: 'Physical', power: 3 });
      expect(doesMoveBypassShields(m), `${c.id} shields`).toBe(c.shields);
      expect(doesMoveBypassScreens(m), `${c.id} screens`).toBe(c.screens);
      expect(doesMoveBypassCover(m), `${c.id} cover`).toBe(c.cover);
      expect(doesMoveBypassSubstitute(m), `${c.id} substitute`).toBe(c.substitute);
    }

    const feintPost = resolvePostMoveEffects({
      move: mkMove({ id: 'fintoattacco', nameIt: 'Fintoattacco', type: 'Normal', category: 'Physical', power: 1 }),
      damageDealt: 1,
      attacker: baseAttacker,
      defender: baseDefender,
    });
    expect(feintPost.clearDefenderShield).toBe(true);
  });

  it('clears only defender screens for breccia and psicozanna while scacciabruma clears both sides', () => {
    const psicozanna = mkMove({ id: 'psicozanna', nameIt: 'Psicozanna', type: 'Psychic', category: 'Physical', power: 3 });
    const scacciabruma = mkMove({ id: 'scacciabruma', nameIt: 'Scacciabruma', type: 'Flying', category: 'Support', power: 0, target: 'battlefield' });

    const psicoPost = resolvePostMoveEffects({ move: psicozanna, damageDealt: 2, attacker: baseAttacker, defender: baseDefender });
    expect(psicoPost.clearDefenderScreens).toBe(true);
    expect(psicoPost.clearAllScreens).toBeUndefined();

    const defogPost = resolvePostMoveEffects({ move: scacciabruma, damageDealt: 0, attacker: baseAttacker, defender: baseDefender });
    expect(defogPost.clearAllScreens).toBe(true);
    expect(defogPost.clearAllHazards).toBe(true);
    expect(defogPost.clearTerrain).toBe(true);
  });

  it('executes Corebook v3.0 ITA post-move clear effects for glitturbine, pulizie, ferrorullo, and vortighiaccio', () => {
    const glitturbine = mkMove({ id: 'glitturbine', nameIt: 'Glitturbine', type: 'Poison', category: 'Physical', power: 2 });
    const glitPost = resolvePostMoveEffects({ move: glitturbine, damageDealt: 2, attacker: baseAttacker, defender: baseDefender });
    expect(glitPost.clearAttackerHazards).toBe(true);
    expect(glitPost.clearTerrain).toBe(true);
    expect(glitPost.clearAttackerTrapped).toBe(true);
    expect(glitPost.clearAttackerLeechSeed).toBe(true);

    const pulizie = mkMove({ id: 'pulizie', nameIt: 'Pulizie', type: 'Normal', category: 'Support', power: 0, target: 'battlefield' });
    const puliziePost = resolvePostMoveEffects({ move: pulizie, damageDealt: 0, attacker: baseAttacker, defender: baseDefender });
    expect(puliziePost.clearAllHazards).toBe(true);
    expect(puliziePost.clearAllSubstitutes).toBe(true);

    const ferrorullo = mkMove({ id: 'ferrorullo', nameIt: 'Ferrorullo', type: 'Steel', category: 'Physical', power: 5 });
    const noTerrainPool = calculateDamagePool(
      { attacker: baseAttacker, attackerSpecies: fireSpecies, defender: baseDefender, defenderSpecies: fireSpecies, move: ferrorullo, defenseMode: 'videogame', terrain: 'none' },
      TYPE_CHART,
    );
    expect(noTerrainPool.fixedDamage).toBe(0);
    expect(noTerrainPool.warningIt).toContain('[p. 457]');
    const noTerrainPost = resolvePostMoveEffects({ move: ferrorullo, damageDealt: 0, attacker: baseAttacker, defender: baseDefender, terrain: 'none' });
    expect(noTerrainPost.clearTerrain).toBeUndefined();
    expect(noTerrainPost.warningIt).toContain('[p. 457]');

    const overridePool = calculateDamagePool(
      { attacker: baseAttacker, attackerSpecies: fireSpecies, defender: baseDefender, defenderSpecies: fireSpecies, move: ferrorullo, defenseMode: 'videogame', terrain: 'none', masterOverride: true },
      TYPE_CHART,
    );
    expect(overridePool.fixedDamage).toBeUndefined();
    expect(overridePool.warningIt).toContain('Override Master');
    const overridePost = resolvePostMoveEffects({ move: ferrorullo, damageDealt: 2, attacker: baseAttacker, defender: baseDefender, terrain: 'none', masterOverride: true });
    expect(overridePost.clearTerrain).toBe(true);

    const activeTerrainPost = resolvePostMoveEffects({ move: ferrorullo, damageDealt: 2, attacker: baseAttacker, defender: baseDefender, terrain: 'grassy' });
    expect(activeTerrainPost.clearTerrain).toBe(true);

    const vortighiaccio = mkMove({ id: 'vortighiaccio', nameIt: 'Vortighiaccio', type: 'Ice', category: 'Physical', power: 3 });
    const vortiPost = resolvePostMoveEffects({ move: vortighiaccio, damageDealt: 2, attacker: baseAttacker, defender: baseDefender, terrain: 'electric' });
    expect(vortiPost.clearTerrain).toBe(true);
    expect(vortiPost.clearAllHazards).toBe(true);
    expect(vortiPost.clearAllScreens).toBe(true);
  });
});

