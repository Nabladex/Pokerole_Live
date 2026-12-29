import { describe, expect, it } from 'vitest';
import type {
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../types';
import {
  calculateAccuracyPool,
  calculateDamagePool,
  getTypeEffectiveness,
  resolvePostMoveEffects,
  resolveReaction,
  rollDamage,
} from './combat';

const fsSpecifier: string = 'node:fs';
const fsModule = (await import(/* @vite-ignore */ fsSpecifier)) as {
  readFileSync: (path: URL, encoding: 'utf8') => string;
};

const allMoves = JSON.parse(
  fsModule.readFileSync(
    new URL('../../public/data/moves.json', import.meta.url),
    'utf8',
  ),
) as MoveData[];
const movesById = new Map<string, MoveData>(allMoves.map((m) => [m.id, m]));

const typeChart = JSON.parse(
  fsModule.readFileSync(
    new URL('../../public/data/typeChart.json', import.meta.url),
    'utf8',
  ),
) as TypeChart;

const allItems = JSON.parse(
  fsModule.readFileSync(
    new URL('../../public/data/items.json', import.meta.url),
    'utf8',
  ),
) as ItemData[];
const itemsMap: Record<string, ItemData> = Object.fromEntries(
  allItems.map((item) => [item.id, item]),
);

function getMove(id: string): MoveData {
  const m = movesById.get(id);
  if (!m) throw new Error(`Missing move in public/data/moves.json: ${id}`);
  return m;
}

function makeSpecies(id: string, types: PokemonSpecies['types']): PokemonSpecies {
  return {
    id,
    dexNumber: 1,
    name: id,
    nameIt: id,
    types,
    baseHp: 5,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['pressure'],
    recommendedRank: 'starter',
    moves: [],
  } as unknown as PokemonSpecies;
}

function makePokemon(
  instanceId: string,
  nickname: string,
  overrides?: Partial<PokemonInstance>,
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'test',
    nickname,
    rank: 'starter',
    abilityId: 'pressure',
    nature: 'Docile',
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 3,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: { brawl: 2, channel: 2, evasion: 2, clash: 2 },
    currentHp: 10,
    currentWill: 4,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: [],
    statuses: [],
    ...overrides,
  };
}

const alwaysSixRng = () => 0.99;

describe('rollDamage plural statChanges propagation [p. 472, 488, 522, 529, 532]', () => {
  const atkSpecies = makeSpecies('atk', ['Normal']);
  const defSpecies = makeSpecies('def', ['Grass']);

  it.each([
    ['forzantica', 1, 5],
    ['funestovento', 1, 5],
    ['ventargenteo', 1, 5],
    ['barrierassalto', 1, 2],
    ['tempesta-zefirea', 2, 5],
  ] as const)(
    'propagates plural statChanges into chanceResults for %s',
    (moveId, expectedEffects, firstEffectStatCount) => {
      const move = getMove(moveId);
      const attacker = makePokemon('atk', 'Attaccante');
      const defender = makePokemon('def', 'Difensore');
      const rolled = rollDamage(
        {
          attacker,
          attackerSpecies: atkSpecies,
          defender,
          defenderSpecies: defSpecies,
          move,
          defenseMode: 'videogame',
        },
        typeChart,
        alwaysSixRng,
      );

      expect(rolled.chanceResults).toHaveLength(expectedEffects);
      expect(rolled.chanceResults[0]?.statChanges).toHaveLength(
        firstEffectStatCount,
      );
      if (moveId === 'tempesta-zefirea') {
        expect(rolled.chanceResults[1]?.statChanges).toEqual([
          { target: 'foe', stat: 'spDefense', delta: -2 },
          { target: 'foe', stat: 'defense', delta: -2 },
        ]);
      }
    },
  );
});

describe('weather accuracy & Inevitabile rules for tuono, tifone, and bora [p. 479, 493, 543]', () => {
  const atkSpecies = makeSpecies('atk', ['Electric']);
  const defSpecies = makeSpecies('def', ['Normal']);

  it('adjusts lowAccuracy for tuono and tifone across clear, rain, heavy-rain, sunny, harsh-sunlight, and weather negation', () => {
    const attacker = makePokemon('atk', 'Zapdos');
    const defender = makePokemon('def', 'Snorlax');
    const airLockDef = makePokemon('def-al', 'Rayquaza', {
      abilityId: 'air-lock',
    });

    for (const moveId of ['tuono', 'tifone'] as const) {
      const move = getMove(moveId);
      expect(
        calculateAccuracyPool({
          attacker,
          attackerSpecies: atkSpecies,
          defender,
          move,
          actionNumber: 1,
          defenseMode: 'videogame',
          weather: 'none',
        }).lowAccuracyPenalty,
      ).toBe(2);
      expect(
        calculateAccuracyPool({
          attacker,
          attackerSpecies: atkSpecies,
          defender,
          move,
          actionNumber: 1,
          defenseMode: 'videogame',
          weather: 'rain',
        }).lowAccuracyPenalty,
      ).toBe(0);
      expect(
        calculateAccuracyPool({
          attacker,
          attackerSpecies: atkSpecies,
          defender,
          move,
          actionNumber: 1,
          defenseMode: 'videogame',
          weather: 'heavy-rain',
        }).lowAccuracyPenalty,
      ).toBe(0);
      expect(
        calculateAccuracyPool({
          attacker,
          attackerSpecies: atkSpecies,
          defender,
          move,
          actionNumber: 1,
          defenseMode: 'videogame',
          weather: 'sunny',
        }).lowAccuracyPenalty,
      ).toBe(4);
      expect(
        calculateAccuracyPool({
          attacker,
          attackerSpecies: atkSpecies,
          defender,
          move,
          actionNumber: 1,
          defenseMode: 'videogame',
          weather: 'harsh-sunlight',
        }).lowAccuracyPenalty,
      ).toBe(4);
      // Weather negation (Air Lock) restores static lowAccuracy 2
      expect(
        calculateAccuracyPool({
          attacker,
          attackerSpecies: atkSpecies,
          defender: airLockDef,
          move,
          actionNumber: 1,
          defenseMode: 'videogame',
          weather: 'rain',
          activePokemon: [attacker, airLockDef],
        }).lowAccuracyPenalty,
      ).toBe(2);
      expect(
        calculateAccuracyPool({
          attacker,
          attackerSpecies: atkSpecies,
          defender: airLockDef,
          move,
          actionNumber: 1,
          defenseMode: 'videogame',
          weather: 'harsh-sunlight',
          activePokemon: [attacker, airLockDef],
        }).lowAccuracyPenalty,
      ).toBe(2);
    }
  });

  it('feeds weather-adjusted lowAccuracy into compound-eyes and Zoomlente', () => {
    const tuono = getMove('tuono');
    const compoundAttacker = makePokemon('atk-ce', 'Galvantula', {
      abilityId: 'compound-eyes',
    });
    const zoomAttacker = makePokemon('atk-zl', 'Pikachu', {
      heldItem: 'zoomlente',
    });
    const defender = makePokemon('def', 'Snorlax');

    // Compound Eyes grants +2 dice when effective lowAccuracy > 0 (clear / sunny), 0 in rain (lowAccuracy = 0)
    const ceClear = calculateAccuracyPool({
      attacker: compoundAttacker,
      attackerSpecies: atkSpecies,
      defender,
      move: tuono,
      actionNumber: 1,
      defenseMode: 'videogame',
      weather: 'none',
    });
    const ceRain = calculateAccuracyPool({
      attacker: compoundAttacker,
      attackerSpecies: atkSpecies,
      defender,
      move: tuono,
      actionNumber: 1,
      defenseMode: 'videogame',
      weather: 'rain',
    });
    expect(ceClear.dicePool - ceRain.dicePool).toBe(2);
    expect(ceRain.lowAccuracyPenalty).toBe(0);

    // Zoomlente reduces effective lowAccuracy by 2 (4 -> 2 in sunny, 0 -> 0 in rain)
    const zlSunny = calculateAccuracyPool({
      attacker: zoomAttacker,
      attackerSpecies: atkSpecies,
      defender,
      move: tuono,
      actionNumber: 1,
      defenseMode: 'videogame',
      weather: 'sunny',
      itemsMap,
    });
    expect(zlSunny.zoomLensReduction).toBe(2);
    expect(zlSunny.lowAccuracyPenalty).toBe(2);

    const zlRain = calculateAccuracyPool({
      attacker: zoomAttacker,
      attackerSpecies: atkSpecies,
      defender,
      move: tuono,
      actionNumber: 1,
      defenseMode: 'videogame',
      weather: 'rain',
      itemsMap,
    });
    expect(zlRain.zoomLensReduction).toBeUndefined();
    expect(zlRain.lowAccuracyPenalty).toBe(0);
  });

  it('applies bora weather accuracy and Inevitabile Evasion blocking + Master override in hail and snow', () => {
    const bora = getMove('bora');
    const attacker = makePokemon('atk', 'Articuno');
    const defender = makePokemon('def', 'Pidgeot');
    const airLockDef = makePokemon('def-al', 'Rayquaza', {
      abilityId: 'air-lock',
    });

    expect(
      calculateAccuracyPool({
        attacker,
        attackerSpecies: atkSpecies,
        defender,
        move: bora,
        actionNumber: 1,
        defenseMode: 'videogame',
        weather: 'sunny',
      }).lowAccuracyPenalty,
    ).toBe(4);
    expect(
      calculateAccuracyPool({
        attacker,
        attackerSpecies: atkSpecies,
        defender,
        move: bora,
        actionNumber: 1,
        defenseMode: 'videogame',
        weather: 'hail',
      }).lowAccuracyPenalty,
    ).toBe(0);
    expect(
      calculateAccuracyPool({
        attacker,
        attackerSpecies: atkSpecies,
        defender,
        move: bora,
        actionNumber: 1,
        defenseMode: 'videogame',
        weather: 'snow',
      }).lowAccuracyPenalty,
    ).toBe(0);

    // Evasion blocked in Hail and Snow
    for (const weather of ['hail', 'snow'] as const) {
      const blocked = resolveReaction(
        'evasion',
        defender,
        defSpecies,
        atkSpecies,
        2,
        bora,
        'videogame',
        typeChart,
        { attacker, weather },
        alwaysSixRng,
      );
      expect(blocked.allowed).toBe(false);
      expect(blocked.blockedReason).toContain('Inevitabile');

      // Master override allows Evasion with Italian warning
      const overridden = resolveReaction(
        'evasion',
        defender,
        defSpecies,
        atkSpecies,
        2,
        bora,
        'videogame',
        typeChart,
        { attacker, weather, masterOverride: true },
        alwaysSixRng,
      );
      expect(overridden.allowed).toBe(true);
      expect(overridden.warningIt).toContain('Override Master');
      expect(overridden.warningIt).toContain('Bora');
    }

    // Evasion allowed in clear weather or when weather is negated by Air Lock
    const clearEvasion = resolveReaction(
      'evasion',
      defender,
      defSpecies,
      atkSpecies,
      2,
      bora,
      'videogame',
      typeChart,
      { attacker, weather: 'none' },
      alwaysSixRng,
    );
    expect(clearEvasion.allowed).toBe(true);

    const negatedEvasion = resolveReaction(
      'evasion',
      airLockDef,
      defSpecies,
      atkSpecies,
      2,
      bora,
      'videogame',
      typeChart,
      { attacker, weather: 'hail', activePokemon: [attacker, airLockDef] },
      alwaysSixRng,
    );
    expect(negatedEvasion.allowed).toBe(true);
  });
});

describe('liofilizzazione and 5 immunity-bypass moves [p. 456, 463, 494, 533, 536, 537]', () => {
  const atkSpecies = makeSpecies('atk', ['Ice']);

  it('computes Water super-effectiveness for liofilizzazione on pure and dual-type targets in damage and Clash', () => {
    const freezeDry = getMove('liofilizzazione');
    const attacker = makePokemon('atk', 'Lapras');

    expect(
      getTypeEffectiveness('Ice', ['Water'], typeChart, undefined, undefined, undefined, undefined, undefined, {
        move: freezeDry,
      }).modifier,
    ).toBe(1);
    expect(
      getTypeEffectiveness('Ice', ['Water', 'Flying'], typeChart, undefined, undefined, undefined, undefined, undefined, {
        move: freezeDry,
      }).modifier,
    ).toBe(2);
    expect(
      getTypeEffectiveness('Ice', ['Water', 'Flying'], typeChart, undefined, undefined, 'strong-winds', undefined, undefined, {
        move: freezeDry,
      }).modifier,
    ).toBe(1);
    expect(
      getTypeEffectiveness('Ice', ['Water', 'Fire'], typeChart, undefined, undefined, undefined, undefined, undefined, {
        move: freezeDry,
      }).modifier,
    ).toBe(0);
    expect(
      getTypeEffectiveness('Ice', ['Water', 'Ice'], typeChart, undefined, undefined, undefined, undefined, undefined, {
        move: freezeDry,
      }).modifier,
    ).toBe(0);
    expect(
      getTypeEffectiveness('Ice', ['Water', 'Ground'], typeChart, undefined, undefined, undefined, undefined, undefined, {
        move: freezeDry,
      }).modifier,
    ).toBe(2);

    // Wired in calculateDamagePool
    const waterSpecies = makeSpecies('vaporeon', ['Water']);
    const defender = makePokemon('def', 'Vaporeon');
    const breakdown = calculateDamagePool(
      {
        attacker,
        attackerSpecies: atkSpecies,
        defender,
        defenderSpecies: waterSpecies,
        move: freezeDry,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(breakdown.typeEffectiveness.modifier).toBe(1);

    // Wired in Clash damage (1 + modifier = 2)
    const clashRes = resolveReaction(
      'clash',
      defender,
      waterSpecies,
      atkSpecies,
      1,
      freezeDry,
      'videogame',
      typeChart,
      { attacker },
      alwaysSixRng,
    );
    expect(clashRes.succeeded).toBe(true);
    expect(clashRes.clashDamageToDefender).toBe(2);
  });

  it('bypasses Water-absorbing abilities on primopulsar while keeping normal effectiveness', () => {
    const primopulsar = getMove('primopulsar');
    const attacker = makePokemon('atk', 'Kyogre');

    for (const ab of ['water-absorb', 'storm-drain', 'dry-skin'] as const) {
      const fireDef = makePokemon('def-fire', 'Volcanion', { abilityId: ab });
      const fireBreakdown = calculateDamagePool(
        {
          attacker,
          attackerSpecies: makeSpecies('kyogre', ['Water']),
          defender: fireDef,
          defenderSpecies: makeSpecies('fire-mon', ['Fire']),
          move: primopulsar,
          defenseMode: 'videogame',
        },
        typeChart,
      );
      expect(fireBreakdown.immune).toBe(false);
      expect(fireBreakdown.typeEffectiveness.modifier).toBe(1);

      const grassDef = makePokemon('def-grass', 'Cacturne', { abilityId: ab });
      const grassBreakdown = calculateDamagePool(
        {
          attacker,
          attackerSpecies: makeSpecies('kyogre', ['Water']),
          defender: grassDef,
          defenderSpecies: makeSpecies('grass-mon', ['Grass']),
          move: primopulsar,
          defenseMode: 'videogame',
        },
        typeChart,
      );
      expect(grassBreakdown.immune).toBe(false);
      expect(grassBreakdown.typeEffectiveness.modifier).toBe(-1);
    }
  });

  it('bypasses Flying, Levitate, and Air Balloon on spade-telluriche while keeping normal effectiveness', () => {
    const spade = getMove('spade-telluriche');
    const attacker = makePokemon('atk', 'Groudon');
    const groudonSpecies = makeSpecies('groudon', ['Ground']);

    const flyingFire = calculateDamagePool(
      {
        attacker,
        attackerSpecies: groudonSpecies,
        defender: makePokemon('def-ff', 'Charizard'),
        defenderSpecies: makeSpecies('charizard', ['Fire', 'Flying']),
        move: spade,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(flyingFire.immune).toBe(false);
    expect(flyingFire.typeEffectiveness.modifier).toBe(1);

    const levitateSteel = calculateDamagePool(
      {
        attacker,
        attackerSpecies: groudonSpecies,
        defender: makePokemon('def-lev', 'Bronzong', { abilityId: 'levitate' }),
        defenderSpecies: makeSpecies('bronzong', ['Steel']),
        move: spade,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(levitateSteel.immune).toBe(false);
    expect(levitateSteel.typeEffectiveness.modifier).toBe(1);

    const balloonGrass = calculateDamagePool(
      {
        attacker,
        attackerSpecies: groudonSpecies,
        defender: makePokemon('def-bal', 'Tangela', { heldItem: 'palloncino' }),
        defenderSpecies: makeSpecies('tangela', ['Grass']),
        move: spade,
        defenseMode: 'videogame',
        itemsMap,
      },
      typeChart,
    );
    expect(balloonGrass.immune).toBe(false);
    expect(balloonGrass.typeEffectiveness.modifier).toBe(-1);
  });

  it('bypasses Ground immunities on mille-frecce and enables follow-up Ground moves via groundImmunityRemoved', () => {
    const milleFrecce = getMove('mille-frecce');
    const earthquake: MoveData = {
      id: 'terremoto',
      name: 'Earthquake',
      nameIt: 'Terremoto',
      type: 'Ground',
      category: 'Physical',
      power: 4,
      accuracyAttributes: ['strength'],
      accuracySkills: ['brawl'],
      target: 'area',
      effectIt: '',
    };
    const attacker = makePokemon('atk', 'Zygarde');
    const zygardeSpecies = makeSpecies('zygarde', ['Ground', 'Dragon']);
    const flyingSpecies = makeSpecies('pidgeot', ['Normal', 'Flying']);

    // Legacy defender without groundImmunityRemoved is immune to Earthquake
    const legacyDefender = JSON.parse(
      JSON.stringify(makePokemon('def-legacy', 'Pidgeot')),
    ) as PokemonInstance;
    expect(legacyDefender.groundImmunityRemoved).toBeUndefined();
    const eqBefore = calculateDamagePool(
      {
        attacker,
        attackerSpecies: zygardeSpecies,
        defender: legacyDefender,
        defenderSpecies: flyingSpecies,
        move: earthquake,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(eqBefore.immune).toBe(true);

    // Mille Frecce hits immediately and emits removeDefenderGroundImmunity post-move
    const mfBreakdown = calculateDamagePool(
      {
        attacker,
        attackerSpecies: zygardeSpecies,
        defender: legacyDefender,
        defenderSpecies: flyingSpecies,
        move: milleFrecce,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(mfBreakdown.immune).toBe(false);
    expect(mfBreakdown.typeEffectiveness.modifier).toBe(0);

    const post = resolvePostMoveEffects({
      move: milleFrecce,
      attacker,
      defender: legacyDefender,
      damageDealt: 3,
      attackerMaxHp: 10,
    });
    expect(post.removeDefenderGroundImmunity).toBe(true);

    // Once marked with groundImmunityRemoved: true, follow-up Ground moves hit Flying, Levitate, and Air Balloon
    const groundedDefender: PokemonInstance = {
      ...legacyDefender,
      abilityId: 'levitate',
      heldItem: 'palloncino',
      groundImmunityRemoved: true,
    };
    const eqAfter = calculateDamagePool(
      {
        attacker,
        attackerSpecies: zygardeSpecies,
        defender: groundedDefender,
        defenderSpecies: flyingSpecies,
        move: earthquake,
        defenseMode: 'videogame',
        itemsMap,
      },
      typeChart,
    );
    expect(eqAfter.immune).toBe(false);
    expect(eqAfter.typeEffectiveness.modifier).toBe(0);
  });

  it('bypasses type immunities, defensive abilities, shields, screens, and weather blocks on astrocarica and raggio-dombra while keeping normal effectiveness', () => {
    const astrocarica = getMove('astrocarica');
    const raggioDombra = getMove('raggio-dombra');
    const attacker = makePokemon('atk', 'Solgaleo', {
      attributes: {
        strength: 4,
        dexterity: 3,
        vitality: 3,
        special: 4,
        insight: 3,
      },
    });
    const solgaleoSpecies = makeSpecies('solgaleo', ['Psychic', 'Steel']);
    const lunalaSpecies = makeSpecies('lunala', ['Psychic', 'Ghost']);

    // Raggio d'Ombra ignores Normal's Ghost immunity -> neutral (0), and ignores Wonder Guard + Light Screen + Shield
    const normalWonderDef = makePokemon('def-nw', 'Shedinja', {
      abilityId: 'magidifesa',
    });
    const raggioVsNormal = calculateDamagePool(
      {
        attacker,
        attackerSpecies: lunalaSpecies,
        defender: normalWonderDef,
        defenderSpecies: makeSpecies('normal', ['Normal']),
        move: raggioDombra,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(raggioVsNormal.immune).toBe(false);
    expect(raggioVsNormal.typeEffectiveness.modifier).toBe(0);

    // Normal non-immune effectiveness preserved: Ghost vs Psychic (+1), Ghost vs Dark (-1)
    const raggioVsPsychic = calculateDamagePool(
      {
        attacker,
        attackerSpecies: lunalaSpecies,
        defender: makePokemon('def-psy', 'Mewtwo', { abilityId: 'prism-armor' }),
        defenderSpecies: makeSpecies('mewtwo', ['Psychic']),
        move: raggioDombra,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(raggioVsPsychic.typeEffectiveness.modifier).toBe(1);

    const raggioVsDark = calculateDamagePool(
      {
        attacker,
        attackerSpecies: lunalaSpecies,
        defender: makePokemon('def-dark', 'Umbreon'),
        defenderSpecies: makeSpecies('umbreon', ['Dark']),
        move: raggioDombra,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(raggioVsDark.typeEffectiveness.modifier).toBe(-1);

    // Astrocarica ignores Prism Armor, Reflect, and Shield reduction on Steel vs Rock (+1)
    const rockPrismDef = makePokemon('def-rock', 'Necrozma', {
      abilityId: 'prism-armor',
    });
    const astroRollWithDefenses = rollDamage(
      {
        attacker,
        attackerSpecies: solgaleoSpecies,
        defender: rockPrismDef,
        defenderSpecies: makeSpecies('rock', ['Rock']),
        move: astrocarica,
        defenseMode: 'videogame',
        defenderScreens: ['reflect', 'aurora-veil'],
        shieldReduction: 3,
      },
      typeChart,
      alwaysSixRng,
    );
    const astroRollPlain = rollDamage(
      {
        attacker,
        attackerSpecies: solgaleoSpecies,
        defender: makePokemon('def-rock-plain', 'Regirock'),
        defenderSpecies: makeSpecies('rock', ['Rock']),
        move: astrocarica,
        defenseMode: 'videogame',
      },
      typeChart,
      alwaysSixRng,
    );
    expect(astroRollWithDefenses.breakdown.typeEffectiveness.modifier).toBe(1);
    expect(astroRollWithDefenses.finalDamage).toBe(astroRollPlain.finalDamage);

    // Existing sonicboom / malcomune fixed-damage ignoreAllImmunities remains intact
    const sonicboom = getMove('sonicboom');
    const sbVsGhost = calculateDamagePool(
      {
        attacker,
        attackerSpecies: solgaleoSpecies,
        defender: makePokemon('def-ghost', 'Gengar'),
        defenderSpecies: makeSpecies('gengar', ['Ghost']),
        move: sonicboom,
        defenseMode: 'videogame',
      },
      typeChart,
    );
    expect(sbVsGhost.immune).toBe(false);
    expect(sbVsGhost.ignoreAllImmunities).toBe(true);
    expect(sbVsGhost.fixedDamage).toBe(1);
  });
});
