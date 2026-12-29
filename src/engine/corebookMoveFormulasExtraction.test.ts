import { describe, expect, it } from 'vitest';
import movesData from '../../public/data/moves.json';
import typeChartData from '../../public/data/typeChart.json';
import type {
  ActiveTransformation,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../types';
import {
  calculateAccuracyPool,
  calculateDamagePool,
  detectMoveTwoTurn,
  resolveMultiHitAttack,
  rollDamage,
} from './combat';
import { resolveDynamicMoveBonus } from './moveFormulas';

const allMoves = movesData as MoveData[];
const movesById = new Map<string, MoveData>(allMoves.map((m) => [m.id, m]));
const TYPE_CHART = typeChartData as TypeChart;

function getMove(id: string): MoveData {
  const move = movesById.get(id);
  if (!move) {
    throw new Error(`Missing move in public/data/moves.json: ${id}`);
  }
  return move;
}

const TEST_SPECIES: PokemonSpecies = {
  id: 'test-species',
  dexNumber: 999,
  name: 'Testmon',
  types: ['Normal'],
  baseHp: 8,
  suggestedRank: 'starter',
  evolutiveStage: 'Final',
  evolutionInfoIt: '',
  heightM: 1.2,
  weightKg: 40,
  attributes: {
    strength: { min: 1, max: 5 },
    dexterity: { min: 1, max: 5 },
    vitality: { min: 1, max: 5 },
    special: { min: 1, max: 5 },
    insight: { min: 1, max: 5 },
  },
  abilities: ['static'],
  descriptionIt: '',
  learnset: [],
};

function makePokemon(overrides?: Partial<PokemonInstance>): PokemonInstance {
  return {
    instanceId: 'mon-1',
    speciesId: TEST_SPECIES.id,
    nickname: 'Testmon',
    rank: 'starter',
    abilityId: 'static',
    nature: 'Docile',
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 3,
    },
    socialAttributes: { tough: 2, cool: 2, beauty: 2, cute: 3, clever: 2 },
    skills: {
      brawl: 4,
      channel: 2,
      evasion: 2,
      clash: 2,
      alert: 4,
      etiquette: 2,
      nature: 2,
    },
    currentHp: 10,
    currentWill: 6,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  };
}

describe('Corebook v3.0 ITA dynamic move formulas (11 moves)', () => {
  it('dragoenergia [p. 473]: removes 1 die per missing attacker HP, capped at 5', () => {
    const move = getMove('dragoenergia');
    const defender = makePokemon({ instanceId: 'def-1' });

    const fullHp = resolveDynamicMoveBonus({
      move,
      attacker: makePokemon({ currentHp: 10 }),
      defender,
      attackerMaxHp: 10,
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(fullHp.bonusDice).toBe(0);

    const missing3 = resolveDynamicMoveBonus({
      move,
      attacker: makePokemon({ currentHp: 7 }),
      defender,
      attackerMaxHp: 10,
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(missing3.bonusDice).toBe(-3);
    expect(missing3.notes.join(' ')).toContain('Dragoenergia');

    const missing8Capped = resolveDynamicMoveBonus({
      move,
      attacker: makePokemon({ currentHp: 2 }),
      defender,
      attackerMaxHp: 10,
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(missing8Capped.bonusDice).toBe(-5);
  });

  it('strizzata [p. 519]: removes 1 die per missing defender HP, capped at 4', () => {
    const move = getMove('strizzata');
    const attacker = makePokemon({ instanceId: 'atk-1' });

    const fullDef = resolveDynamicMoveBonus({
      move,
      attacker,
      defender: makePokemon({ instanceId: 'def-1', currentHp: 10 }),
      defenderMaxHp: 10,
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(fullDef.bonusDice).toBe(0);

    const missing2 = resolveDynamicMoveBonus({
      move,
      attacker,
      defender: makePokemon({ instanceId: 'def-1', currentHp: 8 }),
      defenderMaxHp: 10,
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(missing2.bonusDice).toBe(-2);
    expect(missing2.notes.join(' ')).toContain('Strizzata');

    const missing7Capped = resolveDynamicMoveBonus({
      move,
      attacker,
      defender: makePokemon({ instanceId: 'def-1', currentHp: 3 }),
      defenderMaxHp: 10,
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(missing7Capped.bonusDice).toBe(-4);
  });

  it('sbriciolmano [p. 517]: adds 1 die per defender HP above 4, capped at 9', () => {
    const move = getMove('sbriciolmano');
    const attacker = makePokemon({ instanceId: 'atk-1' });

    const atFour = resolveDynamicMoveBonus({
      move,
      attacker,
      defender: makePokemon({ instanceId: 'def-1', currentHp: 4 }),
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(atFour.bonusDice).toBe(0);

    const atSeven = resolveDynamicMoveBonus({
      move,
      attacker,
      defender: makePokemon({ instanceId: 'def-1', currentHp: 7 }),
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(atSeven.bonusDice).toBe(3);
    expect(atSeven.notes.join(' ')).toContain('Sbriciolmano');

    const atTwentyCapped = resolveDynamicMoveBonus({
      move,
      attacker,
      defender: makePokemon({ instanceId: 'def-1', currentHp: 20 }),
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(atTwentyCapped.bonusDice).toBe(9);
  });

  it('asso [p. 503]: +2 dice at half Will or less, +8 dice at 0 Will', () => {
    const move = getMove('asso');
    const defender = makePokemon({ instanceId: 'def-1' });

    // insight 3 -> maxWill 6
    const aboveHalf = resolveDynamicMoveBonus({
      move,
      attacker: makePokemon({ currentWill: 4 }),
      defender,
      attackerMaxWill: 6,
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(aboveHalf.bonusDice).toBe(0);

    const atHalf = resolveDynamicMoveBonus({
      move,
      attacker: makePokemon({ currentWill: 3 }),
      defender,
      attackerMaxWill: 6,
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(atHalf.bonusDice).toBe(2);
    expect(atHalf.notes.join(' ')).toContain('Asso');

    const atZero = resolveDynamicMoveBonus({
      move,
      attacker: makePokemon({ currentWill: 0 }),
      defender,
      attackerMaxWill: 6,
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(atZero.bonusDice).toBe(8);
    expect(atZero.notes.join(' ')).toContain('0 PV');
  });

  it('vastenergia [p. 528]: +2 dice under Psychic Terrain with soft second-target note', () => {
    const move = getMove('vastenergia');
    const attacker = makePokemon({ instanceId: 'atk-1' });
    const defender = makePokemon({ instanceId: 'def-1' });

    const noTerrain = resolveDynamicMoveBonus({
      move,
      attacker,
      defender,
      terrain: 'none',
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(noTerrain.bonusDice).toBe(0);

    const psychic = resolveDynamicMoveBonus({
      move,
      attacker,
      defender,
      terrain: 'psychic',
      attackerDexterity: 3,
      defenderDexterity: 3,
    });
    expect(psychic.bonusDice).toBe(2);
    expect(psychic.notes.join(' ')).toContain('Campo Psichico');
    expect(psychic.notes.join(' ').toLowerCase()).toContain('secondo bersaglio');
  });

  it('cannone-dynamax [p. 472], colpo-maestoso [p. 457], taglio-maestoso [p. 459]: +4 dice and Lethal only vs Dynamax/Gigantamax', () => {
    const attacker = makePokemon({ instanceId: 'atk-1' });
    const defender = makePokemon({ instanceId: 'def-1' });
    const dynamaxTransform: ActiveTransformation = {
      kind: 'dynamax',
      roundsRemaining: 3,
    };
    const gigantamaxTransform: ActiveTransformation = {
      kind: 'gigamax',
      roundsRemaining: 3,
    };

    for (const moveId of [
      'cannone-dynamax',
      'colpo-maestoso',
      'taglio-maestoso',
    ] as const) {
      const move = getMove(moveId);
      // Dataset must not mark conditional anti-Dynamax moves as unconditionally lethal
      expect(move.isLethal, `${moveId} should not have unconditional isLethal`).toBeUndefined();

      const vsNormal = calculateDamagePool(
        {
          attacker,
          attackerSpecies: TEST_SPECIES,
          defender,
          defenderSpecies: TEST_SPECIES,
          move,
          defenseMode: 'videogame',
        },
        TYPE_CHART,
      );
      expect(vsNormal.dynamicBonusDice).toBeUndefined();
      expect(vsNormal.applyLethalDamage).toBeUndefined();

      const vsDynamax = rollDamage(
        {
          attacker,
          attackerSpecies: TEST_SPECIES,
          defender,
          defenderSpecies: TEST_SPECIES,
          move,
          defenseMode: 'videogame',
          defenderTransform: dynamaxTransform,
        },
        TYPE_CHART,
        () => 0.9,
      );
      expect(vsDynamax.breakdown.dynamicBonusDice).toBe(4);
      expect(vsDynamax.breakdown.applyLethalDamage).toBe(1);
      expect(vsDynamax.applyLethalDamage).toBe(1);
      expect(vsDynamax.breakdown.dynamicBonusNotes?.join(' ')).toContain(
        'Danno Letale',
      );

      const vsGigamax = calculateDamagePool(
        {
          attacker,
          attackerSpecies: TEST_SPECIES,
          defender,
          defenderSpecies: TEST_SPECIES,
          move,
          defenseMode: 'videogame',
          defenderTransform: gigantamaxTransform,
        },
        TYPE_CHART,
      );
      expect(vsGigamax.dynamicBonusDice).toBe(4);
      expect(vsGigamax.applyLethalDamage).toBe(1);
    }
  });

  it('magnitudo [p. 536]: rolls 1d6 via deterministic rng for move power and logs rolled value', () => {
    const move = getMove('magnitudo');
    expect(move.power).toBe(0);
    const attacker = makePokemon({ instanceId: 'atk-1' });
    const defender = makePokemon({ instanceId: 'def-1' });

    const rolled1 = resolveDynamicMoveBonus({
      move,
      attacker,
      defender,
      attackerDexterity: 3,
      defenderDexterity: 3,
      rng: () => 0.0,
    });
    expect(rolled1.bonusDice).toBe(1);
    expect(rolled1.notes[0]).toContain('1 da 1d6');

    const rolled6 = resolveDynamicMoveBonus({
      move,
      attacker,
      defender,
      attackerDexterity: 3,
      defenderDexterity: 3,
      rng: () => 0.99,
    });
    expect(rolled6.bonusDice).toBe(6);
    expect(rolled6.notes[0]).toContain('6 da 1d6');
  });

  it('triplo-axel [p. 496] and triplocalcio [p. 501]: escalate per-hit damage and accuracy in unit calls and resolveMultiHitAttack', () => {
    const triploAxel = getMove('triplo-axel');
    const triplocalcio = getMove('triplocalcio');
    const attacker = makePokemon({
      instanceId: 'atk-1',
      attributes: {
        strength: 3,
        dexterity: 5,
        vitality: 2,
        special: 3,
        insight: 3,
      },
      skills: { brawl: 5, channel: 2, evasion: 2, clash: 2 },
    });
    const defender = makePokemon({ instanceId: 'def-1', currentHp: 30 });

    // Triplo Axel per-hit accuracy (0 / 1 / 2) and damage (+0 / +1 / +2)
    for (const [hitIndex, expectedLowAcc, expectedBonus] of [
      [1, 0, 0],
      [2, 1, 1],
      [3, 2, 2],
    ] as const) {
      const acc = calculateAccuracyPool({
        attacker,
        attackerSpecies: TEST_SPECIES,
        move: triploAxel,
        defender,
        actionNumber: hitIndex,
        defenseMode: 'videogame',
        hitIndex,
      });
      expect(acc.lowAccuracyPenalty).toBe(expectedLowAcc);

      const dmg = calculateDamagePool(
        {
          attacker,
          attackerSpecies: TEST_SPECIES,
          defender,
          defenderSpecies: TEST_SPECIES,
          move: triploAxel,
          defenseMode: 'videogame',
          hitIndex,
        },
        TYPE_CHART,
      );
      expect(dmg.dynamicBonusDice ?? 0).toBe(expectedBonus);
    }

    // Triplocalcio per-hit damage (+0 / +0 / +1)
    for (const [hitIndex, expectedBonus] of [
      [1, 0],
      [2, 0],
      [3, 1],
    ] as const) {
      const dmg = calculateDamagePool(
        {
          attacker,
          attackerSpecies: TEST_SPECIES,
          defender,
          defenderSpecies: TEST_SPECIES,
          move: triplocalcio,
          defenseMode: 'videogame',
          hitIndex,
        },
        TYPE_CHART,
      );
      expect(dmg.dynamicBonusDice ?? 0).toBe(expectedBonus);
    }

    // End-to-end resolveMultiHitAttack with deterministic always-success rng
    const multiAxel = resolveMultiHitAttack(
      {
        attacker,
        attackerSpecies: TEST_SPECIES,
        move: triploAxel,
        defender,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      {
        attacker,
        attackerSpecies: TEST_SPECIES,
        defender,
        defenderSpecies: TEST_SPECIES,
        move: triploAxel,
        defenseMode: 'videogame',
      },
      3,
      TYPE_CHART,
      () => 0.99,
    );
    expect(multiAxel.hitsAttempted).toBe(3);
    expect(multiAxel.hitsLanded).toBe(3);
    expect(multiAxel.totalDamage).toBeGreaterThan(0);
  });
});

describe('Corebook v3.0 ITA accuracy pools & missing_social handling (5 moves)', () => {
  it('pulizie [p. 514] uses cute + etiquette without fallback brawl', () => {
    const pulizie = getMove('pulizie');
    expect(pulizie.accuracyAttributes).toEqual(['cute']);
    expect(pulizie.accuracySkills).toEqual(['etiquette']);

    const attacker = makePokemon({
      socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 3, clever: 1 },
      skills: { brawl: 5, etiquette: 2 },
    });
    const acc = calculateAccuracyPool({
      attacker,
      attackerSpecies: TEST_SPECIES,
      move: pulizie,
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(acc.attributeKey).toBe('cute');
    expect(acc.attributeValue).toBe(3);
    expect(acc.skillKey).toBe('etiquette');
    expect(acc.skillValue).toBe(2);
    expect(acc.dicePool).toBe(5);
  });

  it('preghiera-vitale [p. 514] uses will only without injected alert skill', () => {
    const preghiera = getMove('preghiera-vitale');
    expect(preghiera.accuracyAttributes).toEqual(['will']);
    expect(preghiera.accuracySkills).toEqual([]);

    const attacker = makePokemon({
      attributes: {
        strength: 2,
        dexterity: 2,
        vitality: 2,
        special: 2,
        insight: 3, // maxWill = 6
      },
      skills: { alert: 5, brawl: 5 },
    });
    const acc = calculateAccuracyPool({
      attacker,
      attackerSpecies: TEST_SPECIES,
      move: preghiera,
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(acc.attributeKey).toBe('will');
    expect(acc.attributeValue).toBe(6);
    expect(acc.skillValue).toBe(0);
    expect(acc.dicePool).toBe(6);
  });

  it('demonbacio [p. 506], freddura [p. 494], rutto [p. 539]: compute missing social points from ceiling 5 with soft note and Master override / extraDice', () => {
    const expectedSocial: Array<[string, 'beauty' | 'cool']> = [
      ['demonbacio', 'beauty'],
      ['freddura', 'cool'],
      ['rutto', 'beauty'],
    ];

    const attacker = makePokemon({
      socialAttributes: { tough: 1, cool: 1, beauty: 2, cute: 1, clever: 1 },
      skills: { alert: 5, brawl: 5 },
    });

    for (const [moveId, attr] of expectedSocial) {
      const move = getMove(moveId);
      expect(move.accuracyMode).toBe('missing_social');
      expect(move.accuracyAttributes).toEqual([attr]);
      expect(move.accuracySkills).toEqual([]);

      const acc = calculateAccuracyPool({
        attacker,
        attackerSpecies: TEST_SPECIES,
        move,
        actionNumber: 1,
        defenseMode: 'videogame',
      });
      const expectedMissing = 5 - attacker.socialAttributes[attr];
      expect(acc.attributeKey).toBe(attr);
      expect(acc.attributeValue).toBe(expectedMissing);
      expect(acc.skillValue).toBe(0);
      expect(acc.dicePool).toBe(expectedMissing);
      expect(acc.notes?.length).toBeGreaterThanOrEqual(1);
      expect(acc.notes?.[0]).toContain('tetto standard 5');
      expect(acc.formulaText).toContain('tetto standard 5');

      // Master override and extraDice remain active for custom table denominators
      const overridden = calculateAccuracyPool({
        attacker,
        attackerSpecies: TEST_SPECIES,
        move,
        actionNumber: 1,
        defenseMode: 'videogame',
        extraDice: 2,
        masterOverride: true,
      });
      expect(overridden.dicePool).toBe(expectedMissing + 2);
    }
  });
});

describe('detectMoveTwoTurn accuracy and zero false positives', () => {
  const FALSE_POSITIVE_SINGLE_TURN_IDS = [
    'abbattimento',
    'abisso',
    'battipiedi',
    'geoforza',
    'gust',
    'idrovampata',
    'liofilizzazione',
    'magnitudo',
    'mulinello',
    'primopulsar',
    'sonicboom',
    'spade-telluriche',
    'stramontante',
    'surf',
    'terremoto',
    'tifone',
    'tornado',
    'tuono',
    'livore',
    'sbarramento',
    'surfasplash',
  ] as const;

  it('returns null for all previously misclassified single-turn moves', () => {
    for (const id of FALSE_POSITIVE_SINGLE_TURN_IDS) {
      expect(detectMoveTwoTurn(getMove(id)), `${id} should be single-turn`).toBeNull();
    }
    // Synthetic bare "carica" must not trigger charge
    const syntheticBareCarica: MoveData = {
      ...getMove('surf'),
      id: 'synthetic-carica',
      effectIt: 'Bersaglio Singolo. Carica elettrica sul bersaglio.',
    };
    expect(detectMoveTwoTurn(syntheticBareCarica)).toBeNull();
  });

  it('preserves canonical outOfRange, charge, and recharge classifications', () => {
    for (const id of [
      'volo',
      'fossa',
      'sub',
      'rimbalzo',
      'cadutalibera',
      'spettrotuffo',
      'oscurotuffo',
    ] as const) {
      expect(detectMoveTwoTurn(getMove(id)), `${id} should be outOfRange`).toBe(
        'outOfRange',
      );
    }

    for (const id of [
      'solarraggio',
      'lama-solare',
      'elettroraggio',
      'raggiometeora',
      'geocontrollo',
      'aeroattacco',
      'vampagelida',
    ] as const) {
      expect(detectMoveTwoTurn(getMove(id)), `${id} should be charge`).toBe(
        'charge',
      );
    }

    for (const id of [
      'iper-raggio',
      'gigaimpatto',
      'idrocannone',
      'incendio',
      'radicalbero',
      'devastomasso',
    ] as const) {
      expect(detectMoveTwoTurn(getMove(id)), `${id} should be recharge`).toBe(
        'recharge',
      );
    }
  });
});
