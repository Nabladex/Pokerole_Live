import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import {
  createDefaultTurnTracker,
  resolveBattleSides,
  type ExtremeWeatherBattlefieldState,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  createClearedBattlefield,
  createEmptyArenaState,
  type EndRoundCommitPayload,
} from '../../services/roomHelpers';
import type {
  BattlefieldState,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
  WeatherId,
} from '../../types';
import {
  executeArenaEndRound,
  type UseArenaEndRoundParams,
} from './useArenaEndRound';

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
  };
}

function makeMon(
  instanceId: string,
  speciesId: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId,
    nickname: instanceId,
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
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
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

function runEndRound(opts: {
  attacker: PokemonInstance;
  defender: PokemonInstance;
  attackerSpecies: PokemonSpecies;
  defenderSpecies: PokemonSpecies;
  weather?: WeatherId;
  battlefield?: Partial<BattlefieldState> & {
    extremeWeatherOwnerId?: string | null;
  };
  extraCombatants?: Record<string, PokemonInstance>;
  extraSpecies?: Record<string, PokemonSpecies>;
}) {
  let committed: EndRoundCommitPayload | null = null;
  const speciesMap: Record<string, PokemonSpecies> = {
    [opts.attackerSpecies.id]: opts.attackerSpecies,
    [opts.defenderSpecies.id]: opts.defenderSpecies,
    ...(opts.extraSpecies ?? {}),
  };
  const combatantsById: Record<string, PokemonInstance | undefined> = {
    [opts.attacker.instanceId]: opts.attacker,
    [opts.defender.instanceId]: opts.defender,
    ...(opts.extraCombatants ?? {}),
  };
  const activeWeather = opts.weather ?? 'none';
  const activeBattlefield = {
    ...createClearedBattlefield(),
    ...(opts.battlefield ?? {}),
  } as BattlefieldState;
  const data = {
    speciesMap,
    typeChart: TYPE_CHART,
    itemsMap: {
      'ombrello-multiuso': {
        id: 'ombrello-multiuso',
        nameIt: 'Ombrello Multiuso',
        category: 'held' as const,
        price: 500,
        effectIt: 'Annulla gli effetti di Pioggia e Sole.',
      },
    },
    movesMap: {},
    abilitiesMap: {},
    naturesMap: {},
  } as unknown as GameData;

  const params: UseArenaEndRoundParams = {
    data,
    activeArena: createEmptyArenaState(),
    activeWeather,
    activeBattlefield,
    activeDefenseMode: 'videogame',
    activeTurnTracker: createDefaultTurnTracker(),
    activeTurnEntry: null,
    canAdvanceCurrentTurn: true,
    trickRoomActive: false,
    attacker: opts.attacker,
    defender: opts.defender,
    attackerRefId: opts.attacker.instanceId,
    defenderRefId: opts.defender.instanceId,
    attackerSpecies: opts.attackerSpecies,
    defenderSpecies: opts.defenderSpecies,
    attackerMaxHp: 12,
    defenderMaxHp: 12,
    combatantsById,
    battleSides: resolveBattleSides({
      attackerId: opts.attacker.instanceId,
      defenderId: opts.defender.instanceId,
      battlefield: activeBattlefield,
    }),
    applyHeldBerryCheck: (pokemon) => ({ pokemon, logText: null }),
    commitEndRoundUnified: async (payload) => {
      committed = payload;
      return { ok: true };
    },
    mutateCombatantPokemon: vi.fn(),
    patchBattlefield: vi.fn(),
    patchLiveBattle: vi.fn(),
    buildHpByRefId: (overrides) => ({
      [opts.attacker.instanceId]: opts.attacker.currentHp,
      [opts.defender.instanceId]: opts.defender.currentHp,
      ...(overrides ?? {}),
    }),
    syncTurnTrackerUpdate: vi.fn(),
    resolveCombatantByRef: (refId) =>
      refId ? (combatantsById[refId] ?? null) : null,
    logCombatEvent: vi.fn(),
    onResetForNewRound: vi.fn(),
    onResetForTurnAdvance: vi.fn(),
  };

  return executeArenaEndRound(params).then(
    () => committed as EndRoundCommitPayload,
  );
}

describe('executeArenaEndRound fixes', () => {
  it('applies Rain Dish (+1 HP) and Solar Power (-1 HP) exactly once and respects Air Lock', async () => {
    const lotad = makeMon('lotad', 'lotad', {
      abilityId: 'rain-dish',
      currentHp: 6,
    });
    const foe = makeMon('foe', 'foe', { abilityId: 'static', currentHp: 10 });
    const res = await runEndRound({
      attacker: lotad,
      defender: foe,
      attackerSpecies: makeSpecies('lotad', ['Water', 'Grass']),
      defenderSpecies: makeSpecies('foe', ['Normal']),
      weather: 'rain',
    });
    const updatedLotad = res.updatedPokemons?.find(
      (p) => p.instanceId === 'lotad',
    );
    expect(updatedLotad?.currentHp).toBe(7);

    const rayquaza = makeMon('rayquaza', 'rayquaza', {
      abilityId: 'riparo',
      currentHp: 10,
    });
    const negated = await runEndRound({
      attacker: lotad,
      defender: rayquaza,
      attackerSpecies: makeSpecies('lotad', ['Water', 'Grass']),
      defenderSpecies: makeSpecies('rayquaza', ['Dragon', 'Flying']),
      weather: 'rain',
    });
    const updatedLotadNeg = negated.updatedPokemons?.find(
      (p) => p.instanceId === 'lotad',
    );
    expect(updatedLotadNeg?.currentHp).toBe(6);

    const charizard = makeMon('charizard', 'charizard', {
      abilityId: 'solar-power',
      currentHp: 8,
    });
    const sunny = await runEndRound({
      attacker: charizard,
      defender: foe,
      attackerSpecies: makeSpecies('charizard', ['Fire', 'Flying']),
      defenderSpecies: makeSpecies('foe', ['Normal']),
      weather: 'sunny',
    });
    const updatedChar = sunny.updatedPokemons?.find(
      (p) => p.instanceId === 'charizard',
    );
    expect(updatedChar?.currentHp).toBe(7);
  });

  it('applies Elevated Platforms 2 damage, Underwater immediate faint & round counter, and Misty Terrain blocking Sewer', async () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    try {
      const monA = makeMon('monA', 'eevee', { currentHp: 8 });
      const monB = makeMon('monB', 'eevee', { currentHp: 8 });
      const eeveeSpecies = makeSpecies('eevee', ['Normal']);

      const highPlat = await runEndRound({
        attacker: monA,
        defender: monB,
        attackerSpecies: eeveeSpecies,
        defenderSpecies: eeveeSpecies,
        battlefield: { envChallenge: 'elevated-platforms' },
      });
      expect(
        highPlat.updatedPokemons?.find((p) => p.instanceId === 'monA')
          ?.currentHp,
      ).toBe(6);

      const underwater = await runEndRound({
        attacker: monA,
        defender: monB,
        attackerSpecies: eeveeSpecies,
        defenderSpecies: eeveeSpecies,
        battlefield: { envChallenge: 'underwater' },
      });
      const drownedA = underwater.updatedPokemons?.find(
        (p) => p.instanceId === 'monA',
      );
      expect(drownedA?.currentHp).toBe(0);
      expect(drownedA?.underwaterRounds).toBe(1);

      randomSpy.mockReturnValue(0.99);
      const sewerMisty = await runEndRound({
        attacker: monA,
        defender: monB,
        attackerSpecies: eeveeSpecies,
        defenderSpecies: eeveeSpecies,
        battlefield: { envChallenge: 'sewer', terrain: 'misty' },
      });
      const monASewer = sewerMisty.updatedPokemons?.find(
        (p) => p.instanceId === 'monA',
      );
      expect(monASewer?.statuses.some((s) => s.id === 'poison')).toBe(false);
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('routes extreme weather start-of-round hazard through type effectiveness and Flash Fire / Water Absorb', async () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    try {
      const paras = makeMon('paras', 'paras', { currentHp: 10 });
      const growlithe = makeMon('growlithe', 'growlithe', {
        abilityId: 'fuocardore',
        currentHp: 10,
      });
      const harshSunRes = await runEndRound({
        attacker: paras,
        defender: growlithe,
        attackerSpecies: makeSpecies('paras', ['Bug', 'Grass']),
        defenderSpecies: makeSpecies('growlithe', ['Fire']),
        weather: 'harsh-sunlight',
        battlefield: { extremeWeatherOwnerId: 'growlithe' },
      });
      const updatedParas = harshSunRes.updatedPokemons?.find(
        (p) => p.instanceId === 'paras',
      );
      const updatedGrowlithe = harshSunRes.updatedPokemons?.find(
        (p) => p.instanceId === 'growlithe',
      );
      // 1 base Fire + 2 double weakness (Bug/Grass) + 1 EoR harsh-sunlight burn/hazard = 4 dmg -> 6 HP
      expect(updatedParas?.currentHp).toBe(6);
      expect(updatedGrowlithe?.currentHp).toBe(10); // Flash Fire absorbs Fire hazard

      // Non-Water subject with Water Absorb (e.g. Cacturne) heals +1 PS instead of taking Water hazard damage
      const cacturne = makeMon('cacturne', 'cacturne', {
        abilityId: 'assorbacqua',
        currentHp: 6,
      });
      const geodude = makeMon('geodude', 'geodude', { currentHp: 10 });
      const heavyRainRes = await runEndRound({
        attacker: cacturne,
        defender: geodude,
        attackerSpecies: makeSpecies('cacturne', ['Grass', 'Dark']),
        defenderSpecies: makeSpecies('geodude', ['Rock', 'Ground']),
        weather: 'heavy-rain',
        battlefield: { extremeWeatherOwnerId: 'cacturne' },
      });
      const updatedCacturne = heavyRainRes.updatedPokemons?.find(
        (p) => p.instanceId === 'cacturne',
      );
      const updatedGeodude = heavyRainRes.updatedPokemons?.find(
        (p) => p.instanceId === 'geodude',
      );
      expect(updatedCacturne?.currentHp).toBe(7); // Water Absorb heals +1
      expect(updatedGeodude?.currentHp).toBe(6); // Rock/Ground 4x weak to Water -> 2 base + 2 = 4 dmg
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('restores Ice Face at EoR under snow, clears stanceLockedRound, and clears extreme weather if setter faints at EoR', async () => {
    const eiscue = makeMon('eiscue', 'eiscue', {
      abilityId: 'gelofaccia',
      iceFaceBroken: true,
      iceFaceHailRounds: 1,
      stanceLockedRound: 1,
      currentHp: 10,
    });
    const foe = makeMon('foe', 'foe', { currentHp: 10 });
    const snowRes = await runEndRound({
      attacker: eiscue,
      defender: foe,
      attackerSpecies: makeSpecies('eiscue', ['Ice']),
      defenderSpecies: makeSpecies('foe', ['Normal']),
      weather: 'snow',
    });
    const updatedEiscue = snowRes.updatedPokemons?.find(
      (p) => p.instanceId === 'eiscue',
    );
    expect(updatedEiscue?.iceFaceBroken).toBe(false);
    expect(updatedEiscue?.stanceLockedRound).toBeUndefined();

    const groudon = makeMon('groudon', 'groudon', {
      abilityId: 'terra-estrema',
      currentHp: 1,
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const koRes = await runEndRound({
      attacker: groudon,
      defender: foe,
      attackerSpecies: makeSpecies('groudon', ['Ground']),
      defenderSpecies: makeSpecies('foe', ['Normal']),
      weather: 'harsh-sunlight',
      battlefield: { extremeWeatherOwnerId: 'groudon' },
    });
    expect(
      koRes.updatedPokemons?.find((p) => p.instanceId === 'groudon')?.currentHp,
    ).toBe(0);
    expect(koRes.weather).toBe('none');
    expect(
      (koRes.battlefieldPatch as ExtremeWeatherBattlefieldState | undefined)
        ?.extremeWeatherOwnerId,
    ).toBeNull();
  });

  describe('bilingual IT and EN extreme weather and environmental hazard logs', () => {
    afterEach(() => {
      resetLanguageStoreForTests();
      resetEnMessagesForTests();
    });

    it('localizes Water Absorb heavy-rain healing, effective damage suffix, and Elevated Platforms damage in IT and EN', async () => {
      const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.1);
      try {
        for (const lang of ['it', 'en'] as const) {
          setLanguage(lang);
          setEnMessagesForTests(enMessages);

          const cacturne = makeMon('cacturne', 'cacturne', {
            abilityId: 'assorbacqua',
            currentHp: 6,
          });
          const geodude = makeMon('geodude', 'geodude', { currentHp: 10 });
          const heavyRainRes = await runEndRound({
            attacker: cacturne,
            defender: geodude,
            attackerSpecies: makeSpecies('cacturne', ['Grass', 'Dark']),
            defenderSpecies: makeSpecies('geodude', ['Rock', 'Ground']),
            weather: 'heavy-rain',
            battlefield: {
              extremeWeatherOwnerId: 'cacturne',
              envChallenge: 'elevated-platforms',
            },
          });
          const logText = heavyRainRes.logEntry?.text ?? '';
          if (lang === 'en') {
            expect(logText).toContain('absorbs the Water damage from Heavy Rain with Water Absorb and recovers 1 HP!');
            expect(logText).toContain('effective damage (Super Effective (+2))');
            expect(logText).toContain('Elevated Platforms: cacturne takes 2 neutral damage!');
          } else {
            expect(logText).toContain('assorbe il danno Acqua di Temporale grazie a Assorbacqua e recupera 1 PS!');
            expect(logText).toContain('danni effettivi');
            expect(logText).toContain('Piattaforme Elevate');
          }
        }
      } finally {
        randomSpy.mockRestore();
      }
    });
  });
});
