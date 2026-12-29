import { describe, expect, it } from 'vitest';
import {
  canUseMoveAsPriorityReaction,
  isImmuneToPowderMove,
} from './abilities';
import { calculateAccuracyPool, resolvePostMoveEffects } from './combat';
import {
  resolvePostHitHeldItemPipeline,
  resolvePreMoveStancePipeline,
} from './combatItemStancePipeline';
import { getTrainingWeightsStatBonus, hasPhysicalHeldItem } from './heldItems';
import { calculateDerivedStats } from './ranks';
import {
  processEndOfRoundStatuses,
  resolveContactStatusAbilities,
} from './statuses';
import {
  applyEndOfRoundTickInArena,
  resolveCombatHitResolutionState,
} from '../services/roomHelpers/combat';
import type {
  ArenaState,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
} from '../types';

function mkSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'test-mon',
    dexNumber: 1,
    name: 'Testmon',
    types: ['Normal'],
    baseHp: 6,
    attributes: {
      strength: { min: 2, max: 5 },
      dexterity: { min: 3, max: 5 },
      vitality: { min: 3, max: 5 },
      special: { min: 2, max: 5 },
      insight: { min: 3, max: 5 },
    },
    abilities: ['nessuna'],
    evolutiveStage: 'First',
    suggestedRank: 'starter',
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 10,
    descriptionIt: '',
    learnset: [],
    ...overrides,
  };
}

function mkPokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'test-mon',
    nickname: 'Pikachu',
    rank: 'starter',
    abilityId: 'statico',
    nature: 'Docile',
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 3,
      special: 2,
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
      brawl: 2,
      channel: 2,
      clash: 2,
      evasion: 2,
      alert: 2,
    },
    currentHp: 5,
    currentWill: 5,
    trainingPoints: 0,
    happiness: 2,
    loyalty: 2,
    knownMoveIds: ['azione'],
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
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    damageAttributes: ['strength'],
    target: 'single',
    effectIt: '',
    ...overrides,
  };
}

function mkArena(overrides: Partial<ArenaState> = {}): ArenaState {
  return {
    battleStatus: 'active',
    round: 1,
    attackerId: 'atk-1',
    defenderId: 'def-1',
    attackerModifiers: {},
    defenderModifiers: {},
    attackerModifierChannels: {},
    defenderModifierChannels: {},
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    combatLog: [],
    ...overrides,
  };
}

describe('Unified end-of-round healing gate (processEndOfRoundStatuses & applyEndOfRoundTickInArena)', () => {
  const normalSpecies = mkSpecies({ types: ['Normal'], baseHp: 8 });
  const poisonSpecies = mkSpecies({ types: ['Poison'], baseHp: 8 });

  it('enforces the 3 PS/Round cap across all 6 EOR healing branches (Velencura, Copripioggia, Corpogelo, Campo Erboso, Avanzi, Fangopece)', () => {
    const scenarios = [
      {
        label: 'Velencura',
        pokemon: mkPokemon({
          abilityId: 'velencura',
          statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }],
          currentHp: 4,
          battleHpHealedThisRound: 3,
        }),
        species: normalSpecies,
        options: {},
      },
      {
        label: 'Copripioggia',
        pokemon: mkPokemon({
          abilityId: 'copripioggia',
          currentHp: 4,
          battleHpHealedThisRound: 3,
        }),
        species: normalSpecies,
        options: { weather: 'rain' as const },
      },
      {
        label: 'Corpogelo',
        pokemon: mkPokemon({
          abilityId: 'corpogelo',
          currentHp: 4,
          battleHpHealedThisRound: 3,
        }),
        species: normalSpecies,
        options: { weather: 'hail' as const },
      },
      {
        label: 'Campo Erboso',
        pokemon: mkPokemon({
          currentHp: 4,
          battleHpHealedThisRound: 3,
        }),
        species: normalSpecies,
        options: { terrain: 'grassy' as const },
      },
      {
        label: 'Avanzi',
        pokemon: mkPokemon({
          heldItem: 'avanzi',
          leftoversHealedTotal: 2,
          currentHp: 4,
          battleHpHealedThisRound: 3,
        }),
        species: normalSpecies,
        options: {},
      },
      {
        label: 'Fangopece',
        pokemon: mkPokemon({
          heldItem: 'fangopece',
          currentHp: 4,
          battleHpHealedThisRound: 3,
        }),
        species: poisonSpecies,
        options: {},
      },
    ];

    for (const sc of scenarios) {
      const blocked = processEndOfRoundStatuses(
        sc.pokemon,
        sc.species,
        'videogame',
        sc.options,
      );
      expect(blocked.updatedPokemon.currentHp, sc.label).toBe(4);
      expect(
        blocked.events.some((e) => e.includes('Limite cura in lotta')),
        sc.label,
      ).toBe(true);
      if (sc.label === 'Avanzi') {
        expect(blocked.updatedPokemon.heldItem).toBe('avanzi');
        expect(blocked.updatedPokemon.leftoversHealedTotal).toBe(2);
        expect(blocked.updatedPokemon.itemConsumedInBattle).toBeFalsy();
      }

      const overridden = processEndOfRoundStatuses(
        sc.pokemon,
        sc.species,
        'videogame',
        { ...sc.options, masterOverride: true },
      );
      expect(overridden.updatedPokemon.currentHp, `${sc.label} override`).toBe(5);
      expect(
        overridden.events.some((e) => e.includes('Override Master')),
        `${sc.label} override`,
      ).toBe(true);
      if (sc.label === 'Avanzi') {
        expect(overridden.updatedPokemon.heldItem).toBeUndefined();
        expect(overridden.updatedPokemon.itemConsumedInBattle).toBe(true);
      }
    }
  });

  it('blocks EOR heals under healLockedUntilNextDay, preserves Avanzi charges, and allows masterOverride', () => {
    const lockedMon = mkPokemon({
      heldItem: 'avanzi',
      leftoversHealedTotal: 2,
      currentHp: 4,
      healLockedUntilNextDay: true,
    });

    const blocked = processEndOfRoundStatuses(
      lockedMon,
      normalSpecies,
      'videogame',
      { terrain: 'grassy' },
    );
    expect(blocked.updatedPokemon.currentHp).toBe(4);
    expect(blocked.updatedPokemon.heldItem).toBe('avanzi');
    expect(blocked.updatedPokemon.leftoversHealedTotal).toBe(2);
    expect(
      blocked.events.some((e) =>
        e.includes('Pozione Max o Ricarica Totale'),
      ),
    ).toBe(true);

    const overridden = processEndOfRoundStatuses(
      lockedMon,
      normalSpecies,
      'videogame',
      { terrain: 'grassy', masterOverride: true },
    );
    // Campo Erboso (+1) + Avanzi (+1) = +2 HP, consuming Avanzi at 3/3
    expect(overridden.updatedPokemon.currentHp).toBe(6);
    expect(overridden.updatedPokemon.heldItem).toBeUndefined();
    expect(overridden.updatedPokemon.itemConsumedInBattle).toBe(true);
    expect(
      overridden.events.some((e) => e.includes('Override Master')),
    ).toBe(true);
  });

  it('enforces cumulative 3 PS/Round cap across multiple EOR heal sources before clearing battleHpHealedThisRound in applyEndOfRoundTickInArena', () => {
    const attacker = mkPokemon({
      instanceId: 'atk-1',
      abilityId: 'copripioggia',
      heldItem: 'avanzi',
      leftoversHealedTotal: 1,
      currentHp: 3,
      battleHpHealedThisRound: 2,
    });
    const res = applyEndOfRoundTickInArena({
      arena: mkArena(),
      weather: 'rain',
      attacker,
      attackerSpecies: normalSpecies,
      defenseMode: 'videogame',
    });
    // Copripioggia heals 1 PS (reaching 3/3), then Avanzi is blocked and preserves its charge!
    expect(res.updatedAttacker?.currentHp).toBe(4);
    expect(res.updatedAttacker?.heldItem).toBe('avanzi');
    expect(res.updatedAttacker?.leftoversHealedTotal).toBe(1);
    // battleHpHealedThisRound is cleared AFTER processEndOfRoundStatuses runs
    expect(res.updatedAttacker?.battleHpHealedThisRound).toBeUndefined();

    const overridden = applyEndOfRoundTickInArena({
      arena: mkArena(),
      weather: 'rain',
      attacker,
      attackerSpecies: normalSpecies,
      defenseMode: 'videogame',
      masterOverride: true,
    });
    expect(overridden.updatedAttacker?.currentHp).toBe(5);
    expect(overridden.updatedAttacker?.leftoversHealedTotal).toBe(2);
  });
});

describe('Unified post-move healing gate (resolvePostMoveEffects)', () => {
  const drainMove = mkMove({
    id: 'gigassorbimento',
    name: 'Giga Drain',
    nameIt: 'Gigassorbimento',
    type: 'Grass',
    category: 'Special',
    effectIt: 'Cura metà del danno inflitto.',
  });

  it('blocks drain and Conchinella heals when healLockedUntilNextDay is active and allows masterOverride', () => {
    const lockedAttacker = mkPokemon({
      heldItem: 'conchinella',
      healLockedUntilNextDay: true,
      currentHp: 4,
    });
    const blocked = resolvePostMoveEffects({
      move: drainMove,
      attacker: lockedAttacker,
      damageDealt: 4,
    });
    expect(blocked.drainHealHp).toBe(0);
    expect(blocked.shellBellHealHp).toBe(0);
    expect(blocked.attackerHealHp).toBe(0);
    expect(
      blocked.eventsIt.some((e) =>
        e.includes('Pozione Max o Ricarica Totale'),
      ),
    ).toBe(true);

    const overridden = resolvePostMoveEffects({
      move: drainMove,
      attacker: lockedAttacker,
      damageDealt: 4,
      masterOverride: true,
    });
    expect(overridden.drainHealHp).toBe(2);
    expect(overridden.shellBellHealHp).toBe(1);
    expect(overridden.attackerHealHp).toBe(3);
    expect(
      overridden.eventsIt.some((e) => e.includes('Override Master')),
    ).toBe(true);
  });

  it('blocks Conchinella on Dynamax Max Moves when healLockedUntilNextDay is active and honors masterOverride', () => {
    const lockedMaxAttacker = mkPokemon({
      heldItem: 'conchinella',
      healLockedUntilNextDay: true,
      currentHp: 4,
    });
    const blocked = resolvePostMoveEffects({
      move: mkMove(),
      attacker: lockedMaxAttacker,
      damageDealt: 4,
      attackerTransform: {
        kind: 'dynamax',
        roundsRemaining: 3,
      },
    });
    expect(blocked.shellBellHealHp).toBe(0);
    expect(blocked.attackerHealHp).toBe(0);
    expect(
      blocked.eventsIt.some((e) =>
        e.includes('Pozione Max o Ricarica Totale'),
      ),
    ).toBe(true);

    const overridden = resolvePostMoveEffects({
      move: mkMove(),
      attacker: lockedMaxAttacker,
      damageDealt: 4,
      attackerTransform: {
        kind: 'dynamax',
        roundsRemaining: 3,
      },
      masterOverride: true,
    });
    expect(overridden.shellBellHealHp).toBe(1);
    expect(overridden.attackerHealHp).toBe(1);
  });
});

describe('Shared combat item/stance pipeline & Live Room parity', () => {
  const soundMove = mkMove({
    id: 'granvoce',
    name: 'Hyper Voice',
    nameIt: 'Granvoce',
    category: 'Special',
    isSound: true,
  });
  const supportMove = mkMove({
    id: 'scudo-reale',
    name: "King's Shield",
    nameIt: 'Scudo Reale',
    category: 'Support',
    power: 0,
  });

  it('locks Accendilotta stance at round start and warns on mid-round mismatch unless overridden', () => {
    const aegislash = mkPokemon({
      nickname: 'Aegislash',
      abilityId: 'accendilotta',
      bladeFormeActive: false,
    });
    const lockRes = resolvePreMoveStancePipeline({
      attacker: aegislash,
      move: soundMove,
      currentRound: 1,
    });
    expect(lockRes.updatedAttacker.bladeFormeActive).toBe(true);
    expect(lockRes.updatedAttacker.stanceLockedRound).toBe(1);
    expect(lockRes.allowed).toBe(true);

    const mismatchRes = resolvePreMoveStancePipeline({
      attacker: lockRes.updatedAttacker,
      move: supportMove,
      currentRound: 1,
    });
    expect(mismatchRes.allowed).toBe(false);
    expect(mismatchRes.mismatched).toBe(true);
    expect(mismatchRes.warningIt).toContain('Accendilotta');

    const overrideRes = resolvePreMoveStancePipeline({
      attacker: lockRes.updatedAttacker,
      move: supportMove,
      currentRound: 1,
      masterOverride: true,
    });
    expect(overrideRes.allowed).toBe(true);
    expect(overrideRes.overriddenByMaster).toBe(true);
  });

  it('runs Destincomune -> Spray Gola -> Cartelrosso/Pulsantefuga -> Erbachiara -> Mentalerba in deterministic order', () => {
    const attacker = mkPokemon({
      instanceId: 'atk-1',
      nickname: 'Sylveon',
      heldItem: 'mentalerba',
      currentHp: 8,
    });
    const defender = mkPokemon({
      instanceId: 'def-1',
      nickname: 'Clefable',
      heldItem: 'destincomune',
      isInfatuated: true,
      statuses: [{ id: 'infatuation', roundsElapsed: 0, treatmentSuccesses: 0 }],
      currentHp: 8,
    });

    const res = resolvePostHitHeldItemPipeline({
      attacker,
      defender,
      move: soundMove,
      damageTaken: 2,
      currentRound: 1,
      defenderWasInfatuatedBefore: false,
    });
    // Destincomune reflects infatuation to Sylveon, then Sylveon's Mentalerba cures it!
    expect(res.destinyKnotReflected).toBe(true);
    expect(res.updatedAttacker?.isInfatuated).toBe(false);
    expect(res.updatedAttacker?.itemConsumedInBattle).toBe(true);
    expect(res.notes[0]).toContain('Destincomune');
    expect(res.notes[1]).toContain('Mentalerba');
  });

  it('wires Accendilotta, Destincomune, Spray Gola, Cartelrosso, Pulsantefuga, Erbachiara, and Mentalerba inside Live Room resolveCombatHitResolutionState', () => {
    const arena = mkArena({
      round: 2,
      attackerModifiers: { strength: -1 },
      attackerModifierChannels: { strength: { buff: 0, debuff: 1 } },
      defenderModifiers: { defense: -1 },
      defenderModifierChannels: { defense: { buff: 0, debuff: 1 } },
    });

    // 1. Spray Gola + Accendilotta + Cartelrosso
    const res1 = resolveCombatHitResolutionState({
      arena,
      weather: 'none',
      payload: {
        attackerPokemon: mkPokemon({
          instanceId: 'atk-1',
          nickname: 'Aegislash',
          abilityId: 'accendilotta',
          heldItem: 'spray-gola',
          currentHp: 8,
        }),
        defenderPokemon: mkPokemon({
          instanceId: 'def-1',
          nickname: 'Skarmory',
          heldItem: 'cartelrosso',
          currentHp: 6,
        }),
        move: soundMove,
        netDamage: 2,
      },
    });
    expect(res1.attackerPokemon?.bladeFormeActive).toBe(true);
    expect(res1.attackerPokemon?.stanceLockedRound).toBe(2);
    expect(res1.attackerPokemon?.itemConsumedInBattle).toBe(true);
    expect(res1.nextArena.attackerModifiers.special).toBe(1);
    expect(res1.defenderPokemon?.reactiveSwitchItemUsedRound).toBe(2);
    expect(res1.reactiveSwitch?.kind).toBe('red-card');
    expect(res1.reactiveSwitch?.switchTarget).toBe('attacker');

    // 2. Pulsantefuga
    const resEject = resolveCombatHitResolutionState({
      arena,
      weather: 'none',
      payload: {
        attackerPokemon: mkPokemon({ instanceId: 'atk-1', currentHp: 8 }),
        defenderPokemon: mkPokemon({
          instanceId: 'def-1',
          nickname: 'Slowbro',
          heldItem: 'pulsantefuga',
          currentHp: 6,
        }),
        move: mkMove(),
        netDamage: 2,
      },
    });
    expect(resEject.reactiveSwitch?.kind).toBe('eject-button');
    expect(resEject.reactiveSwitch?.switchTarget).toBe('defender');

    // 3. Destincomune + Erbachiara + Mentalerba
    const resItems = resolveCombatHitResolutionState({
      arena,
      weather: 'none',
      payload: {
        attackerPokemon: mkPokemon({
          instanceId: 'atk-1',
          nickname: 'Gardevoir',
          heldItem: 'erbachiara',
          currentHp: 8,
        }),
        defenderPokemon: mkPokemon({
          instanceId: 'def-1',
          nickname: 'Milotic',
          heldItem: 'destincomune',
          isInfatuated: true,
          statuses: [{ id: 'infatuation', roundsElapsed: 0, treatmentSuccesses: 0 }],
          currentHp: 8,
        }),
        move: supportMove,
        netDamage: 0,
        defenderWasInfatuatedBefore: false,
      },
    });
    expect(resItems.attackerPokemon?.isInfatuated).toBe(true);
    expect(resItems.attackerPokemon?.itemConsumedInBattle).toBe(true);
    expect(resItems.nextArena.attackerModifiers.strength).toBe(0);

    const resMental = resolveCombatHitResolutionState({
      arena,
      weather: 'none',
      payload: {
        attackerPokemon: mkPokemon({
          instanceId: 'atk-1',
          nickname: 'Alakazam',
          heldItem: 'mentalerba',
          tauntedRounds: 2,
          currentHp: 8,
        }),
        defenderPokemon: mkPokemon({ instanceId: 'def-1', currentHp: 8 }),
        move: supportMove,
        netDamage: 0,
      },
    });
    expect(resMental.attackerPokemon?.tauntedRounds).toBe(0);
    expect(resMental.attackerPokemon?.itemConsumedInBattle).toBe(true);
  });
});

describe('Impaccio held-item suppression & Vischiopunta physical-slot guard', () => {
  it('suppresses Stolascelta reaction priority and Visierantisabbia powder immunity when holding Impaccio', () => {
    const move = mkMove({ id: 'azione', category: 'Physical' });
    const klutzScarf = mkPokemon({
      abilityId: 'impaccio',
      heldItem: 'stolascelta',
      choiceLockedMoveId: 'azione',
    });
    const normalScarf = mkPokemon({
      abilityId: 'statico',
      heldItem: 'stolascelta',
      choiceLockedMoveId: 'azione',
    });
    expect(canUseMoveAsPriorityReaction(klutzScarf, move).canReact).toBe(false);
    expect(canUseMoveAsPriorityReaction(normalScarf, move).canReact).toBe(true);

    const normalSpecies = mkSpecies({ types: ['Normal'] });
    const klutzGoggles = mkPokemon({
      abilityId: 'impaccio',
      heldItem: 'visierantisabbia',
    });
    const normalGoggles = mkPokemon({
      abilityId: 'statico',
      heldItem: 'visierantisabbia',
    });
    expect(isImmuneToPowderMove(klutzGoggles, normalSpecies)).toBe(false);
    expect(isImmuneToPowderMove(normalGoggles, normalSpecies)).toBe(true);
  });

  it('prevents Vischiopunta from overwriting a physical held item on an Impaccio attacker', () => {
    const klutzAttacker = mkPokemon({
      instanceId: 'atk-klutz',
      nickname: 'Lopunny',
      abilityId: 'impaccio',
      heldItem: 'avanzi',
    });
    const bareAttacker = mkPokemon({
      instanceId: 'atk-bare',
      nickname: 'Machop',
      abilityId: 'dentistretti',
      heldItem: undefined,
    });
    const barbDefender = mkPokemon({
      instanceId: 'def-barb',
      nickname: 'Ferrothorn',
      abilityId: 'spinferrate',
      heldItem: 'vischiopunta',
    });

    expect(hasPhysicalHeldItem(klutzAttacker)).toBe(true);
    expect(hasPhysicalHeldItem(bareAttacker)).toBe(false);
    expect(
      hasPhysicalHeldItem({ ...klutzAttacker, itemKnockedOff: true }),
    ).toBe(false);

    const protectedRes = resolveContactStatusAbilities({
      move: mkMove({ category: 'Physical', isRanged: false }),
      attacker: klutzAttacker,
      defender: barbDefender,
      attackerTypes: ['Normal'],
      defenderTypes: ['Grass', 'Steel'],
    });
    expect(protectedRes.updatedAttacker).toBeUndefined();
    expect(protectedRes.updatedDefender).toBeUndefined();

    const transferredRes = resolveContactStatusAbilities({
      move: mkMove({ category: 'Physical', isRanged: false }),
      attacker: bareAttacker,
      defender: barbDefender,
      attackerTypes: ['Fight'],
      defenderTypes: ['Grass', 'Steel'],
    });
    expect(transferredRes.updatedAttacker?.heldItem).toBe('vischiopunta');
    expect(transferredRes.updatedDefender?.heldItem).toBeUndefined();
  });
});

describe('Pesi da Allenamento for Tratti and Attribute save compatibility', () => {
  const species = mkSpecies();

  it('applies +2 to defense, spDefense, will, evasion, initiative, and accuracy while applying -1 to dexterity', () => {
    const baseMon = mkPokemon({ heldItem: undefined });
    const baseDerived = calculateDerivedStats(baseMon, species, 'videogame');
    const baseAcc = calculateAccuracyPool({
      attacker: baseMon,
      attackerSpecies: species,
      move: mkMove(),
      actionNumber: 1,
      defenseMode: 'videogame',
    });

    const defMon = mkPokemon({
      heldItem: 'pesi-da-allenamento',
      trainingWeightsBonusStat: 'defense',
    });
    const defDerived = calculateDerivedStats(defMon, species, 'videogame');
    expect(defDerived.effectiveDexterity).toBe(baseDerived.effectiveDexterity - 1);
    expect(defDerived.effectiveDefense).toBe(baseDerived.effectiveDefense + 2);

    const spDefMon = mkPokemon({
      heldItem: 'pesi-da-allenamento',
      trainingWeightsBonusStat: 'spDefense',
    });
    const spDefDerived = calculateDerivedStats(spDefMon, species, 'videogame');
    expect(spDefDerived.effectiveSpDefense).toBe(
      baseDerived.effectiveSpDefense + 2,
    );

    const willMon = mkPokemon({
      heldItem: 'pesi-da-allenamento',
      trainingWeightsBonusStat: 'will',
    });
    const willDerived = calculateDerivedStats(willMon, species, 'videogame');
    expect(willDerived.maxWill).toBe(baseDerived.maxWill + 2);

    const evaMon = mkPokemon({
      heldItem: 'pesi-da-allenamento',
      trainingWeightsBonusStat: 'evasion',
    });
    const evaDerived = calculateDerivedStats(evaMon, species, 'videogame');
    // effectiveDexterity is -1, training weights evasion bonus is +2 => net +1 vs base
    expect(evaDerived.evasionPool).toBe(baseDerived.evasionPool - 1 + 2);

    const initMon = mkPokemon({
      heldItem: 'pesi-da-allenamento',
      trainingWeightsBonusStat: 'initiative',
    });
    const initDerived = calculateDerivedStats(initMon, species, 'videogame');
    // effectiveDexterity is -1, training weights initiative bonus is +2 => net +1 vs base
    expect(initDerived.baseInitiative).toBe(baseDerived.baseInitiative - 1 + 2);

    const accMon = mkPokemon({
      heldItem: 'pesi-da-allenamento',
      trainingWeightsBonusStat: 'accuracy',
    });
    const accPool = calculateAccuracyPool({
      attacker: accMon,
      attackerSpecies: species,
      move: mkMove(),
      actionNumber: 1,
      defenseMode: 'videogame',
    });
    // move uses dexterity (-1 from weights) + 2 from accuracy trait => net +1 vs base
    expect(accPool.dicePool).toBe(baseAcc.dicePool - 1 + 2);

    // Existing Attribute saves remain valid
    const attrMon = mkPokemon({
      heldItem: 'pesi-da-allenamento',
      trainingWeightsBonusStat: 'strength',
    });
    const attrDerived = calculateDerivedStats(attrMon, species, 'videogame');
    expect(attrDerived.effectiveStrength).toBe(baseDerived.effectiveStrength + 2);
    expect(getTrainingWeightsStatBonus(attrMon, 'strength')).toBe(2);
    expect(
      getTrainingWeightsStatBonus(
        mkPokemon({
          heldItem: 'pesi-da-allenamento',
          trainingWeightsBonusStat: 'tough',
        }),
        'tough',
      ),
    ).toBe(2);
  });
});
