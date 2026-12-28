import { describe, expect, it } from 'vitest';
import type {
  EnvChallengeId,
  ItemData,
  MoveData,
  PendingEntryAbilityPrompt,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../types';
import {
  advanceIceFaceEndOfRound,
  lockStanceForRound,
  resolveExtremeWeatherOnSwitchOut,
  resolveStanceChangeBeforeMove,
} from './abilities';
import {
  calculateAccuracyPool,
  calculateDamagePool,
  evaluateTwoTurnMoveStart,
  resolveEntryHazardsOnSwitch,
  resolveHealingZoneAction,
  resolvePostMoveEffects,
  resolveReaction,
  resolveShatteredWorldRandomTarget,
  rollFleeAttempt,
} from './combat';
import {
  ENV_CHALLENGE_CONFIGS,
  rollEnvChallengeEndOfRound,
} from './environment';
import { tryTriggerHeldBerry } from './heldItems';
import { getMoveFormulaSpec } from './moveFormulas';
import { inflictStatus, processEndOfRoundStatuses } from './statuses';
import { canOverwriteWeather } from './weather';
import {
  applyEntryAbilityPromptInArena,
  applyStatDeltaMapWithAbilities,
  applyStatDeltaMapWithAbilitiesResult,
  cleanPokemonOnSwitchOut,
} from '../services/roomHelpers/combatAbilities';
import {
  createEmptyArenaState,
  resolveCombatHitResolutionState,
} from '../services/roomHelpers';

const TYPE_CHART = {
  Normal: { nameIt: 'Normale', color: '#999', weaknesses: ['Fight'], resistances: [], immunities: ['Ghost'] },
  Fire: { nameIt: 'Fuoco', color: '#f00', weaknesses: ['Water', 'Ground', 'Rock'], resistances: ['Fire', 'Grass', 'Ice', 'Bug', 'Steel', 'Fairy'], immunities: [] },
  Water: { nameIt: 'Acqua', color: '#00f', weaknesses: ['Electric', 'Grass'], resistances: ['Fire', 'Water', 'Ice', 'Steel'], immunities: [] },
  Electric: { nameIt: 'Elettro', color: '#ff0', weaknesses: ['Ground'], resistances: ['Electric', 'Flying', 'Steel'], immunities: [] },
  Grass: { nameIt: 'Erba', color: '#0f0', weaknesses: ['Fire', 'Ice', 'Poison', 'Flying', 'Bug'], resistances: ['Water', 'Electric', 'Grass', 'Ground'], immunities: [] },
  Ice: { nameIt: 'Ghiaccio', color: '#0ff', weaknesses: ['Fire', 'Fight', 'Rock', 'Steel'], resistances: ['Ice'], immunities: [] },
  Fight: { nameIt: 'Lotta', color: '#c00', weaknesses: ['Flying', 'Psychic', 'Fairy'], resistances: ['Bug', 'Rock', 'Dark'], immunities: [] },
  Poison: { nameIt: 'Veleno', color: '#a0a', weaknesses: ['Ground', 'Psychic'], resistances: ['Grass', 'Fight', 'Poison', 'Bug', 'Fairy'], immunities: [] },
  Ground: { nameIt: 'Terra', color: '#ca0', weaknesses: ['Water', 'Grass', 'Ice'], resistances: ['Poison', 'Rock'], immunities: ['Electric'] },
  Flying: { nameIt: 'Volante', color: '#8af', weaknesses: ['Electric', 'Ice', 'Rock'], resistances: ['Grass', 'Fight', 'Bug'], immunities: ['Ground'] },
  Psychic: { nameIt: 'Psico', color: '#f0a', weaknesses: ['Bug', 'Ghost', 'Dark'], resistances: ['Fight', 'Psychic'], immunities: [] },
  Bug: { nameIt: 'Coleottero', color: '#8a0', weaknesses: ['Fire', 'Flying', 'Rock'], resistances: ['Grass', 'Fight', 'Ground'], immunities: [] },
  Rock: { nameIt: 'Roccia', color: '#a80', weaknesses: ['Water', 'Grass', 'Fight', 'Ground', 'Steel'], resistances: ['Normal', 'Fire', 'Poison', 'Flying'], immunities: [] },
  Ghost: { nameIt: 'Spettro', color: '#64a', weaknesses: ['Ghost', 'Dark'], resistances: ['Poison', 'Bug'], immunities: ['Normal', 'Fight'] },
  Dragon: { nameIt: 'Drago', color: '#60f', weaknesses: ['Ice', 'Dragon', 'Fairy'], resistances: ['Fire', 'Water', 'Electric', 'Grass'], immunities: [] },
  Dark: { nameIt: 'Buio', color: '#444', weaknesses: ['Fight', 'Bug', 'Fairy'], resistances: ['Ghost', 'Dark'], immunities: ['Psychic'] },
  Steel: { nameIt: 'Acciaio', color: '#aaa', weaknesses: ['Fire', 'Fight', 'Ground'], resistances: ['Normal', 'Grass', 'Ice', 'Flying', 'Psychic', 'Bug', 'Rock', 'Dragon', 'Steel', 'Fairy'], immunities: ['Poison'] },
  Fairy: { nameIt: 'Folletto', color: '#f8c', weaknesses: ['Poison', 'Steel'], resistances: ['Fight', 'Bug', 'Dark'], immunities: ['Dragon'] },
  Typeless: { nameIt: 'Senza Tipo', color: '#777', weaknesses: [], resistances: [], immunities: [] },
} as unknown as TypeChart;

function makeSpecies(
  id: string,
  types: PokemonSpecies['types'] = ['Normal'],
  overrides: Partial<PokemonSpecies> = {},
): PokemonSpecies {
  return {
    id,
    dexNumber: 1,
    name: id,
    types,
    baseHp: 6,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 10,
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

function makeMon(
  id: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId: id,
    speciesId: 'testmon',
    nickname: id,
    rank: 'starter',
    nature: 'hardy',
    abilityId: 'static',
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 3,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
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
    currentHp: 10,
    currentWill: 5,
    statuses: [],
    knownMoveIds: [],
    trainingPoints: 0,
    loyalty: 2,
    happiness: 2,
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

const ITEMS_MAP: Record<string, ItemData> = {
  ombrello: {
    id: 'ombrello',
    nameIt: 'Ombrello',
    category: 'held',
    price: 500,
    effectIt: 'Annulla gli effetti di Pioggia e Sole.',
  },
  baccarancia: {
    id: 'baccarancia',
    nameIt: 'Baccarancia',
    category: 'berry',
    price: 100,
    effectIt: 'Cura 1 PS.',
  },
};

describe('Corebook v3.0 ability, weather & environment fixes', () => {
  describe('1. Weather EoR single tick & negation (Rain Dish / Solar Power / Cloud Nine / Utility Umbrella)', () => {
    it('heals Rain Dish once in rain and negates it under Air Lock or Utility Umbrella', () => {
      const lotad = makeMon('lotad', { abilityId: 'rain-dish', currentHp: 6 });
      const species = makeSpecies('lotad', ['Water', 'Grass']);

      const normalRain = processEndOfRoundStatuses(lotad, species, 'videogame', {
        weather: 'rain',
        activePokemon: [lotad],
      });
      expect(normalRain.updatedPokemon.currentHp).toBe(7);

      const rayquaza = makeMon('rayquaza', { abilityId: 'riparo' });
      const negatedByAirLock = processEndOfRoundStatuses(
        lotad,
        species,
        'videogame',
        {
          weather: 'rain',
          activePokemon: [lotad, rayquaza],
        },
      );
      expect(negatedByAirLock.updatedPokemon.currentHp).toBe(6);

      const umbrellaLotad = makeMon('lotad-umb', {
        abilityId: 'rain-dish',
        currentHp: 6,
        heldItem: 'ombrello',
      });
      const negatedByUmbrella = processEndOfRoundStatuses(
        umbrellaLotad,
        species,
        'videogame',
        {
          weather: 'rain',
          activePokemon: [umbrellaLotad],
          itemsMap: ITEMS_MAP,
        },
      );
      expect(negatedByUmbrella.updatedPokemon.currentHp).toBe(6);
    });

    it('damages Solar Power once in sunny weather and negates it under Air Lock or Utility Umbrella (while Cloud Nine is subject-only)', () => {
      const charizard = makeMon('charizard', {
        abilityId: 'solar-power',
        currentHp: 8,
      });
      const species = makeSpecies('charizard', ['Fire', 'Flying']);

      const sunnyRes = processEndOfRoundStatuses(
        charizard,
        species,
        'videogame',
        {
          weather: 'sunny',
          activePokemon: [charizard],
        },
      );
      expect(sunnyRes.updatedPokemon.currentHp).toBe(7);

      const rayquaza = makeMon('rayquaza', { abilityId: 'riparo' });
      const airLockRes = processEndOfRoundStatuses(
        charizard,
        species,
        'videogame',
        {
          weather: 'sunny',
          activePokemon: [charizard, rayquaza],
        },
      );
      expect(airLockRes.updatedPokemon.currentHp).toBe(8);

      // Cloud Nine (Antimeteo) protects its bearer from hail/sandstorm damage
      const golduck = makeMon('golduck', {
        abilityId: 'antimeteo',
        currentHp: 8,
      });
      const sandRes = processEndOfRoundStatuses(
        golduck,
        makeSpecies('golduck', ['Water']),
        'videogame',
        {
          weather: 'sandstorm',
          activePokemon: [golduck],
        },
      );
      expect(sandRes.updatedPokemon.currentHp).toBe(8);
    });
  });

  describe('2. EnvChallengeId union & Underwater / Elevated Platforms / Sewer formulas', () => {
    it('exposes all 16 Corebook v3.0 challenges in EnvChallengeId and ENV_CHALLENGE_CONFIGS', () => {
      const expectedIds: EnvChallengeId[] = [
        'none',
        'enchanted-flowers',
        'sewer',
        'dense-jungle',
        'elevated-platforms',
        'sprinklers',
        'fog-darkness',
        'mud',
        'underwater',
        'on-fire',
        'electric-discharges',
        'pokemon-graveyard',
        'minefield',
        'healing-zones',
        'shattered-world',
        'final-destination',
      ];
      for (const id of expectedIds) {
        expect(ENV_CHALLENGE_CONFIGS[id]).toBeDefined();
      }
    });

    it('scales Underwater difficulty by +2 successes per round and marks faintImmediately on failure', () => {
      const pikachu = makeMon('pika', {
        attributes: {
          strength: 2,
          dexterity: 2,
          vitality: 2,
          special: 2,
          insight: 2,
        },
        skills: {
          brawl: 0,
          channel: 0,
          clash: 0,
          evasion: 0,
          alert: 0,
          athletic: 0,
          nature: 0,
          stealth: 0,
          etiquette: 0,
          intimidate: 0,
          perform: 0,
        },
      });
      const species = makeSpecies('pikachu', ['Electric']);

      const r1 = rollEnvChallengeEndOfRound(
        { ...pikachu, underwaterRounds: 0 },
        species,
        'underwater',
        () => 0.1,
      );
      expect(r1.nextUnderwaterRounds).toBe(1);
      expect(r1.triggered).toBe(true);
      expect(r1.faintImmediately).toBe(true);
      expect(r1.damageToApply).toBe(2);
      expect(r1.summaryIt).toContain('0/2');

      const r2 = rollEnvChallengeEndOfRound(
        { ...pikachu, underwaterRounds: 1 },
        species,
        'underwater',
        () => 0.1,
      );
      expect(r2.nextUnderwaterRounds).toBe(2);
      expect(r2.faintImmediately).toBe(true);
      expect(r2.summaryIt).toContain('0/4');
    });

    it('returns 2 Neutral damage on Elevated Platforms failure with null statusToApply', () => {
      const mon = makeMon('eevee');
      const species = makeSpecies('eevee', ['Normal']);
      const res = rollEnvChallengeEndOfRound(
        mon,
        species,
        'elevated-platforms',
        () => 0.1,
      );
      expect(res.triggered).toBe(true);
      expect(res.statusToApply).toBeNull();
      expect(res.damageToApply).toBe(2);
    });

    it('blocks Sewer poison via Misty Terrain when inflictStatus receives terrain context', () => {
      const mon = makeMon('eevee');
      const species = makeSpecies('eevee', ['Normal']);
      const envRes = rollEnvChallengeEndOfRound(mon, species, 'sewer', () => 0.99);
      expect(envRes.statusToApply).toBe('poison');

      const inflicted = inflictStatus(mon, species, 'poison', {
        terrain: 'misty',
      });
      expect(inflicted.applied).toBe(false);
      expect(inflicted.blockedReason).toContain('Nebbioso');
    });
  });

  describe('3. Newly wired environmental challenge mechanics & Master override', () => {
    it('applies fog-darkness low-accuracy penalty, electric-discharges Electric damage bonus (+1), and mud dexterity penalty (-1)', () => {
      const attacker = makeMon('pika');
      const attackerSpecies = makeSpecies('pikachu', ['Electric']);
      const defender = makeMon('rattata');
      const defenderSpecies = makeSpecies('rattata', ['Normal']);
      const move = makeMove({
        id: 'tuonoshock',
        nameIt: 'Tuonoshock',
        type: 'Electric',
        category: 'Special',
        power: 2,
        accuracyAttributes: ['dexterity'],
        accuracySkills: ['channel'],
        damageAttributes: ['special'],
      });

      const clearAcc = calculateAccuracyPool({
        attacker,
        attackerSpecies,
        defender,
        move,
        actionNumber: 1,
        defenseMode: 'videogame',
      });
      const fogAcc = calculateAccuracyPool({
        attacker,
        attackerSpecies,
        defender,
        move,
        actionNumber: 1,
        defenseMode: 'videogame',
        envChallenge: 'fog-darkness',
      });
      expect(fogAcc.lowAccuracyPenalty).toBe(clearAcc.lowAccuracyPenalty + 1);
      expect(fogAcc.removedSuccesses).toBe(clearAcc.removedSuccesses + 1);

      const mudAcc = calculateAccuracyPool({
        attacker,
        attackerSpecies,
        defender,
        move,
        actionNumber: 1,
        defenseMode: 'videogame',
        envChallenge: 'mud',
      });
      expect(mudAcc.dicePool).toBe(clearAcc.dicePool - 1);

      const normalDmg = calculateDamagePool(
        {
          attacker,
          attackerSpecies,
          defender,
          defenderSpecies,
          move,
          defenseMode: 'videogame',
        },
        TYPE_CHART,
      );
      const elecDmg = calculateDamagePool(
        {
          attacker,
          attackerSpecies,
          defender,
          defenderSpecies,
          move,
          defenseMode: 'videogame',
          envChallenge: 'electric-discharges',
        },
        TYPE_CHART,
      );
      expect(elecDmg.finalDicePool).toBe(normalDmg.finalDicePool + 1);
    });

    it('wires final-destination reaction block and berry block, with Master override bypass', () => {
      const attackerSpecies = makeSpecies('rattata', ['Normal']);
      const defender = makeMon('eevee', {
        currentHp: 2,
        heldItem: 'baccarancia',
      });
      const defenderSpecies = makeSpecies('eevee', ['Normal']);
      const move = makeMove();

      const blockedReaction = resolveReaction(
        'evasion',
        defender,
        defenderSpecies,
        attackerSpecies,
        1,
        move,
        'videogame',
        TYPE_CHART,
        { envChallenge: 'final-destination' },
      );
      expect(blockedReaction.allowed).toBe(false);
      expect(blockedReaction.dicePool).toBe(0);

      const overrideReaction = resolveReaction(
        'evasion',
        defender,
        defenderSpecies,
        attackerSpecies,
        1,
        move,
        'videogame',
        TYPE_CHART,
        {
          envChallenge: 'final-destination',
          masterOverride: true,
        },
      );
      expect(overrideReaction.allowed).toBe(true);
      expect(overrideReaction.dicePool).toBeGreaterThan(0);

      const blockedBerry = tryTriggerHeldBerry(
        defender,
        defenderSpecies,
        'videogame',
        ITEMS_MAP,
        { envChallenge: 'final-destination' },
      );
      expect(blockedBerry.triggered).toBe(false);

      const overrideBerry = tryTriggerHeldBerry(
        defender,
        defenderSpecies,
        'videogame',
        ITEMS_MAP,
        { envChallenge: 'final-destination', masterOverride: true },
      );
      expect(overrideBerry.triggered).toBe(true);
    });

    it('wires pokemon-graveyard auto-flee, minefield entry damage, healing-zones, and shattered-world', () => {
      const mon = makeMon('eevee');
      const species = makeSpecies('eevee', ['Normal']);
      const foe = makeMon('gengar');

      const fleeRes = rollFleeAttempt(mon, foe, () => 0.1, {
        runnerSpecies: species,
        envChallenge: 'pokemon-graveyard',
      });
      expect(fleeRes.escaped).toBe(true);

      const minefieldEntry = resolveEntryHazardsOnSwitch(
        mon,
        species,
        [],
        TYPE_CHART,
        'videogame',
        { envChallenge: 'minefield' },
      );
      expect(minefieldEntry.totalDamage).toBe(1);
      expect(minefieldEntry.updatedPokemon.currentHp).toBe(9);

      const healRes = resolveHealingZoneAction(
        'healing-zones',
        makeMon('hurt', { currentHp: 5 }),
        species,
        'heal_hp',
      );
      expect(healRes.ok).toBe(true);
      expect(healRes.healedHp).toBe(2);
      expect(healRes.updatedPokemon.currentHp).toBe(7);

      const randomTarget = resolveShatteredWorldRandomTarget(
        'shattered-world',
        ['a', 'b', 'c'],
        () => 0.5,
      );
      expect(randomTarget.randomized).toBe(true);
      expect(randomTarget.target).toBe('b');
    });
  });

  describe('4. AbilityFieldContext (Neutralizing Gas, ally veils, Bad Dreams, Unnerve)', () => {
    it('suppresses status immunity under Neutralizing Gas and grants ally Sweet Veil sleep immunity', () => {
      const target = makeMon('target', { abilityId: 'insonnia' });
      const weezing = makeMon('weezing', { abilityId: 'gas-reagente' });
      const species = makeSpecies('target', ['Normal']);

      const suppressed = inflictStatus(target, species, 'sleep', {
        fieldContext: { opponents: [weezing] },
      });
      expect(suppressed.applied).toBe(true);

      const slurpuff = makeMon('slurpuff', { abilityId: 'dolcevelo' });
      const allyTarget = makeMon('ally', { abilityId: 'static' });
      const protectedByVeil = inflictStatus(allyTarget, species, 'sleep', {
        fieldContext: { allies: [slurpuff] },
      });
      expect(protectedByVeil.applied).toBe(false);
    });

    it('applies Bad Dreams EoR damage to Comatose foes', () => {
      const darkrai = makeMon('darkrai', { abilityId: 'sogniamari' });
      const komala = makeMon('komala', {
        abilityId: 'sonno-assoluto',
        currentHp: 10,
      });
      const species = makeSpecies('komala', ['Normal']);

      const res = processEndOfRoundStatuses(komala, species, 'videogame', {
        activePokemon: [komala, darkrai],
        opposingPokemon: [darkrai],
      });
      expect(res.updatedPokemon.currentHp).toBe(9);
      expect(res.events.some((e) => e.includes('Sogniamari'))).toBe(true);
    });

    it('blocks held berry activation when an opponent has Unnerve (Agitazione)', () => {
      const ekans = makeMon('ekans', { abilityId: 'agitazione' });
      const victim = makeMon('eevee', {
        currentHp: 2,
        heldItem: 'baccarancia',
      });
      const species = makeSpecies('eevee', ['Normal']);

      const blocked = tryTriggerHeldBerry(
        victim,
        species,
        'videogame',
        ITEMS_MAP,
        { opposingPokemon: [ekans] },
      );
      expect(blocked.triggered).toBe(false);
      expect(blocked.logText).toContain('Agitazione');
    });
  });

  describe('5. Extreme Weather, Stance Change, Ice Face, Defiant/Competitive & Wake-Up Slap', () => {
    it('clears extreme weather on setter switch-out/KO unless another setter remains, and blocks weather activation under Air Lock', () => {
      const groudon = makeMon('groudon', { abilityId: 'terra-estrema' });
      const kyogre = makeMon('kyogre', { abilityId: 'mare-primordiale' });
      const rayquaza = makeMon('rayquaza', { abilityId: 'riparo' });

      const cleared = resolveExtremeWeatherOnSwitchOut({
        leavingPokemon: groudon,
        leavingCombatantRefId: 'groudon',
        currentWeather: 'harsh-sunlight',
        extremeWeatherOwnerId: 'groudon',
        remainingActivePokemons: [makeMon('pika')],
      });
      expect(cleared.shouldClearWeather).toBe(true);
      expect(cleared.nextWeather).toBe('none');

      const keptByOtherSetter = resolveExtremeWeatherOnSwitchOut({
        leavingPokemon: groudon,
        leavingCombatantRefId: 'groudon',
        currentWeather: 'harsh-sunlight',
        extremeWeatherOwnerId: 'groudon',
        remainingActivePokemons: [
          makeMon('groudon-2', { abilityId: 'terra-estrema' }),
        ],
      });
      expect(keptByOtherSetter.shouldClearWeather).toBe(false);

      expect(
        canOverwriteWeather('harsh-sunlight', 'rain', {
          activePokemon: [groudon, kyogre],
        }).allowed,
      ).toBe(false);
      expect(
        canOverwriteWeather('none', 'rain', {
          activePokemon: [rayquaza],
        }).allowed,
      ).toBe(false);
      expect(
        canOverwriteWeather('none', 'rain', {
          activePokemon: [rayquaza],
          masterOverride: true,
        }).allowed,
      ).toBe(true);
    });

    it('locks Stance Change for the round and restores Ice Face at EoR under hail or snow', () => {
      const aegislash = makeMon('aegislash', {
        abilityId: 'accendilotta',
        bladeFormeActive: false,
      });
      const lockRes = lockStanceForRound(aegislash, true, 3);
      expect(lockRes.updatedPokemon.stanceLockedRound).toBe(3);
      expect(lockRes.updatedPokemon.bladeFormeActive).toBe(true);

      const stanceRes = resolveStanceChangeBeforeMove(
        lockRes.updatedPokemon,
        makeMove({ id: 'scudo-reale', nameIt: 'Scudo Reale', category: 'Support' }),
        { currentRound: 3 },
      );
      expect(stanceRes.changed).toBe(false);
      expect(stanceRes.logText).toBeTruthy();

      const eiscue = makeMon('eiscue', {
        abilityId: 'gelofaccia',
        iceFaceBroken: true,
        iceFaceHailRounds: 0,
      });
      // Break round end-of-round tick does NOT restore immediately
      const hailTick1 = advanceIceFaceEndOfRound(eiscue, 'hail');
      expect(hailTick1.restored).toBe(false);
      expect(hailTick1.updatedPokemon.iceFaceBroken).toBe(true);
      expect(hailTick1.updatedPokemon.iceFaceHailRounds).toBe(1);

      // Next full round under hail restores Ice Face
      const hailRestored = advanceIceFaceEndOfRound(hailTick1.updatedPokemon, 'hail');
      expect(hailRestored.restored).toBe(true);
      expect(hailRestored.updatedPokemon.iceFaceBroken).toBe(false);

      const snowTick1 = advanceIceFaceEndOfRound(eiscue, 'snow');
      expect(snowTick1.restored).toBe(false);
      const snowRestored = advanceIceFaceEndOfRound(snowTick1.updatedPokemon, 'snow');
      expect(snowRestored.restored).toBe(true);
      expect(snowRestored.updatedPokemon.iceFaceBroken).toBe(false);
    });

    it('persists Defiant / Competitive once-per-battle flags immutably without mutating input PokemonInstance', () => {
      const bisharp = makeMon('bisharp', { abilityId: 'agonismo' });
      const foe = makeMon('foe', { abilityId: 'prepotenza' });
      const arena = createEmptyArenaState();

      const res = applyStatDeltaMapWithAbilitiesResult({
        arena,
        targetSide: 'defender',
        targetPokemon: bisharp,
        sourcePokemon: foe,
        changes: { strength: -1 },
        isSelfInflicted: false,
        logs: [],
      });

      expect(bisharp.defiantTriggered).toBeUndefined();
      expect(res.updatedTargetPokemon?.defiantTriggered).toBe(true);
      expect(res.arena.defenderModifiers.strength).toBe(1); // -1 + 2

      // Second drop with stacking should NOT re-trigger Defiant
      const res2 = applyStatDeltaMapWithAbilitiesResult({
        arena: res.arena,
        targetSide: 'defender',
        targetPokemon: res.updatedTargetPokemon,
        sourcePokemon: foe,
        changes: { strength: -1 },
        isSelfInflicted: false,
        stacking: true,
        logs: [],
      });
      expect(res2.arena.defenderModifiers.strength).toBe(0);

      const cleaned = cleanPokemonOnSwitchOut({
        ...res.updatedTargetPokemon!,
        underwaterRounds: 3,
      });
      expect(cleaned.underwaterRounds).toBeUndefined();
      expect(cleaned.defiantTriggered).toBe(true);

      let callbackUpdated: PokemonInstance | undefined;
      applyStatDeltaMapWithAbilities({
        arena,
        targetSide: 'defender',
        targetPokemon: makeMon('milotic', { abilityId: 'tenacia' }),
        sourcePokemon: foe,
        changes: { special: -1 },
        isSelfInflicted: false,
        logs: [],
        onTargetPokemonUpdated: (u: PokemonInstance) => {
          callbackUpdated = u;
        },
      });
      expect(callbackUpdated?.competitiveTriggered).toBe(true);
    });

    it('wires Wake-Up Slap +2 bonus against Comatose without curing Comatose', () => {
      const attacker = makeMon('machamp');
      const komala = makeMon('komala', { abilityId: 'sonno-assoluto' });
      const move = makeMove({
        id: 'svegliopacca',
        nameIt: 'Svegliopacca',
        type: 'Fight',
      });

      const spec = getMoveFormulaSpec('svegliopacca');
      expect(spec?.resolveDynamicBonus).toBeDefined();
      const bonus = spec!.resolveDynamicBonus!(
        {
          attacker,
          defender: komala,
          move,
          attackerSpecies: makeSpecies('machamp', ['Fight']),
          defenderSpecies: makeSpecies('komala', ['Normal']),
          attackerDexterity: 3,
          defenderDexterity: 3,
          weather: 'none',
          terrain: 'none',
        },
        {
          resolvedAttackerMaxHp: 10,
          resolvedDefenderMaxHp: 10,
        },
      );
      expect(bonus?.bonusDice).toBe(2);

      const postMove = resolvePostMoveEffects({
        move,
        attacker,
        defender: komala,
        damageDealt: 3,
      });
      expect(postMove.cureDefenderStatuses ?? []).not.toContain('sleep');
      expect(komala.abilityId).toBe('sonno-assoluto');
    });

    it('passes activePokemon in entry ability weather checks and locks stance / clears extreme weather in resolveCombatHitResolutionState', () => {
      const groudon = makeMon('groudon', {
        abilityId: 'terra-estrema',
        currentHp: 1,
      });
      const rayquaza = makeMon('rayquaza', { abilityId: 'riparo' });
      const pelipper = makeMon('pelipper', { abilityId: 'piovischio' });
      const aegislash = makeMon('aegislash', {
        abilityId: 'accendilotta',
        bladeFormeActive: false,
      });
      const prompt: PendingEntryAbilityPrompt = {
        id: 'entry-drizzle-1',
        combatantRefId: 'pelipper',
        pokemonId: 'pelipper',
        pokemonName: 'pelipper',
        side: 'attacker',
        abilityId: 'piovischio',
        abilityNameIt: 'Piovischio',
        effectKind: 'weather',
        weather: 'rain',
        summaryIt: 'Attiva Pioggia.',
      };
      const baseArena = {
        ...createEmptyArenaState(),
        round: 2,
        attackerId: 'aegislash',
        defenderId: 'groudon',
        pendingEntryAbilities: [prompt],
        battlefield: {
          ...createEmptyArenaState().battlefield!,
          extremeWeatherOwnerId: 'groudon',
        },
      };

      // Under Air Lock (Riparo), Drizzle cannot activate Rain from clear weather
      const blockedByAirLock = applyEntryAbilityPromptInArena({
        arena: baseArena,
        weather: 'none',
        promptId: prompt.id,
        options: {
          actorPokemon: pelipper,
          opponentPokemon: rayquaza,
          opponentPokemonsByRef: { rayquaza },
        },
      });
      expect(blockedByAirLock.nextWeather).toBe('none');

      const hitRes = resolveCombatHitResolutionState({
        arena: baseArena,
        weather: 'harsh-sunlight',
        payload: {
          attackerPokemon: aegislash,
          defenderPokemon: { ...groudon, currentHp: 0 },
          attackerSpecies: makeSpecies('aegislash', ['Steel', 'Ghost']),
          defenderSpecies: makeSpecies('groudon', ['Ground']),
          move: makeMove({ category: 'Physical' }),
          netDamage: 5,
          defenderHpBeforeHit: 1,
        },
      });
      expect(hitRes.attackerPokemon?.stanceLockedRound).toBe(2);
      expect(hitRes.nextWeather).toBe('none');
    });

    it('respects Air Lock on Solar Beam two-turn charge check', () => {
      const venusaur = makeMon('venusaur');
      const rayquaza = makeMon('rayquaza', { abilityId: 'riparo' });
      const solarBeam = makeMove({
        id: 'solarraggio',
        nameIt: 'Solarraggio',
        type: 'Grass',
        category: 'Special',
      });

      const instantSun = evaluateTwoTurnMoveStart({
        move: solarBeam,
        subject: venusaur,
        weather: 'sunny',
        activePokemon: [venusaur],
      });
      expect(instantSun.skipCharge).toBe(true);

      const blockedByAirLock = evaluateTwoTurnMoveStart({
        move: solarBeam,
        subject: venusaur,
        weather: 'sunny',
        activePokemon: [venusaur, rayquaza],
      });
      expect(blockedByAirLock.skipCharge).toBe(false);
    });
  });
});
