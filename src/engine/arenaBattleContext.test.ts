import { describe, expect, it } from 'vitest';
import type { MoveData, PokemonSpecies, TypeChart } from '../types/data';
import type { PokemonInstance } from '../types/entities';
import {
  isLucelunareMove,
  isMattindoroMove,
  resolveMoveHealAmount,
} from './arenaActionRules';
import {
  calculateAccuracyPool,
  getMoveEffectivenessPreview,
  resolveReaction,
} from './combat';
import {
  resolveClashContactEffects,
  resolveTargetSecondaryEffects,
} from './combatEffects';
import { createEmptyArenaState } from '../services/roomHelpers/normalize';
import { resolveCombatHitResolutionState } from '../services/roomHelpers/combat';

const MINI_TYPE_CHART: TypeChart = {
  Normal: {
    nameIt: 'Normale',
    color: '#A8A77A',
    weaknesses: ['Fighting'],
    resistances: [],
    immunities: ['Ghost'],
  },
  Electric: {
    nameIt: 'Elettro',
    color: '#F7D02C',
    weaknesses: ['Ground'],
    resistances: ['Electric', 'Flying', 'Steel'],
    immunities: [],
  },
  Grass: {
    nameIt: 'Erba',
    color: '#7AC74C',
    weaknesses: ['Fire', 'Ice', 'Poison', 'Flying', 'Bug'],
    resistances: ['Water', 'Electric', 'Grass', 'Ground'],
    immunities: [],
  },
  Water: {
    nameIt: 'Acqua',
    color: '#6390F0',
    weaknesses: ['Electric', 'Grass'],
    resistances: ['Fire', 'Water', 'Ice', 'Steel'],
    immunities: [],
  },
  Fairy: {
    nameIt: 'Folletto',
    color: '#D685AD',
    weaknesses: ['Poison', 'Steel'],
    resistances: ['Fighting', 'Bug', 'Dark'],
    immunities: ['Dragon'],
  },
  Psychic: {
    nameIt: 'Psico',
    color: '#F95587',
    weaknesses: ['Bug', 'Ghost', 'Dark'],
    resistances: ['Fighting', 'Psychic'],
    immunities: [],
  },
  Dark: {
    nameIt: 'Buio',
    color: '#705746',
    weaknesses: ['Fighting', 'Bug', 'Fairy'],
    resistances: ['Ghost', 'Dark'],
    immunities: ['Psychic'],
  },
  Ground: {
    nameIt: 'Terra',
    color: '#E2BF65',
    weaknesses: ['Water', 'Grass', 'Ice'],
    resistances: ['Poison', 'Rock'],
    immunities: ['Electric'],
  },
  Dragon: {
    nameIt: 'Drago',
    color: '#6F35FC',
    weaknesses: ['Ice', 'Dragon', 'Fairy'],
    resistances: ['Fire', 'Water', 'Electric', 'Grass'],
    immunities: [],
  },
} as unknown as TypeChart;

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'eevee',
    nickname: 'Eevee',
    rank: 'standard',
    abilityId: 'adattabilita',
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
      clash: 3,
      evasion: 3,
      alert: 3,
      nature: 3,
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

function makeMove(overrides: Partial<MoveData> = {}): MoveData {
  return {
    id: 'campopulsar',
    name: 'Terrain Pulse',
    nameIt: 'Campopulsar',
    type: 'Normal',
    category: 'Special',
    power: 2,
    accuracyAttributes: ['special'],
    accuracySkills: ['nature'],
    damageAttributes: ['special'],
    target: 'single',
    effectIt: 'Cambia tipo con il Campo.',
    ...overrides,
  };
}

describe('Engine Arena battle context integration', () => {
  describe('resolveMoveHealAmount for Mattindoro and Lucelunare', () => {
    it('identifies Mattindoro and Lucelunare move IDs', () => {
      expect(isMattindoroMove('mattindoro')).toBe(true);
      expect(isMattindoroMove('morning-sun')).toBe(true);
      expect(isLucelunareMove('lucelunare')).toBe(true);
      expect(isLucelunareMove('moonlight')).toBe(true);
    });

    it('scales Mattindoro and Lucelunare by weather and night timeOfDay', () => {
      expect(
        resolveMoveHealAmount({ id: 'mattindoro', healHp: 3 }, 'sunny'),
      ).toBe(5);
      expect(
        resolveMoveHealAmount({ id: 'mattindoro', healHp: 3 }, 'hail'),
      ).toBe(1);
      expect(
        resolveMoveHealAmount({ id: 'mattindoro', healHp: 3 }, 'none'),
      ).toBe(3);

      expect(
        resolveMoveHealAmount({ id: 'lucelunare' }, 'none', {
          timeOfDay: 'night',
        }),
      ).toBe(5);
      expect(
        resolveMoveHealAmount({ id: 'lucelunare' }, 'sunny', {
          timeOfDay: 'day',
        }),
      ).toBe(5);
      expect(
        resolveMoveHealAmount({ id: 'lucelunare' }, 'sandstorm', {
          timeOfDay: 'night',
        }),
      ).toBe(1);
      expect(
        resolveMoveHealAmount({ id: 'lucelunare' }, 'none', {
          timeOfDay: 'day',
        }),
      ).toBe(3);
    });
  });

  describe('combatEffects status context wiring', () => {
    it('blocks guaranteed and chance statuses under Campo Nebbioso and Campo Elettrico in resolveTargetSecondaryEffects', () => {
      const attacker = makePokemon({ nickname: 'Attacker' });
      const target = makePokemon({ instanceId: 'def-1', nickname: 'Target' });
      const targetSpecies = makeSpecies({ types: ['Normal'] });

      const guaranteedRes = resolveTargetSecondaryEffects({
        move: makeMove({
          id: 'fuocofatuo',
          nameIt: 'Fuocofatuo',
          category: 'Support',
          guaranteedStatus: 'burn1',
        }),
        attacker,
        target,
        targetSpecies,
        weather: 'none',
        terrain: 'misty',
        attackerModifiers: {},
        targetModifiers: {},
      });
      expect(guaranteedRes.updatedTarget.statuses).toHaveLength(0);
      expect(
        guaranteedRes.notes.some((n) => /Campo Nebbioso/i.test(n)),
      ).toBe(true);

      const chanceRes = resolveTargetSecondaryEffects({
        move: makeMove({
          id: 'cantodolce',
          nameIt: 'Canto',
          category: 'Special',
        }),
        attacker,
        target,
        targetSpecies,
        weather: 'none',
        terrain: 'electric',
        attackerModifiers: {},
        targetModifiers: {},
        chanceResults: [
          {
            descriptionIt: 'Sonno',
            status: 'sleep',
            roll: { dice: [6], triggered: true },
          },
        ],
      });
      expect(chanceRes.updatedTarget.statuses).toHaveLength(0);
      expect(chanceRes.notes.some((n) => /Campo Elettrico/i.test(n))).toBe(true);
    });

    it('respects Campo Nebbioso in resolveClashContactEffects', () => {
      const attacker = makePokemon({
        instanceId: 'atk-1',
        nickname: 'Machop',
        abilityId: 'dentistretti',
      });
      const defender = makePokemon({
        instanceId: 'def-1',
        nickname: 'Pikachu',
        abilityId: 'statico',
      });
      const species = makeSpecies({ types: ['Normal'] });
      const contactMove = makeMove({
        id: 'azione',
        nameIt: 'Azione',
        category: 'Physical',
      });

      const res = resolveClashContactEffects({
        move: contactMove,
        attacker,
        attackerSpecies: species,
        defender,
        defenderSpecies: species,
        actualDamage: 1,
        rng: () => 0.99, // triggers Statico (6 on d6)
        terrain: 'misty',
        weather: 'none',
      });
      expect(res.updatedAttacker.statuses).toHaveLength(0);
    });
  });

  describe('combat.ts Campopulsar terrain typing', () => {
    it('resolves Campopulsar effectiveness in getMoveEffectivenessPreview and Clash resolveReaction', () => {
      const campopulsar = makeMove({ id: 'campopulsar', type: 'Normal' });
      const waterDefender = makePokemon({ instanceId: 'w-1', nickname: 'Squirtle' });
      const waterSpecies = makeSpecies({
        id: 'squirtle',
        name: 'Squirtle',
        types: ['Water'],
      });
      const groundSpecies = makeSpecies({
        id: 'diglett',
        name: 'Diglett',
        types: ['Ground'],
      });
      const attacker = makePokemon({ instanceId: 'a-1', nickname: 'Porygon' });
      const attackerSpecies = makeSpecies({ types: ['Normal'] });

      const electricPreview = getMoveEffectivenessPreview(
        campopulsar,
        waterDefender,
        waterSpecies,
        MINI_TYPE_CHART,
        { weather: 'none', terrain: 'electric' },
      );
      expect(electricPreview.tag).toBe('super');

      const immuneGroundPreview = getMoveEffectivenessPreview(
        campopulsar,
        waterDefender,
        groundSpecies,
        MINI_TYPE_CHART,
        { weather: 'none', terrain: 'electric' },
      );
      expect(immuneGroundPreview.immune).toBe(true);

      // Clash reaction: Campopulsar under Electric Terrain vs Water defender deals 2 clash damage (1 + 1 SE)
      const clashRes = resolveReaction(
        'clash',
        waterDefender,
        waterSpecies,
        attackerSpecies,
        1,
        campopulsar,
        'videogame',
        MINI_TYPE_CHART,
        {
          attacker,
          clashMove: campopulsar,
          weather: 'none',
          terrain: 'electric',
        },
        () => 0.99,
      );
      expect(clashRes.succeeded).toBe(true);
      expect(clashRes.clashDamageToDefender).toBe(2);
    });

    it('uses terrain-matched Campopulsar type in calculateAccuracyPool for Tera first-move bonus', () => {
      const attacker = makePokemon({ instanceId: 'a-1', nickname: 'Porygon' });
      const attackerSpecies = makeSpecies({ types: ['Normal'] });
      const defender = makePokemon({ instanceId: 'd-1', nickname: 'Squirtle' });
      const campopulsar = makeMove({ id: 'campopulsar', type: 'Normal' });

      const noTerrain = calculateAccuracyPool({
        attacker,
        attackerSpecies,
        defender,
        move: campopulsar,
        actionNumber: 1,
        defenseMode: 'videogame',
        weather: 'none',
        terrain: 'none',
        attackerTransform: {
          kind: 'terastallize',
          teraType: 'Electric',
        },
      });
      const withElectricTerrain = calculateAccuracyPool({
        attacker,
        attackerSpecies,
        defender,
        move: campopulsar,
        actionNumber: 1,
        defenseMode: 'videogame',
        weather: 'none',
        terrain: 'electric',
        attackerTransform: {
          kind: 'terastallize',
          teraType: 'Electric',
        },
      });
      expect(withElectricTerrain.dicePool).toBeGreaterThanOrEqual(
        noTerrain.dicePool,
      );
    });
  });

  describe('roomHelpers/combat resolveCombatHitResolutionState', () => {
    it('applies Malcomune postMoveEffects.defenderNeutralDamage clamped to minimum 1 HP', () => {
      const attacker = makePokemon({
        instanceId: 'atk-1',
        nickname: 'Misdreavus',
        currentHp: 2,
      });
      const defender = makePokemon({
        instanceId: 'def-1',
        nickname: 'Snorlax',
        currentHp: 3,
      });
      const arena = createEmptyArenaState();

      const res = resolveCombatHitResolutionState({
        arena,
        weather: 'none',
        payload: {
          attackerPokemon: attacker,
          defenderPokemon: defender,
          attackerSide: 'attacker',
          move: makeMove({
            id: 'malcomune',
            nameIt: 'Malcomune',
            category: 'Support',
            power: 0,
          }),
          postMoveEffects: {
            attackerHealHp: 3,
            defenderNeutralDamage: 3,
            nextWeather: null,
            weatherRounds: 0,
            nextTerrain: null,
            terrainRounds: 0,
            clearTerrain: false,
            addAttackerScreen: null,
            screenRounds: 0,
            clearAllScreens: false,
            addDefenderHazard: null,
            clearAttackerHazards: false,
            clearAllHazards: false,
            setAttackerTailwindRounds: 0,
            applyFlinchToDefender: false,
            applyTrappedRoundsToDefender: 0,
            applyLeechSeedToDefender: false,
            clearAttackerLeechSeed: false,
            applyCurseToDefender: false,
            clearAttackerTrapped: false,
            attackerSelfHpCost: 0,
            resetAllStatModifiers: false,
            resetDefenderStatModifiers: false,
            triggersPivotSwitch: false,
            passesStatBoosts: false,
            eventsIt: ['Malcomune: 3 danni neutrali'],
          },
        },
      });

      expect(res.defenderPokemon?.currentHp).toBe(1);
    });
  });
});
