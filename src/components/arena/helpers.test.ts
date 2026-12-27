import { describe, expect, it } from 'vitest';
import typeChartData from '../../../public/data/typeChart.json';
import {
  activateMegaEvolution,
  applyDamageToPokemon,
  calculateAccuracyPool,
  calculateDerivedStats,
  createEmptyBattlefield,
  createEmptyTransformation,
  normalizeTrainer,
  processEndOfRoundStatuses,
  resolveReaction,
  revertMegaEvolution,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import type {
  AbilityData,
  ActiveTransformation,
  BattlefieldState,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';
import {
  buildAccuracyInput,
  buildCombatantTransformPatch,
  buildDamageApplicationOptions,
  buildReactionOptions,
  clampDynamaxHpForMega,
  resolveAbilityNameIt,
  resolveCombatantTailwindActive,
  resolveCombatantTransform,
} from './helpers';

const TYPE_CHART = typeChartData as TypeChart;

function makeSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'test-species',
    dexNumber: 25,
    name: 'Testmon',
    types: ['Normal'],
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['static'],
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 0.4,
    weightKg: 6,
    descriptionIt: '',
    learnset: [],
    ...overrides,
  };
}

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'test-species',
    nickname: 'Pikachu',
    rank: 'starter',
    abilityId: 'static',
    nature: 'Audace',
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 2,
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
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    currentHp: 7,
    currentWill: 4,
    statuses: [],
    knownMoveIds: ['tackle'],
    loyalty: 2,
    happiness: 2,
    trainingPoints: 0,
    ...overrides,
  };
}

function makeMove(overrides: Partial<MoveData> = {}): MoveData {
  return {
    id: 'tackle',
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

const deterministicSixes = () => 0.99;

describe('Arena combat context builders (helpers.ts)', () => {
  it('resolveCombatantTransform prioritizes transformsByRefId and falls back to primary attacker/defender transforms', () => {
    const gmax: ActiveTransformation = { kind: 'gigamax', roundsRemaining: 3 };
    const tera: ActiveTransformation = {
      kind: 'terastallize',
      teraType: 'Fire',
    };
    const mega: ActiveTransformation = { kind: 'mega' };
    const bf: BattlefieldState = {
      ...createEmptyBattlefield(),
      attackerTransform: gmax,
      defenderTransform: tera,
      transformsByRefId: {
        'extra-slot-3': mega,
      },
    };

    expect(
      resolveCombatantTransform({
        battlefield: bf,
        refId: 'extra-slot-3',
        attackerRefId: 'atk-1',
        defenderRefId: 'def-1',
      }),
    ).toEqual(mega);

    expect(
      resolveCombatantTransform({
        battlefield: bf,
        refId: 'atk-1',
        attackerRefId: 'atk-1',
        defenderRefId: 'def-1',
      }),
    ).toEqual(gmax);

    expect(
      resolveCombatantTransform({
        battlefield: bf,
        refId: 'def-1',
        attackerRefId: 'atk-1',
        defenderRefId: 'def-1',
      }),
    ).toEqual(tera);

    expect(
      resolveCombatantTransform({
        battlefield: bf,
        refId: 'unknown-slot',
        attackerRefId: 'atk-1',
        defenderRefId: 'def-1',
      }),
    ).toBeUndefined();
  });

  it('buildAccuracyInput applies Gigamax +2 stat bonus and Codasurf +2 Dexterity on Campo Elettrico', () => {
    const species = makeSpecies({
      id: 'raichu-alola',
      types: ['Electric', 'Psychic'],
      attributes: {
        strength: { min: 1, max: 5 },
        dexterity: { min: 1, max: 5 },
        vitality: { min: 1, max: 5 },
        special: { min: 1, max: 5 },
        insight: { min: 1, max: 5 },
      },
    });
    const move = makeMove({
      id: 'thunderbolt',
      nameIt: 'Fulmine',
      type: 'Electric',
      category: 'Special',
      accuracyAttributes: ['dexterity'],
      accuracySkills: ['channel'],
    });

    // Base accuracy without terrain or Gigamax
    const baseMon = makePokemon({
      speciesId: 'raichu-alola',
      abilityId: 'surge-surfer',
      attributes: { strength: 2, dexterity: 3, vitality: 3, special: 3, insight: 2 },
    });
    const basePool = calculateAccuracyPool(
      buildAccuracyInput({
        attacker: baseMon,
        attackerSpecies: species,
        move,
        actionNumber: 1,
        defenseMode: 'videogame',
        battlefield: createEmptyBattlefield(),
        weather: 'none',
        attackerRefId: 'atk-1',
      }),
    );

    // Codasurf on Campo Elettrico -> +2 Dexterity
    const electricBf: BattlefieldState = {
      ...createEmptyBattlefield(),
      terrain: 'electric',
    };
    const surgePool = calculateAccuracyPool(
      buildAccuracyInput({
        attacker: baseMon,
        attackerSpecies: species,
        move,
        actionNumber: 1,
        defenseMode: 'videogame',
        battlefield: electricBf,
        weather: 'none',
        attackerRefId: 'atk-1',
      }),
    );
    expect(surgePool.attributeValue).toBe(basePool.attributeValue + 2);
    expect(surgePool.dicePool).toBe(basePool.dicePool + 2);

    // Gigamax attacker -> +2 stat bonus (Corebook v3.0 ITA p. 616)
    const gmaxBf: BattlefieldState = {
      ...createEmptyBattlefield(),
      attackerTransform: { kind: 'gigamax', roundsRemaining: 3 },
    };
    const gmaxMon = makePokemon({
      abilityId: 'static',
      attributes: { strength: 2, dexterity: 3, vitality: 3, special: 3, insight: 2 },
    });
    const normalGmaxBase = calculateAccuracyPool(
      buildAccuracyInput({
        attacker: gmaxMon,
        attackerSpecies: makeSpecies(),
        move,
        actionNumber: 1,
        defenseMode: 'videogame',
        battlefield: createEmptyBattlefield(),
        weather: 'none',
        attackerRefId: 'atk-1',
      }),
    );
    const gmaxPool = calculateAccuracyPool(
      buildAccuracyInput({
        attacker: gmaxMon,
        attackerSpecies: makeSpecies(),
        move,
        actionNumber: 1,
        defenseMode: 'videogame',
        battlefield: gmaxBf,
        weather: 'none',
        attackerRefId: 'atk-1',
      }),
    );
    expect(gmaxPool.dicePool).toBeGreaterThan(normalGmaxBase.dicePool);
  });

  it('resolveCombatantTailwindActive and buildReactionOptions map Ventoincoda by side in 1v1 and 2v2/Horde', () => {
    const bf: BattlefieldState = {
      ...createEmptyBattlefield(),
      attackerTailwindRounds: 3,
      defenderTailwindRounds: 0,
      allySideIds: ['ally-1', 'ally-2'],
      foeSideIds: ['foe-1', 'foe-2'],
    };

    // Primary attacker & extra ally get attackerTailwindRounds (true)
    expect(
      resolveCombatantTailwindActive({
        battlefield: bf,
        targetRefId: 'ally-1',
        attackerRefId: 'ally-1',
        defenderRefId: 'foe-1',
      }),
    ).toBe(true);
    expect(
      resolveCombatantTailwindActive({
        battlefield: bf,
        targetRefId: 'ally-2',
        attackerRefId: 'ally-1',
        defenderRefId: 'foe-1',
      }),
    ).toBe(true);

    // Primary defender & extra foe get defenderTailwindRounds (false)
    expect(
      resolveCombatantTailwindActive({
        battlefield: bf,
        targetRefId: 'foe-1',
        attackerRefId: 'ally-1',
        defenderRefId: 'foe-1',
      }),
    ).toBe(false);
    expect(
      resolveCombatantTailwindActive({
        battlefield: bf,
        targetRefId: 'foe-2',
        attackerRefId: 'ally-1',
        defenderRefId: 'foe-1',
      }),
    ).toBe(false);

    // When defender side has Tailwind active, defender evasion pool gains +2 Dexterity
    const defTailwindBf: BattlefieldState = {
      ...createEmptyBattlefield(),
      defenderTailwindRounds: 4,
      allySideIds: ['ally-1'],
      foeSideIds: ['foe-1', 'foe-2'],
    };
    const atkSp = makeSpecies({ id: 'atk' });
    const defSp = makeSpecies({ id: 'def' });
    const atkMon = makePokemon({ instanceId: 'ally-1', speciesId: 'atk' });
    const defMon = makePokemon({ instanceId: 'foe-2', speciesId: 'def' });
    const move = makeMove();

    const noTwRes = resolveReaction(
      'evasion',
      defMon,
      defSp,
      atkSp,
      1,
      move,
      'videogame',
      TYPE_CHART,
      buildReactionOptions({
        attacker: atkMon,
        battlefield: createEmptyBattlefield(),
        weather: 'none',
        targetDefenderRefId: 'foe-2',
        targetAttackerRefId: 'ally-1',
        attackerRefId: 'ally-1',
        defenderRefId: 'foe-1',
        allySideIds: ['ally-1'],
        foeSideIds: ['foe-1', 'foe-2'],
      }),
      deterministicSixes,
    );
    const withTwRes = resolveReaction(
      'evasion',
      defMon,
      defSp,
      atkSp,
      1,
      move,
      'videogame',
      TYPE_CHART,
      buildReactionOptions({
        attacker: atkMon,
        battlefield: defTailwindBf,
        weather: 'none',
        targetDefenderRefId: 'foe-2',
        targetAttackerRefId: 'ally-1',
        attackerRefId: 'ally-1',
        defenderRefId: 'foe-1',
        allySideIds: ['ally-1'],
        foeSideIds: ['foe-1', 'foe-2'],
      }),
      deterministicSixes,
    );
    expect(withTwRes.dicePool).toBe(noTwRes.dicePool + 2);
  });

  it('buildReactionOptions blocks Campo Psichico & Fiori Incantevoli reactions unless masterOverride is enabled', () => {
    const atkSp = makeSpecies({ id: 'atk' });
    const defSp = makeSpecies({ id: 'def', types: ['Normal'] });
    const atkMon = makePokemon({ instanceId: 'atk-1', speciesId: 'atk' });
    const defMon = makePokemon({ instanceId: 'def-1', speciesId: 'def' });
    const move = makeMove();

    // Fiori Incantevoli blocks Evasion unless masterOverride=true
    const flowersBf: BattlefieldState = {
      ...createEmptyBattlefield(),
      envChallenge: 'enchanted-flowers',
    };
    const blockedFlowers = resolveReaction(
      'evasion',
      defMon,
      defSp,
      atkSp,
      1,
      move,
      'videogame',
      TYPE_CHART,
      buildReactionOptions({
        attacker: atkMon,
        battlefield: flowersBf,
        targetDefenderRefId: 'def-1',
        attackerRefId: 'atk-1',
        defenderRefId: 'def-1',
      }),
      deterministicSixes,
    );
    expect(blockedFlowers.allowed).toBe(false);

    const overriddenFlowers = resolveReaction(
      'evasion',
      defMon,
      defSp,
      atkSp,
      1,
      move,
      'videogame',
      TYPE_CHART,
      buildReactionOptions({
        attacker: atkMon,
        battlefield: flowersBf,
        targetDefenderRefId: 'def-1',
        attackerRefId: 'atk-1',
        defenderRefId: 'def-1',
        masterOverride: true,
      }),
      deterministicSixes,
    );
    expect(overriddenFlowers.allowed).toBe(true);

    // Campo Psichico blocks reaction moves on grounded Pokémon unless masterOverride=true
    const psychicBf: BattlefieldState = {
      ...createEmptyBattlefield(),
      terrain: 'psychic',
    };
    const blockedPsychic = resolveReaction(
      'clash',
      defMon,
      defSp,
      atkSp,
      1,
      move,
      'videogame',
      TYPE_CHART,
      buildReactionOptions({
        attacker: atkMon,
        battlefield: psychicBf,
        targetDefenderRefId: 'def-1',
        attackerRefId: 'atk-1',
        defenderRefId: 'def-1',
        clashMove: move,
        isReactionMove: true,
      }),
      deterministicSixes,
    );
    expect(blockedPsychic.allowed).toBe(false);

    const overriddenPsychic = resolveReaction(
      'clash',
      defMon,
      defSp,
      atkSp,
      1,
      move,
      'videogame',
      TYPE_CHART,
      buildReactionOptions({
        attacker: atkMon,
        battlefield: psychicBf,
        targetDefenderRefId: 'def-1',
        attackerRefId: 'atk-1',
        defenderRefId: 'def-1',
        clashMove: move,
        isReactionMove: true,
        masterOverride: true,
      }),
      deterministicSixes,
    );
    expect(overriddenPsychic.allowed).toBe(true);
  });

  it('buildDamageApplicationOptions enforces Rompiforma against Vigore, OHKO survival, lethal damage, and Substitute bypass', () => {
    const defSp = makeSpecies({ id: 'aron', types: ['Steel', 'Rock'] });
    const sturdyDef = makePokemon({
      instanceId: 'def-1',
      speciesId: 'aron',
      abilityId: 'sturdy',
      currentHp: 5,
    });
    const normalAtk = makePokemon({ instanceId: 'atk-normal', abilityId: 'static' });
    const moldBreakerAtk = makePokemon({
      instanceId: 'atk-mb',
      abilityId: 'mold-breaker',
    });
    const ohkoMove = makeMove({
      id: 'guillotine',
      nameIt: 'Ghigliottina',
      isLethal: true,
    });

    // Non-bypassed OHKO against Sturdy -> survives at 1 HP
    const survived = applyDamageToPokemon(
      sturdyDef,
      defSp,
      0,
      'videogame',
      buildDamageApplicationOptions({
        attacker: normalAtk,
        move: ohkoMove,
        isOhko: true,
      }),
    );
    expect(survived.sturdyTriggered).toBe(true);
    expect(survived.updatedPokemon.currentHp).toBe(1);
    expect(survived.updatedPokemon.sturdyUsedThisScene).toBe(true);

    // Mold Breaker OHKO/lethal against Sturdy -> ignores Vigore and KOs
    const bypassed = applyDamageToPokemon(
      sturdyDef,
      defSp,
      6,
      'videogame',
      buildDamageApplicationOptions({
        attacker: moldBreakerAtk,
        move: ohkoMove,
        isOhko: true,
      }),
    );
    expect(bypassed.sturdyTriggered).toBe(false);
    expect(bypassed.updatedPokemon.currentHp).toBe(0);
    expect(bypassed.updatedPokemon.lethalDamage).toBe(6);

    // Sound move bypasses Substitute automatically
    const soundMove = makeMove({
      id: 'hyper-voice',
      nameIt: 'Granvoce',
      isSound: true,
    });
    const subOpts = buildDamageApplicationOptions({
      attacker: normalAtk,
      move: soundMove,
    });
    expect(subOpts.bypassSubstitute).toBe(true);
  });

  it('resolveCombatantTransform provides activeTransform for extra-slot end-of-round ticks and derived maxHp', () => {
    const species = makeSpecies({ id: 'charizard', types: ['Fire', 'Flying'] });
    const extraMon = makePokemon({
      instanceId: 'extra-3',
      speciesId: 'charizard',
      currentHp: 15,
      statuses: [],
    });
    const bf: BattlefieldState = {
      ...createEmptyBattlefield(),
      transformsByRefId: {
        'extra-3': { kind: 'gigamax', roundsRemaining: 2 },
      },
    };
    const extraTransform = resolveCombatantTransform({
      battlefield: bf,
      refId: 'extra-3',
      attackerRefId: 'atk-1',
      defenderRefId: 'def-1',
    });
    expect(extraTransform?.kind).toBe('gigamax');

    const baseDerived = calculateDerivedStats(extraMon, species, 'videogame');
    const gmaxDerived = calculateDerivedStats(
      extraMon,
      species,
      'videogame',
      undefined,
      { activeTransform: extraTransform },
    );
    expect(gmaxDerived.effectiveDexterity).toBeGreaterThan(
      baseDerived.effectiveDexterity,
    );
    expect(gmaxDerived.clashPhysicalPool).toBeGreaterThan(
      baseDerived.clashPhysicalPool,
    );

    // Terastallized Fire extra slot avoids burn/hail/sandstorm as Fire type
    const teraBf: BattlefieldState = {
      ...createEmptyBattlefield(),
      transformsByRefId: {
        'extra-4': { kind: 'terastallize', teraType: 'Rock' },
      },
    };
    const teraTransform = resolveCombatantTransform({
      battlefield: teraBf,
      refId: 'extra-4',
      attackerRefId: 'atk-1',
      defenderRefId: 'def-1',
    });
    const grassSp = makeSpecies({ id: 'oddish', types: ['Grass'] });
    const grassMon = makePokemon({
      instanceId: 'extra-4',
      speciesId: 'oddish',
      currentHp: 7,
    });
    const eorTeraRock = processEndOfRoundStatuses(
      grassMon,
      grassSp,
      'videogame',
      {
        weather: 'sandstorm',
        activeTransform: teraTransform,
      },
    );
    expect(eorTeraRock.totalDamage).toBe(0);
    expect(eorTeraRock.updatedPokemon.currentHp).toBe(7);
  });
});

describe('resolveAbilityNameIt (WeakMap indexed fallback)', () => {
  const makeAbilityData = (abilities: AbilityData[]): GameData => {
    const abilitiesMap: Record<string, AbilityData> = {};
    for (const a of abilities) abilitiesMap[a.id] = a;
    return {
      abilities,
      abilitiesMap,
    } as GameData;
  };

  it('resolves exact abilitiesMap hits and case-insensitive id, name, and nameIt misses', () => {
    const abilities: AbilityData[] = [
      {
        id: 'surge-surfer',
        name: 'Surge Surfer',
        nameIt: 'Codasurf',
        descriptionIt: '',
        effectIt: '',
      },
      {
        id: 'flash-fire',
        name: 'Flash Fire',
        nameIt: 'Fuocardore',
        descriptionIt: '',
        effectIt: '',
      },
    ];
    const data = makeAbilityData(abilities);

    // Exact abilitiesMap hit
    expect(resolveAbilityNameIt(data, 'surge-surfer')).toBe('Codasurf');
    // Case-insensitive id miss with whitespace
    expect(resolveAbilityNameIt(data, '  SURGE-SURFER  ')).toBe('Codasurf');
    // Case-insensitive English name miss
    expect(resolveAbilityNameIt(data, 'flash fire')).toBe('Fuocardore');
    expect(resolveAbilityNameIt(data, 'FLASH FIRE')).toBe('Fuocardore');
    // Case-insensitive Italian nameIt miss
    expect(resolveAbilityNameIt(data, 'fuocardore')).toBe('Fuocardore');
    expect(resolveAbilityNameIt(data, 'CODASURF')).toBe('Codasurf');
    // Unknown ability falls back to original string
    expect(resolveAbilityNameIt(data, 'CustomAbility')).toBe('CustomAbility');
  });

  it('preserves first-match precedence and refreshes cache when data.abilities reference changes', () => {
    const firstList: AbilityData[] = [
      {
        id: 'first-ability',
        name: 'Shared Key',
        nameIt: 'Prima Abilità',
        descriptionIt: '',
        effectIt: '',
      },
      {
        id: 'shared key',
        name: 'Second Ability',
        nameIt: 'Seconda Abilità',
        descriptionIt: '',
        effectIt: '',
      },
    ];
    const firstData = makeAbilityData(firstList);
    expect(resolveAbilityNameIt(firstData, 'SHARED KEY')).toBe('Prima Abilità');

    // New abilities array reference should not reuse stale WeakMap entries
    const reloadedList: AbilityData[] = [
      {
        id: 'first-ability',
        name: 'Shared Key',
        nameIt: 'Abilità Ricaricata',
        descriptionIt: '',
        effectIt: '',
      },
    ];
    const reloadedData = makeAbilityData(reloadedList);
    expect(resolveAbilityNameIt(reloadedData, 'SHARED KEY')).toBe(
      'Abilità Ricaricata',
    );
  });
});

describe('buildCombatantTransformPatch', () => {
  it('builds paired attackerTransform/defenderTransform and transformsByRefId updates while preserving sibling entries', () => {
    const existingOther: ActiveTransformation = {
      kind: 'dynamax',
      roundsRemaining: 2,
    };
    const nextTera: ActiveTransformation = {
      kind: 'terastallize',
      teraType: 'Fire',
    };
    const bf: BattlefieldState = {
      ...createEmptyBattlefield(),
      transformsByRefId: {
        'other-1': existingOther,
      },
    };

    const attackerPatch = buildCombatantTransformPatch({
      battlefield: bf,
      slot: 'attacker',
      refId: 'atk-1',
      transform: nextTera,
    });
    expect(attackerPatch).toEqual({
      attackerTransform: nextTera,
      teraUsedInBattle: true,
      transformsByRefId: {
        'other-1': existingOther,
        'atk-1': nextTera,
      },
    });

    const defenderPatch = buildCombatantTransformPatch({
      battlefield: bf,
      slot: 'defender',
      refId: 'def-1',
      transform: nextTera,
    });
    expect(defenderPatch).toEqual({
      defenderTransform: nextTera,
      teraUsedInBattle: true,
      transformsByRefId: {
        'other-1': existingOther,
        'def-1': nextTera,
      },
    });

    const noRefPatch = buildCombatantTransformPatch({
      battlefield: bf,
      slot: 'attacker',
      refId: null,
      transform: nextTera,
    });
    expect(noRefPatch).toEqual({
      attackerTransform: nextTera,
      teraUsedInBattle: true,
    });
    expect('transformsByRefId' in noRefPatch).toBe(false);
  });

  it('persists battle-wide usage flags and per-Trainer maps for Dynamax, Gigamax, Tera, and Z-Moves', () => {
    const bf: BattlefieldState = {
      ...createEmptyBattlefield(),
      dynamaxUsedByTrainerId: { 'player-existing': true },
      teraUsedByTrainerId: { 'player-existing': true },
      zMoveUsedByTrainerId: { 'player-existing': true },
    };

    const dynPatch = buildCombatantTransformPatch({
      battlefield: bf,
      slot: 'attacker',
      refId: 'p1:mon-1',
      transform: { kind: 'dynamax', roundsRemaining: 3, dynamaxHpBonus: 10 },
      trainerId: 'player-1',
    });
    expect(dynPatch.dynamaxUsedInBattle).toBe(true);
    expect(dynPatch.dynamaxUsedByTrainerId).toEqual({
      'player-existing': true,
      'player-1': true,
    });

    const gigaPatch = buildCombatantTransformPatch({
      battlefield: bf,
      slot: 'attacker',
      refId: 'p1:mon-1',
      transform: { kind: 'gigamax', roundsRemaining: 3, dynamaxHpBonus: 12 },
      trainerId: 'player-2',
    });
    expect(gigaPatch.dynamaxUsedInBattle).toBe(true);
    expect(gigaPatch.dynamaxUsedByTrainerId).toEqual({
      'player-existing': true,
      'player-2': true,
    });

    const teraPatch = buildCombatantTransformPatch({
      battlefield: bf,
      slot: 'attacker',
      refId: 'p1:mon-1',
      transform: { kind: 'terastallize', teraType: 'Electric' },
      trainerId: 'player-1',
    });
    expect(teraPatch.teraUsedInBattle).toBe(true);
    expect(teraPatch.teraUsedByTrainerId).toEqual({
      'player-existing': true,
      'player-1': true,
    });

    const zPatch = buildCombatantTransformPatch({
      battlefield: bf,
      slot: 'attacker',
      refId: 'p1:mon-1',
      transform: { kind: 'none', zMoveUsed: true, synchroUsed: false },
      trainerId: 'player-1',
    });
    expect(zPatch.zMoveUsedInBattle).toBe(true);
    expect(zPatch.zMoveUsedByTrainerId).toEqual({
      'player-existing': true,
      'player-1': true,
    });
  });
});

describe('resolveCombatantTransform (kind: none fallback)', () => {
  it('does not let a mapped kind: none entry shadow an active attackerTransform or defenderTransform', () => {
    const noneTransform = createEmptyTransformation();
    const teraFire: ActiveTransformation = {
      kind: 'terastallize',
      teraType: 'Fire',
    };
    const dynamax: ActiveTransformation = {
      kind: 'dynamax',
      roundsRemaining: 3,
    };
    const bf: BattlefieldState = {
      ...createEmptyBattlefield(),
      attackerTransform: teraFire,
      defenderTransform: dynamax,
      transformsByRefId: {
        'atk-1': noneTransform,
        'def-1': noneTransform,
      },
    };

    expect(
      resolveCombatantTransform({
        battlefield: bf,
        refId: 'atk-1',
        role: 'attacker',
        attackerRefId: 'atk-1',
        defenderRefId: 'def-1',
      }),
    ).toEqual(teraFire);

    expect(
      resolveCombatantTransform({
        battlefield: bf,
        refId: 'def-1',
        role: 'defender',
        attackerRefId: 'atk-1',
        defenderRefId: 'def-1',
      }),
    ).toEqual(dynamax);
  });

  it('preserves mapped kind: none metadata when the slot transform is absent or also kind: none', () => {
    const mappedUsedZ: ActiveTransformation = {
      kind: 'none',
      zMoveUsed: true,
      synchroUsed: false,
    };
    const bf: BattlefieldState = {
      ...createEmptyBattlefield(),
      attackerTransform: createEmptyTransformation(),
      transformsByRefId: {
        'atk-1': mappedUsedZ,
      },
    };

    expect(
      resolveCombatantTransform({
        battlefield: bf,
        refId: 'atk-1',
        role: 'attacker',
        attackerRefId: 'atk-1',
      }),
    ).toEqual(mappedUsedZ);
  });
});

describe('clampDynamaxHpForMega', () => {
  it('clamps Dynamax/Gigamax HP to maxHp before activateMegaEvolution snapshots megaBaseSnapshot', () => {
    const species = makeSpecies({ baseHp: 4 });
    const baseMon = makePokemon({ currentHp: 14 }); // Dynamax-doubled HP above maxHp (7)
    const derived = calculateDerivedStats(baseMon, species, 'videogame');
    expect(derived.maxHp).toBe(7);

    const prevDynamax: ActiveTransformation = {
      kind: 'dynamax',
      roundsRemaining: 2,
    };
    const clamped = clampDynamaxHpForMega(baseMon, derived.maxHp, prevDynamax);
    expect(clamped?.currentHp).toBe(7);

    const trainer = normalizeTrainer({ name: 'Red', megaCharges: 10 });
    const megaRes = activateMegaEvolution(trainer, prevDynamax, {
      pokemon: clamped ?? undefined,
      species,
      defenseMode: 'videogame',
    });
    expect(megaRes.ok).toBe(true);
    expect(megaRes.transform.megaBaseSnapshot?.currentHp).toBe(7);

    const rev = revertMegaEvolution(megaRes.updatedPokemon, megaRes.transform);
    expect(rev.restoredFromSnapshot).toBe(true);
    expect(rev.updatedPokemon?.currentHp).toBe(7);
  });

  it('leaves currentHp untouched when not Dynamax/Gigamax or already within maxHp', () => {
    const mon = makePokemon({ currentHp: 10 });
    expect(
      clampDynamaxHpForMega(mon, 7, { kind: 'terastallize', teraType: 'Fire' }),
    ).toBe(mon);
    expect(
      clampDynamaxHpForMega(mon, 12, { kind: 'gigamax', roundsRemaining: 3 }),
    ).toBe(mon);
  });
});
