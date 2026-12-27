import { beforeEach, describe, expect, it } from 'vitest';
import itemsData from '../../public/data/items.json';
import movesData from '../../public/data/moves.json';
import pokedexData from '../../public/data/pokedex.json';
import {
  RANK_ORDER,
  calculateTrainerDerivedStats,
  createPokemonFromSpecies,
  generateWildPokemon,
  getEffectivePhysicalAttribute,
  getEffectiveSocialAttributeMax,
  getEffectiveSocialAttributeMin,
  getTrainerAttributeCap,
  normalizeAbilityId,
  normalizeTrainer,
} from './index';
import { applyVitaminOnPokemon } from '../store/actions/progressionActions';
import { useGameStore } from '../store/useGameStore';
import {
  applyBagItemInRoomDoc,
  applyVitaminInRoomDoc,
  normalizeRoomDocument,
  type RoomDocument,
} from '../services/roomHelpers';
import type {
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  RankId,
  SocialAttributeKey,
  StatusAilmentId,
} from '../types';

const speciesMap = Object.fromEntries(
  (pokedexData as PokemonSpecies[]).map((s) => [s.id, s]),
);
const movesMap = Object.fromEntries(
  (movesData as MoveData[]).map((m) => [m.id, m]),
);
const itemsMap = Object.fromEntries(
  (itemsData as ItemData[]).map((i) => [i.id, i]),
);

const pikachuSpecies = speciesMap.pikachu ?? Object.values(speciesMap)[0];
const rareCandyItem: ItemData = itemsMap['caramella-rara'] ?? {
  id: 'caramella-rara',
  nameIt: 'Caramella Rara',
  category: 'vitamin',
  price: 4800,
  effectIt: 'Aumenta permanentemente di 1 un Attributo o Tratto Sociale.',
  isRareCandy: true,
};

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  const base = createPokemonFromSpecies(pikachuSpecies, 'standard', movesMap, {
    instanceId: 'pkmn-test-1',
    nickname: 'Pikachu',
  });
  return {
    ...base,
    ...overrides,
    attributes: {
      ...base.attributes,
      ...(overrides.attributes ?? {}),
    },
    socialAttributes: {
      ...base.socialAttributes,
      ...(overrides.socialAttributes ?? {}),
    },
  };
}

describe('Rank attribute caps (Corebook v3.0 p. 31)', () => {
  it('returns cap 7 for champion and cap 5 for all lower ranks', () => {
    expect(getTrainerAttributeCap('champion')).toBe(7);

    const lowerRanks: RankId[] = RANK_ORDER.filter((r) => r !== 'champion');
    for (const rank of lowerRanks) {
      expect(getTrainerAttributeCap(rank)).toBe(5);
    }
    expect(getTrainerAttributeCap(undefined)).toBe(5);
  });

  it('allows an Adult Champion Trainer to spend all 18 Physical and 18 Social points up to cap 7', () => {
    const championTrainer = normalizeTrainer({
      name: 'Camilla',
      ageGroup: 'adult',
      rank: 'champion',
      strength: 7,
      dexterity: 6,
      vitality: 5,
      insight: 4,
      socialAttributes: {
        tough: 7,
        cool: 6,
        beauty: 5,
        cute: 3,
        clever: 2,
      },
    });

    expect(championTrainer.strength).toBe(7);
    expect(championTrainer.dexterity).toBe(6);
    expect(championTrainer.socialAttributes?.tough).toBe(7);
    expect(championTrainer.socialAttributes?.cool).toBe(6);

    const derived = calculateTrainerDerivedStats(championTrainer, 'videogame');
    expect(derived.attributeBudget).toBe(18);
    expect(derived.attributeSpent).toBe(18);
    expect(derived.socialBudget).toBe(18);
    expect(derived.socialSpent).toBe(18);
  });

  it('clamps non-Champion Trainer Physical and Social attributes at 5', () => {
    const masterTrainer = normalizeTrainer({
      name: 'Red',
      ageGroup: 'adult',
      rank: 'master',
      strength: 7,
      dexterity: 6,
      vitality: 5,
      insight: 4,
      socialAttributes: {
        tough: 7,
        cool: 6,
        beauty: 5,
        cute: 2,
        clever: 1,
      },
    });

    expect(masterTrainer.strength).toBe(5);
    expect(masterTrainer.dexterity).toBe(5);
    expect(masterTrainer.socialAttributes?.tough).toBe(5);
    expect(masterTrainer.socialAttributes?.cool).toBe(5);
  });
});

describe('Pokémon Social Attribute bounds and wild generation', () => {
  it('computes Social Attribute min and max with Champion +2 bonus and Caramella Rara boosts', () => {
    const standardMon = makePokemon({ rank: 'standard' });
    expect(getEffectiveSocialAttributeMin(standardMon, 'cool')).toBe(1);
    expect(getEffectiveSocialAttributeMax('standard', 'cool', standardMon)).toBe(5);

    const championMon = makePokemon({ rank: 'champion' });
    expect(getEffectiveSocialAttributeMin(championMon, 'cool')).toBe(1);
    expect(getEffectiveSocialAttributeMax('champion', 'cool', championMon)).toBe(7);

    const candiedStandard = makePokemon({
      rank: 'standard',
      socialAttributes: { tough: 1, cool: 6, beauty: 1, cute: 1, clever: 1 },
      rareCandyBoosts: { cool: 1 },
      rareCandyUsedCount: 1,
    });
    expect(getEffectiveSocialAttributeMin(candiedStandard, 'cool')).toBe(2);
    expect(
      getEffectiveSocialAttributeMax('standard', 'cool', candiedStandard),
    ).toBe(6);
    expect(getEffectiveSocialAttributeMin(candiedStandard, 'tough')).toBe(1);
    expect(
      getEffectiveSocialAttributeMax('standard', 'tough', candiedStandard),
    ).toBe(5);

    const candiedChampion = makePokemon({
      rank: 'champion',
      rareCandyBoosts: { beauty: 2 },
      rareCandyUsedCount: 2,
    });
    expect(getEffectiveSocialAttributeMin(candiedChampion, 'beauty')).toBe(3);
    expect(
      getEffectiveSocialAttributeMax('champion', 'beauty', candiedChampion),
    ).toBe(9);
  });

  it('uses getEffectiveSocialAttributeMax in generateWildPokemon for Champion and lower ranks', () => {
    const wildStandard = generateWildPokemon(
      pikachuSpecies,
      'standard',
      movesMap,
      {},
      () => 0,
    );
    const wildChampion = generateWildPokemon(
      pikachuSpecies,
      'champion',
      movesMap,
      {},
      () => 0,
    );

    const socialKeys: SocialAttributeKey[] = [
      'tough',
      'cool',
      'beauty',
      'cute',
      'clever',
    ];
    for (const key of socialKeys) {
      expect(wildStandard.socialAttributes[key]).toBeLessThanOrEqual(
        getEffectiveSocialAttributeMax('standard', key),
      );
      expect(wildChampion.socialAttributes[key]).toBeLessThanOrEqual(
        getEffectiveSocialAttributeMax('champion', key),
      );
    }

    const championSocialSpent = socialKeys.reduce(
      (sum, key) => sum + (wildChampion.socialAttributes[key] - 1),
      0,
    );
    expect(championSocialSpent).toBe(14);
  });
});

describe('Caramella Rara on Social Attributes (local store & Live Room)', () => {
  beforeEach(() => {
    const baseMon = makePokemon({
      instanceId: 'pkmn-rc-1',
      rank: 'master',
      socialAttributes: {
        tough: 5,
        cool: 3,
        beauty: 5,
        cute: 2,
        clever: 1,
      },
    });
    useGameStore.setState({
      trainer: normalizeTrainer({
        name: 'Tester',
        rank: 'master',
        inventory: { 'caramella-rara': 3 },
      }),
      team: [baseMon],
      box: [],
      defenseMode: 'videogame',
    });
  });

  it('applies Caramella Rara to Social Attributes in local store and breaks the 5 cap', () => {
    const res = applyVitaminOnPokemon({
      pokemonId: 'pkmn-rc-1',
      item: rareCandyItem,
      species: pikachuSpecies,
      consumeFromBag: true,
      targetAttribute: 'tough',
    });

    expect(res.ok).toBe(true);
    expect(res.updatedPokemon?.socialAttributes.tough).toBe(6);
    expect(res.updatedPokemon?.rareCandyBoosts?.tough).toBe(1);
    expect(res.updatedPokemon?.rareCandyUsedCount).toBe(1);

    const state = useGameStore.getState();
    const storedMon = state.team.find((p) => p.instanceId === 'pkmn-rc-1');
    expect(storedMon?.socialAttributes.tough).toBe(6);
    expect(storedMon?.rareCandyBoosts?.tough).toBe(1);
    expect(state.trainer.inventory?.['caramella-rara']).toBe(2);
    expect(getEffectiveSocialAttributeMin(storedMon, 'tough')).toBe(2);
    expect(getEffectiveSocialAttributeMax('master', 'tough', storedMon)).toBe(6);
  });

  it('applies Caramella Rara to Social Attributes in Live Room vitamin and bag transactions', () => {
    const playerMon = makePokemon({
      instanceId: 'pkmn-room-1',
      rank: 'ace',
      socialAttributes: {
        tough: 2,
        cool: 5,
        beauty: 4,
        cute: 1,
        clever: 5,
      },
    });
    const roomDoc = normalizeRoomDocument({
      code: 'ROOM60',
      masterId: 'master-1',
      masterName: 'Master',
      defenseMode: 'videogame',
      createdAt: 1000,
      updatedAt: 1000,
      players: {
        'player-1': {
          playerId: 'player-1',
          trainerName: 'Lucia',
          trainerRank: 'ace',
          money: 2000,
          badges: 4,
          inventory: { 'caramella-rara': 2 },
          team: [playerMon],
          pcBox: [],
          online: true,
          updatedAt: 1000,
          lastPatchId: 'init',
        },
      },
      wildRoster: [],
      npcRoster: [],
    } as unknown as RoomDocument);

    const vitRes = applyVitaminInRoomDoc(roomDoc, {
      targetPlayerId: 'player-1',
      pokemonId: 'pkmn-room-1',
      item: rareCandyItem,
      species: pikachuSpecies,
      defenseMode: 'videogame',
      consumeFromBag: true,
      targetAttribute: 'cool',
    });

    expect(vitRes.ok).toBe(true);
    expect(vitRes.updatedPokemon?.socialAttributes.cool).toBe(6);
    expect(vitRes.updatedPokemon?.rareCandyBoosts?.cool).toBe(1);
    expect(vitRes.updatedInventory?.['caramella-rara']).toBe(1);

    const bagRes = applyBagItemInRoomDoc(roomDoc, {
      actorPlayerId: 'player-1',
      targetRefId: 'pkmn-room-1',
      item: rareCandyItem,
      targetSpecies: pikachuSpecies,
      defenseMode: 'videogame',
      inBattle: false,
      consumeFromBag: true,
      targetAttribute: 'clever',
      restrictToActorTeam: true,
    });

    expect(bagRes.ok).toBe(true);
    expect(bagRes.updatedPokemon?.socialAttributes.clever).toBe(6);
    expect(bagRes.updatedPokemon?.rareCandyBoosts?.clever).toBe(1);
    expect(bagRes.updatedInventory?.['caramella-rara']).toBe(1);
  });
});

describe('Piedisvelti / Quick Feet Dexterity handling (Corebook v3.0 p. 579)', () => {
  it('normalizes quick-feet alias to piedisvelti', () => {
    expect(normalizeAbilityId('quick-feet')).toBe('piedisvelti');
    expect(normalizeAbilityId('piedisvelti')).toBe('piedisvelti');
  });

  it('grants +2 Dexterity and prevents the -2 Paralysis penalty for piedisvelti and quick-feet', () => {
    for (const abilityId of ['piedisvelti', 'quick-feet']) {
      const paralyzed = makePokemon({
        abilityId,
        attributes: {
          strength: 2,
          dexterity: 4,
          vitality: 2,
          special: 2,
          insight: 2,
        },
        statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
      });

      expect(getEffectivePhysicalAttribute(paralyzed, 'dexterity')).toBe(6);
    }

    const normalParalyzed = makePokemon({
      abilityId: 'static',
      attributes: {
        strength: 2,
        dexterity: 4,
        vitality: 2,
        special: 2,
        insight: 2,
      },
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    expect(getEffectivePhysicalAttribute(normalParalyzed, 'dexterity')).toBe(2);
  });

  it('grants +2 Dexterity for all permanent status ailments and +0 for temporary or absent statuses', () => {
    const permanentStatuses: StatusAilmentId[] = [
      'burn1',
      'burn2',
      'burn3',
      'frozen',
      'paralysis',
      'poison',
      'badlyPoisoned',
      'sleep',
    ];

    for (const statusId of permanentStatuses) {
      const mon = makePokemon({
        abilityId: 'piedisvelti',
        attributes: {
          strength: 2,
          dexterity: 3,
          vitality: 2,
          special: 2,
          insight: 2,
        },
        statuses: [{ id: statusId, roundsElapsed: 0, treatmentSuccesses: 0 }],
      });
      expect(
        getEffectivePhysicalAttribute(mon, 'dexterity'),
        `expected +2 Dexterity for permanent status "${statusId}"`,
      ).toBe(5);
    }

    const temporaryStatuses: StatusAilmentId[] = [
      'confusion',
      'disabled',
      'infatuation',
    ];

    for (const statusId of temporaryStatuses) {
      const mon = makePokemon({
        abilityId: 'piedisvelti',
        attributes: {
          strength: 2,
          dexterity: 3,
          vitality: 2,
          special: 2,
          insight: 2,
        },
        statuses: [{ id: statusId, roundsElapsed: 0, treatmentSuccesses: 0 }],
      });
      expect(
        getEffectivePhysicalAttribute(mon, 'dexterity'),
        `expected +0 Dexterity for temporary status "${statusId}"`,
      ).toBe(3);
    }

    const healthyMon = makePokemon({
      abilityId: 'piedisvelti',
      attributes: {
        strength: 2,
        dexterity: 3,
        vitality: 2,
        special: 2,
        insight: 2,
      },
      statuses: [],
    });
    expect(getEffectivePhysicalAttribute(healthyMon, 'dexterity')).toBe(3);
  });
});
