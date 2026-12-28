import { describe, expect, it } from 'vitest';
import {
  calculateAccuracyPool,
  calculateDamagePool,
  calculateDerivedStats,
  getEffectivePhysicalAttribute,
  inflictStatus,
  resolveContactStatusAbilities,
  resolveMultiHitAttack,
  rollDamage,
} from './index';
import {
  checkClearAmuletStatDropBlock,
  checkDestinyKnotReflection,
  isBerrySuppressedByUnnerve,
  tryTriggerHeldBerry,
  tryTriggerReactiveSwitchItem,
  tryTriggerThroatSpray,
} from './heldItems';
import { applyStatDeltaMapWithAbilities } from '../services/roomHelpers/combatAbilities';
import type {
  ArenaState,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../types';

const tc = (
  nameIt: string,
  weaknesses: TypeChart['Normal']['weaknesses'],
  resistances: TypeChart['Normal']['resistances'],
  immunities: TypeChart['Normal']['immunities'],
) => ({ nameIt, color: '#888888', weaknesses, resistances, immunities });

const TYPE_CHART: TypeChart = {
  Normal: tc('Normale', ['Fight'], [], ['Ghost']),
  Fire: tc('Fuoco', ['Water', 'Ground', 'Rock'], ['Fire', 'Grass'], []),
  Water: tc('Acqua', ['Electric', 'Grass'], ['Fire', 'Water'], []),
  Grass: tc('Erba', ['Fire', 'Ice', 'Poison', 'Flying', 'Bug'], ['Water', 'Grass', 'Electric'], []),
  Electric: tc('Elettro', ['Ground'], ['Electric', 'Flying', 'Steel'], []),
  Ground: tc('Terra', ['Water', 'Grass', 'Ice'], ['Poison', 'Rock'], ['Electric']),
  Fight: tc('Lotta', ['Flying', 'Psychic', 'Fairy'], ['Bug', 'Rock', 'Dark'], []),
  Flying: tc('Volante', ['Electric', 'Ice', 'Rock'], ['Grass', 'Fight', 'Bug'], ['Ground']),
  Psychic: tc('Psico', ['Bug', 'Ghost', 'Dark'], ['Fight', 'Psychic'], []),
  Bug: tc('Coleottero', ['Fire', 'Flying', 'Rock'], ['Grass', 'Fight', 'Ground'], []),
  Rock: tc('Roccia', ['Water', 'Grass', 'Fight', 'Ground', 'Steel'], ['Normal', 'Fire', 'Poison', 'Flying'], []),
  Ghost: tc('Spettro', ['Ghost', 'Dark'], ['Poison', 'Bug'], ['Normal', 'Fight']),
  Dragon: tc('Drago', ['Ice', 'Dragon', 'Fairy'], ['Fire', 'Water', 'Electric', 'Grass'], []),
  Dark: tc('Buio', ['Fight', 'Bug', 'Fairy'], ['Ghost', 'Dark'], ['Psychic']),
  Steel: tc('Acciaio', ['Fire', 'Fight', 'Ground'], ['Normal', 'Grass', 'Ice', 'Flying', 'Psychic', 'Bug', 'Rock', 'Dragon', 'Steel', 'Fairy'], ['Poison']),
  Fairy: tc('Folletto', ['Poison', 'Steel'], ['Fight', 'Bug', 'Dark'], ['Dragon']),
  Ice: tc('Ghiaccio', ['Fire', 'Fight', 'Rock', 'Steel'], ['Ice'], []),
  Poison: tc('Veleno', ['Ground', 'Psychic'], ['Grass', 'Fight', 'Poison', 'Bug', 'Fairy'], []),
};

function makeSpecies(overrides?: Partial<PokemonSpecies>): PokemonSpecies {
  return {
    id: 'pikachu',
    dexNumber: 25,
    name: 'Pikachu',
    types: ['Electric'],
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['static'],
    evolutiveStage: 'First',
    suggestedRank: 'starter',
    evolutionInfoIt: '',
    heightM: 0.4,
    weightKg: 6.0,
    descriptionIt: '',
    learnset: [],
    ...overrides,
  };
}

function makePokemon(overrides?: Partial<PokemonInstance>): PokemonInstance {
  return {
    instanceId: 'mon-1',
    speciesId: 'pikachu',
    nickname: 'Pikachu',
    rank: 'starter',
    abilityId: 'static',
    nature: 'hardy',
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: {
      tough: 2,
      cool: 2,
      beauty: 2,
      cute: 2,
      clever: 2,
    },
    skills: {
      brawl: 2,
      channel: 2,
      clash: 2,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 0,
      stealth: 1,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    currentHp: 6,
    currentWill: 4,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: ['tackle'],
    statuses: [],
    ...overrides,
  };
}

function makeMove(overrides?: Partial<MoveData>): MoveData {
  return {
    id: 'tackle',
    nameIt: 'Azione',
    name: 'Tackle',
    type: 'Normal',
    category: 'Physical',
    power: 2,
    damageAttributes: ['strength'],
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    target: 'single',
    effectIt: '',
    ...overrides,
  };
}

function makeArena(overrides?: Partial<ArenaState>): ArenaState {
  return {
    attackerId: 'atk',
    defenderId: 'def',
    round: 1,
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: {},
    defenderModifiers: {},
    combatLog: [],
    ...overrides,
  };
}

function makeConstantRng(dieFace: number): () => number {
  return () => (dieFace - 0.5) / 6;
}

describe('ranks.ts held item wiring (Corebook v3.0)', () => {
  it('grants +2 Initiative from Rapidartiglio in calculateDerivedStats', () => {
    const species = makeSpecies();
    const base = calculateDerivedStats(makePokemon(), species, 'videogame');
    const withClaw = calculateDerivedStats(
      makePokemon({ heldItem: 'rapidartiglio' }),
      species,
      'videogame',
    );
    expect(withClaw.baseInitiative - base.baseInitiative).toBe(2);
  });

  it('gates Elettropalla (+1 Str/+1 Spc), Fortunpugno (+2 Str), and Ossospesso (+2 Str) by species', () => {
    const pikachu = makePokemon({ speciesId: 'pikachu', heldItem: 'elettropalla' });
    const raichu = makePokemon({ speciesId: 'raichu', heldItem: 'elettropalla' });
    expect(getEffectivePhysicalAttribute(pikachu, 'strength')).toBe(3);
    expect(getEffectivePhysicalAttribute(pikachu, 'special')).toBe(4);
    expect(getEffectivePhysicalAttribute(raichu, 'strength')).toBe(2);
    expect(getEffectivePhysicalAttribute(raichu, 'special')).toBe(3);

    const chansey = makePokemon({ speciesId: 'chansey', heldItem: 'fortunpugno' });
    const blissey = makePokemon({ speciesId: 'blissey', heldItem: 'fortunpugno' });
    expect(getEffectivePhysicalAttribute(chansey, 'strength')).toBe(4);
    expect(getEffectivePhysicalAttribute(blissey, 'strength')).toBe(2);

    const marowak = makePokemon({ speciesId: 'marowak', heldItem: 'ossospesso' });
    const nonMarowak = makePokemon({ speciesId: 'pikachu', heldItem: 'ossospesso' });
    expect(getEffectivePhysicalAttribute(marowak, 'strength')).toBe(4);
    expect(getEffectivePhysicalAttribute(nonMarowak, 'strength')).toBe(2);
  });

  it('applies Pesi da Allenamento (-1 Dexterity, +2 chosen physical attribute) in calculateDerivedStats', () => {
    const species = makeSpecies();
    const weighted = makePokemon({
      heldItem: 'pesi-da-allenamento',
      trainingWeightsBonusStat: 'vitality',
    });
    const derived = calculateDerivedStats(weighted, species, 'videogame');
    expect(derived.effectiveDexterity).toBe(2);
    expect(derived.effectiveVitality).toBe(4);
    expect(derived.effectiveStrength).toBe(2);
  });
});

describe('combat.ts held item wiring (Corebook v3.0)', () => {
  const normalSpecies = makeSpecies({ id: 'eevee', name: 'Eevee', types: ['Normal'] });
  const waterSpecies = makeSpecies({ id: 'squirtle', name: 'Squirtle', types: ['Water'] });

  it('applies Zoomlente lowAccuracy reduction (floor at 0) and Luminpolvere penalty in calculateAccuracyPool', () => {
    const lowAccMove = makeMove({ lowAccuracy: 3 });
    const mildLowAccMove = makeMove({ lowAccuracy: 1 });
    const attacker = makePokemon({ heldItem: 'zoomlente' });
    const defender = makePokemon({ instanceId: 'def', heldItem: 'luminpolvere' });

    const res3 = calculateAccuracyPool({
      attacker,
      attackerSpecies: normalSpecies,
      defender,
      move: lowAccMove,
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(res3.lowAccuracyPenalty).toBe(1);
    expect(res3.zoomLensReduction).toBe(2);
    expect(res3.brightPowderPenalty).toBe(1);
    expect(res3.removedSuccesses).toBe(2);
    expect(res3.formulaText).toContain('Zoomlente');
    expect(res3.formulaText).toContain('Luminpolvere');

    const res1 = calculateAccuracyPool({
      attacker,
      attackerSpecies: normalSpecies,
      move: mildLowAccMove,
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    expect(res1.lowAccuracyPenalty).toBe(0);
    expect(res1.zoomLensReduction).toBe(1);
  });

  it('applies highCritical from Affilartiglio, Gambo (Farfetchd), and Physical-only Fortunpugno (Chansey)', () => {
    const physMove = makeMove({ category: 'Physical' });
    const specMove = makeMove({ category: 'Special', damageAttributes: ['special'] });

    const baseCrit = calculateAccuracyPool({
      attacker: makePokemon(),
      attackerSpecies: normalSpecies,
      move: physMove,
      actionNumber: 1,
      defenseMode: 'videogame',
    }).critThreshold;
    expect(baseCrit).toBe(4);

    const razorClawCrit = calculateAccuracyPool({
      attacker: makePokemon({ heldItem: 'affilartiglio' }),
      attackerSpecies: normalSpecies,
      move: specMove,
      actionNumber: 1,
      defenseMode: 'videogame',
    }).critThreshold;
    expect(razorClawCrit).toBe(3);

    const farfetchdCrit = calculateAccuracyPool({
      attacker: makePokemon({ speciesId: 'farfetchd', heldItem: 'gambo' }),
      attackerSpecies: makeSpecies({ id: 'farfetchd', types: ['Normal', 'Flying'] }),
      move: physMove,
      actionNumber: 1,
      defenseMode: 'videogame',
    }).critThreshold;
    expect(farfetchdCrit).toBe(3);

    const chanseyPhysCrit = calculateAccuracyPool({
      attacker: makePokemon({ speciesId: 'chansey', heldItem: 'fortunpugno' }),
      attackerSpecies: makeSpecies({ id: 'chansey', types: ['Normal'] }),
      move: physMove,
      actionNumber: 1,
      defenseMode: 'videogame',
    }).critThreshold;
    expect(chanseyPhysCrit).toBe(3);

    const chanseySpecCrit = calculateAccuracyPool({
      attacker: makePokemon({ speciesId: 'chansey', heldItem: 'fortunpugno' }),
      attackerSpecies: makeSpecies({ id: 'chansey', types: ['Normal'] }),
      move: specMove,
      actionNumber: 1,
      defenseMode: 'videogame',
    }).critThreshold;
    expect(chanseySpecCrit).toBe(4);
  });

  it('applies Metronomo +1 damage die on hit 1+ of multi-hit moves only (0 on single-hit action 2+)', () => {
    const attacker = makePokemon({ heldItem: 'metronomo' });
    const bareAttacker = makePokemon({ heldItem: undefined });
    const defender = makePokemon({ instanceId: 'def' });
    const singleHitMove = makeMove({ id: 'azione', effectIt: '' });
    const doubleHitMove = makeMove({
      id: 'doppiasberla',
      effectIt: 'Azione Doppia (colpisce fino a 2 volte).',
    });
    const tripleHitMove = makeMove({
      id: 'triplocalcio',
      effectIt: 'Azione Tripla (colpisce fino a 3 volte).',
    });
    const successiveMove = makeMove({
      id: 'furia',
      effectIt: 'Azioni Successive (colpisce fino a 5 volte).',
    });

    const baselineSingle = calculateDamagePool(
      {
        attacker: bareAttacker,
        attackerSpecies: normalSpecies,
        defender,
        defenderSpecies: normalSpecies,
        move: singleHitMove,
        defenseMode: 'videogame',
        actionNumber: 1,
      },
      TYPE_CHART,
    );
    const singleAct1 = calculateDamagePool(
      {
        attacker,
        attackerSpecies: normalSpecies,
        defender,
        defenderSpecies: normalSpecies,
        move: singleHitMove,
        defenseMode: 'videogame',
        actionNumber: 1,
      },
      TYPE_CHART,
    );
    const singleAct2 = calculateDamagePool(
      {
        attacker,
        attackerSpecies: normalSpecies,
        defender,
        defenderSpecies: normalSpecies,
        move: singleHitMove,
        defenseMode: 'videogame',
        actionNumber: 2,
      },
      TYPE_CHART,
    );
    expect(singleAct1.finalDicePool).toBe(baselineSingle.finalDicePool);
    expect(singleAct2.finalDicePool).toBe(baselineSingle.finalDicePool);

    for (const multiMove of [doubleHitMove, tripleHitMove, successiveMove]) {
      const hit1 = rollDamage(
        {
          attacker,
          attackerSpecies: normalSpecies,
          defender,
          defenderSpecies: normalSpecies,
          move: multiMove,
          defenseMode: 'videogame',
          actionNumber: 1,
        },
        TYPE_CHART,
        makeConstantRng(6),
      );
      const hit2 = rollDamage(
        {
          attacker,
          attackerSpecies: normalSpecies,
          defender,
          defenderSpecies: normalSpecies,
          move: multiMove,
          defenseMode: 'videogame',
          actionNumber: 2,
        },
        TYPE_CHART,
        makeConstantRng(6),
      );
      expect(hit1.breakdown.finalDicePool - baselineSingle.finalDicePool).toBe(1);
      expect(hit2.breakdown.finalDicePool - baselineSingle.finalDicePool).toBe(1);
    }
  });

  it('applies Abilcintura flat +1 damage on super-effective hits only (not extra damage dice)', () => {
    const elecMove = makeMove({
      id: 'thundershock',
      nameIt: 'Tuonoshock',
      type: 'Electric',
      category: 'Special',
      damageAttributes: ['special'],
      power: 2,
    });
    const plainAttacker = makePokemon();
    const beltAttacker = makePokemon({ heldItem: 'abilcintura' });
    const waterDef = makePokemon({ instanceId: 'def', speciesId: 'squirtle' });
    const normalDef = makePokemon({ instanceId: 'def2', speciesId: 'eevee' });

    const sePlain = rollDamage(
      {
        attacker: plainAttacker,
        attackerSpecies: normalSpecies,
        defender: waterDef,
        defenderSpecies: waterSpecies,
        move: elecMove,
        defenseMode: 'videogame',
      },
      TYPE_CHART,
      makeConstantRng(5),
    );
    const seBelt = rollDamage(
      {
        attacker: beltAttacker,
        attackerSpecies: normalSpecies,
        defender: waterDef,
        defenderSpecies: waterSpecies,
        move: elecMove,
        defenseMode: 'videogame',
      },
      TYPE_CHART,
      makeConstantRng(5),
    );
    expect(seBelt.breakdown.finalDicePool).toBe(sePlain.breakdown.finalDicePool);
    expect(seBelt.finalDamage).toBe(sePlain.finalDamage + 1);

    const neutralPlain = rollDamage(
      {
        attacker: plainAttacker,
        attackerSpecies: normalSpecies,
        defender: normalDef,
        defenderSpecies: normalSpecies,
        move: elecMove,
        defenseMode: 'videogame',
      },
      TYPE_CHART,
      makeConstantRng(5),
    );
    const neutralBelt = rollDamage(
      {
        attacker: beltAttacker,
        attackerSpecies: normalSpecies,
        defender: normalDef,
        defenderSpecies: normalSpecies,
        move: elecMove,
        defenseMode: 'videogame',
      },
      TYPE_CHART,
      makeConstantRng(5),
    );
    expect(neutralBelt.finalDamage).toBe(neutralPlain.finalDamage);
  });

  it('applies Dado Truccato (+2 Chance Dice) and Affilodente (+1 flinch Chance Die) in rollDamage', () => {
    const defender = makePokemon({ instanceId: 'def' });
    const chanceMove = makeMove({
      chanceEffects: [{ dice: 2, status: 'paralysis', descriptionIt: 'Paralisi' }],
    });

    const loadedRes = rollDamage(
      {
        attacker: makePokemon({ heldItem: 'dado-truccato' }),
        attackerSpecies: normalSpecies,
        defender,
        defenderSpecies: normalSpecies,
        move: chanceMove,
        defenseMode: 'videogame',
      },
      TYPE_CHART,
      makeConstantRng(5),
    );
    expect(loadedRes.chanceResults).toHaveLength(1);
    expect(loadedRes.chanceResults[0]!.roll.dice).toHaveLength(4);

    const razorFangRes = rollDamage(
      {
        attacker: makePokemon({ heldItem: 'affilodente' }),
        attackerSpecies: normalSpecies,
        defender,
        defenderSpecies: normalSpecies,
        move: makeMove({ category: 'Physical' }),
        defenseMode: 'videogame',
      },
      TYPE_CHART,
      makeConstantRng(6),
    );
    expect(razorFangRes.chanceResults).toHaveLength(1);
    expect(razorFangRes.chanceResults[0]!.status).toBe('flinch');
    expect(razorFangRes.chanceResults[0]!.roll.dice).toHaveLength(1);
    expect(razorFangRes.chanceResults[0]!.roll.triggered).toBe(true);

    const razorFangSpecialRes = rollDamage(
      {
        attacker: makePokemon({ heldItem: 'affilodente' }),
        attackerSpecies: normalSpecies,
        defender,
        defenderSpecies: normalSpecies,
        move: makeMove({ category: 'Special', damageAttributes: ['special'] }),
        defenseMode: 'videogame',
      },
      TYPE_CHART,
      makeConstantRng(6),
    );
    expect(razorFangSpecialRes.chanceResults).toHaveLength(0);

    const razorFangSupportRes = rollDamage(
      {
        attacker: makePokemon({ heldItem: 'affilodente' }),
        attackerSpecies: normalSpecies,
        defender,
        defenderSpecies: normalSpecies,
        move: makeMove({ category: 'Support', power: 0 }),
        defenseMode: 'videogame',
      },
      TYPE_CHART,
      makeConstantRng(6),
    );
    expect(razorFangSupportRes.chanceResults).toHaveLength(0);
  });

  it('blocks rough-skin, iron-barbs, and rockyHelmet contact recoil when attacker holds Smorzaurti', () => {
    const contactMove = makeMove({ category: 'Physical', isRanged: false });
    const roughDefender = makePokemon({
      instanceId: 'def-rough',
      abilityId: 'rough-skin',
      heldItem: 'bitorzolelmo',
    });
    const ironBarbsDefender = makePokemon({
      instanceId: 'def-iron',
      abilityId: 'iron-barbs',
    });

    const withoutPads = rollDamage(
      {
        attacker: makePokemon(),
        attackerSpecies: normalSpecies,
        defender: roughDefender,
        defenderSpecies: normalSpecies,
        move: contactMove,
        defenseMode: 'videogame',
      },
      TYPE_CHART,
      makeConstantRng(5),
    );
    expect(withoutPads.contactRecoilToAttacker).toBe(2);

    const withPadsRough = rollDamage(
      {
        attacker: makePokemon({ heldItem: 'smorzaurti' }),
        attackerSpecies: normalSpecies,
        defender: roughDefender,
        defenderSpecies: normalSpecies,
        move: contactMove,
        defenseMode: 'videogame',
      },
      TYPE_CHART,
      makeConstantRng(5),
    );
    expect(withPadsRough.contactRecoilToAttacker ?? 0).toBe(0);
    expect(withPadsRough.contactAbilityNote).toContain('Smorzaurti');

    const withPadsIron = rollDamage(
      {
        attacker: makePokemon({ heldItem: 'smorzaurti' }),
        attackerSpecies: normalSpecies,
        defender: ironBarbsDefender,
        defenderSpecies: normalSpecies,
        move: contactMove,
        defenseMode: 'videogame',
      },
      TYPE_CHART,
      makeConstantRng(5),
    );
    expect(withPadsIron.contactRecoilToAttacker ?? 0).toBe(0);
    expect(withPadsIron.contactAbilityNote).toContain('Smorzaurti');
  });
});

describe('statuses.ts, combatAbilities.ts, and reactive Arena hooks', () => {
  const normalSpecies = makeSpecies({ id: 'eevee', name: 'Eevee', types: ['Normal'] });

  it('blocks opposing stat drops with Ciondolochiaro and respects allowMasterOverride in combatAbilities.ts', () => {
    const target = makePokemon({
      instanceId: 'def',
      nickname: 'Eevee',
      heldItem: 'ciondolochiaro',
    });
    const source = makePokemon({ instanceId: 'atk', nickname: 'Pikachu' });

    const logsBlocked: string[] = [];
    const arenaBlocked = applyStatDeltaMapWithAbilities({
      arena: makeArena(),
      targetSide: 'defender',
      targetPokemon: target,
      sourcePokemon: source,
      changes: { defense: -1 },
      isSelfInflicted: false,
      logs: logsBlocked,
    });
    expect(arenaBlocked.defenderModifiers.defense ?? 0).toBe(0);
    expect(logsBlocked.some((l) => l.includes('Ciondolochiaro'))).toBe(true);

    // Self-inflicted stat drop still applies
    const logsSelf: string[] = [];
    const arenaSelf = applyStatDeltaMapWithAbilities({
      arena: makeArena(),
      targetSide: 'defender',
      targetPokemon: target,
      sourcePokemon: target,
      changes: { defense: -1 },
      isSelfInflicted: true,
      logs: logsSelf,
    });
    expect(arenaSelf.defenderModifiers.defense).toBe(-1);

    // Master override bypasses Ciondolochiaro
    const logsOverride: string[] = [];
    const arenaOverride = applyStatDeltaMapWithAbilities({
      arena: makeArena(),
      targetSide: 'defender',
      targetPokemon: target,
      sourcePokemon: source,
      changes: { defense: -1 },
      isSelfInflicted: false,
      allowMasterOverride: true,
      logs: logsOverride,
    });
    expect(arenaOverride.defenderModifiers.defense).toBe(-1);
    expect(logsOverride.some((l) => l.includes('Override Master'))).toBe(true);
    expect(checkClearAmuletStatDropBlock(target, { masterOverride: true }).blocked).toBe(
      false,
    );
  });

  it('reflects infatuation via Destincomune in inflictStatus and Cute Charm contact', () => {
    const defender = makePokemon({
      instanceId: 'def',
      nickname: 'Clefairy',
      heldItem: 'destincomune',
    });
    const attacker = makePokemon({ instanceId: 'atk', nickname: 'Pikachu' });

    const infRes = inflictStatus(defender, normalSpecies, 'infatuation', {
      sourcePokemon: attacker,
    });
    expect(infRes.applied).toBe(true);
    expect(infRes.reflectedInfatuation).toBe(true);
    expect(infRes.reflectedInfatuationLogIt).toContain('Destincomune');
    expect(checkDestinyKnotReflection(defender, attacker).reflected).toBe(true);

    const cuteCharmDef = makePokemon({
      instanceId: 'cc-def',
      nickname: 'Clefairy',
      abilityId: 'incantevole',
    });
    const knotAttacker = makePokemon({
      instanceId: 'knot-atk',
      nickname: 'Pikachu',
      heldItem: 'destincomune',
    });
    const contactRes = resolveContactStatusAbilities({
      attacker: knotAttacker,
      defender: cuteCharmDef,
      move: makeMove({ category: 'Physical', isRanged: false }),
      rng: makeConstantRng(6),
    });
    expect(contactRes.attackerStatus).toBe('infatuation');
    expect(contactRes.defenderStatus).toBe('infatuation');
    expect(contactRes.logs.some((l) => l.includes('Destincomune'))).toBe(true);
  });

  it('transfers Vischiopunta on melee contact and preserves updatedAttacker/updatedDefender state', () => {
    const unarmedAttacker = makePokemon({ instanceId: 'atk', heldItem: undefined });
    const barbDefender = makePokemon({
      instanceId: 'def',
      nickname: 'Ferroseed',
      heldItem: 'vischiopunta',
    });
    const contactMove = makeMove({ category: 'Physical', isRanged: false });

    const res = resolveContactStatusAbilities({
      attacker: unarmedAttacker,
      defender: barbDefender,
      move: contactMove,
    });
    expect(res.stickyBarbTransferred).toBe(true);
    expect(res.updatedAttacker?.heldItem).toBe('vischiopunta');
    expect(res.updatedDefender?.heldItem).toBeUndefined();

    // Smorzaurti blocks Vischiopunta transfer
    const padsRes = resolveContactStatusAbilities({
      attacker: makePokemon({ instanceId: 'atk2', heldItem: 'smorzaurti' }),
      defender: barbDefender,
      move: contactMove,
    });
    expect(padsRes.stickyBarbTransferred).toBeUndefined();
    expect(padsRes.contactSuppressedByProtectivePads).toBe(true);
  });

  it('triggers Spray Gola on sound moves and suppresses berries under Agitazione with Master override', () => {
    const singer = makePokemon({ heldItem: 'spray-gola' });
    const sprayRes = tryTriggerThroatSpray(
      singer,
      { isSound: true, nameIt: 'Granvoce' },
      { special: 0 },
    );
    expect(sprayRes.triggered).toBe(true);
    expect(sprayRes.updatedModifiers.special).toBe(1);
    expect(sprayRes.updatedPokemon.heldItem).toBeUndefined();

    const hurtMon = makePokemon({ currentHp: 2, heldItem: 'baccacedro' });
    const unnerveFoe = makePokemon({
      instanceId: 'foe',
      nickname: 'Tyranitar',
      abilityId: 'agitazione',
      currentHp: 6,
    });
    expect(isBerrySuppressedByUnnerve([unnerveFoe]).suppressed).toBe(true);

    const blocked = tryTriggerHeldBerry(
      hurtMon,
      normalSpecies,
      'videogame',
      undefined,
      { opposingPokemon: [unnerveFoe] },
    );
    expect(blocked.triggered).toBe(false);
    expect(blocked.suppressedByAbility).toBe('Agitazione');

    const overridden = tryTriggerHeldBerry(
      hurtMon,
      normalSpecies,
      'videogame',
      undefined,
      { opposingPokemon: [unnerveFoe], masterOverride: true },
    );
    expect(overridden.triggered).toBe(true);
    expect(overridden.consumedItemId).toBe('baccacedro');
  });

  it('tracks Cartelrosso and Pulsantefuga once per round without deleting heldItem and respects masterOverride', () => {
    const redCardDef = makePokemon({ heldItem: 'cartelrosso' });
    const r1First = tryTriggerReactiveSwitchItem(redCardDef, 2, { round: 1 });
    expect(r1First.triggered).toBe(true);
    expect(r1First.switchTarget).toBe('attacker');
    expect(r1First.updatedDefender.heldItem).toBe('cartelrosso');

    const r1Second = tryTriggerReactiveSwitchItem(r1First.updatedDefender, 2, {
      round: 1,
    });
    expect(r1Second.triggered).toBe(false);

    const r2First = tryTriggerReactiveSwitchItem(r1First.updatedDefender, 2, {
      round: 2,
    });
    expect(r2First.triggered).toBe(true);
    expect(r2First.updatedDefender.heldItem).toBe('cartelrosso');

    const overridden = tryTriggerReactiveSwitchItem(redCardDef, 2, {
      round: 3,
      masterOverride: true,
    });
    expect(overridden.triggered).toBe(false);
  });

  it('enforces 3 PS/Round cap and next-day heal lock on auto-consumed Baccarancia and Baccacedro with Master override', () => {
    const tankSpecies = makeSpecies({ baseHp: 6 }); // maxHp = 6 + vitality(2) = 8

    // 1. Next-day heal lock blocks Baccarancia without consuming it
    const lockedMon = makePokemon({
      currentHp: 3,
      heldItem: 'baccarancia',
      healLockedUntilNextDay: true,
    });
    const lockedRes = tryTriggerHeldBerry(lockedMon, tankSpecies, 'videogame');
    expect(lockedRes.triggered).toBe(false);
    expect(lockedRes.consumedItemId).toBeNull();
    expect(lockedRes.blockedByHealRule).toBe('next_day_heal_lock');
    expect(lockedRes.updatedPokemon.heldItem).toBe('baccarancia');
    expect(lockedRes.updatedPokemon.currentHp).toBe(3);
    expect(lockedRes.logText).toContain('non consumata');
    expect(lockedRes.logText).toContain('Override Master');

    // 2. 0 PS remaining round budget blocks Baccacedro without consuming it
    const cappedZeroMon = makePokemon({
      currentHp: 3,
      heldItem: 'baccacedro',
      lethalDamage: 1,
      battleHpHealedThisRound: 3,
    });
    const cappedZeroRes = tryTriggerHeldBerry(
      cappedZeroMon,
      tankSpecies,
      'videogame',
    );
    expect(cappedZeroRes.triggered).toBe(false);
    expect(cappedZeroRes.consumedItemId).toBeNull();
    expect(cappedZeroRes.blockedByHealRule).toBe('battle_heal_round_cap');
    expect(cappedZeroRes.updatedPokemon.heldItem).toBe('baccacedro');
    expect(cappedZeroRes.updatedPokemon.currentHp).toBe(3);
    expect(cappedZeroRes.updatedPokemon.lethalDamage).toBe(1);
    expect(cappedZeroRes.logText).toContain('non consumata');
    expect(cappedZeroRes.logText).toContain('3 PS/Round');

    // 3. Partial remaining round budget caps Baccacedro HP heal to 1 PS, updates tracker to 3, and still cures 1 lethal damage
    const partialMon = makePokemon({
      currentHp: 3,
      heldItem: 'baccacedro',
      lethalDamage: 1,
      battleHpHealedThisRound: 2,
    });
    const partialRes = tryTriggerHeldBerry(partialMon, tankSpecies, 'videogame');
    expect(partialRes.triggered).toBe(true);
    expect(partialRes.consumedItemId).toBe('baccacedro');
    expect(partialRes.updatedPokemon.heldItem).toBeUndefined();
    expect(partialRes.updatedPokemon.currentHp).toBe(4);
    expect(partialRes.updatedPokemon.battleHpHealedThisRound).toBe(3);
    expect(partialRes.updatedPokemon.lethalDamage).toBe(0);
    expect(partialRes.logText).toContain('+1 PS');
    expect(partialRes.logText).toContain('Danno Letale');
    expect(partialRes.logText).toContain('Limite cura in lotta');

    // 4. Master override bypasses both heal lock and round cap, applying full heal + lethal cure + override notice
    const overrideMon = makePokemon({
      currentHp: 2,
      heldItem: 'baccacedro',
      lethalDamage: 1,
      healLockedUntilNextDay: true,
      battleHpHealedThisRound: 3,
    });
    const overrideRes = tryTriggerHeldBerry(
      overrideMon,
      tankSpecies,
      'videogame',
      undefined,
      { masterOverride: true },
    );
    expect(overrideRes.triggered).toBe(true);
    expect(overrideRes.consumedItemId).toBe('baccacedro');
    expect(overrideRes.updatedPokemon.heldItem).toBeUndefined();
    expect(overrideRes.updatedPokemon.currentHp).toBe(5);
    expect(overrideRes.updatedPokemon.battleHpHealedThisRound).toBe(6);
    expect(overrideRes.updatedPokemon.lethalDamage).toBe(0);
    expect(overrideRes.logText).toContain('+3 PS');
    expect(overrideRes.logText).toContain('Override Master');

    // 5. resolveMultiHitAttack surfaces soft berry warnings and forwards masterOverride
    const multiMove = makeMove({
      id: 'doppiasberla',
      effectIt: 'Azione Doppia (colpisce fino a 2 volte).',
      power: 1,
    });
    const attacker = makePokemon({ instanceId: 'atk', nickname: 'Attacker' });
    const cappedDefender = makePokemon({
      instanceId: 'def',
      nickname: 'Defender',
      currentHp: 5,
      heldItem: 'baccarancia',
      battleHpHealedThisRound: 3,
    });
    const blockedLoop = resolveMultiHitAttack(
      {
        attacker,
        attackerSpecies: normalSpecies,
        defender: cappedDefender,
        move: multiMove,
        actionNumber: 1,
        defenseMode: 'videogame',
      },
      {
        attacker,
        attackerSpecies: normalSpecies,
        defender: cappedDefender,
        defenderSpecies: tankSpecies,
        move: multiMove,
        defenseMode: 'videogame',
      },
      1,
      TYPE_CHART,
      makeConstantRng(5),
    );
    expect(blockedLoop.updatedDefender?.heldItem).toBe('baccarancia');
    expect(blockedLoop.perHitLogs.join(' ')).toContain('non consumata');

    const overrideLoop = resolveMultiHitAttack(
      {
        attacker,
        attackerSpecies: normalSpecies,
        defender: cappedDefender,
        move: multiMove,
        actionNumber: 1,
        defenseMode: 'videogame',
        masterOverride: true,
      },
      {
        attacker,
        attackerSpecies: normalSpecies,
        defender: cappedDefender,
        defenderSpecies: tankSpecies,
        move: multiMove,
        defenseMode: 'videogame',
        masterOverride: true,
      },
      1,
      TYPE_CHART,
      makeConstantRng(5),
    );
    expect(overrideLoop.updatedDefender?.heldItem).toBeUndefined();
    expect(overrideLoop.updatedDefender?.battleHpHealedThisRound).toBe(4);
    expect(overrideLoop.perHitLogs.join(' ')).toContain('Override Master');
  });
});
