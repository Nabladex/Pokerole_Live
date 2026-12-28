import { describe, expect, it } from 'vitest';
import type { PokemonInstance, PokemonSpecies } from '../../types';
import {
  normalizePokemonInstance,
  createEmptyArenaState,
  createEmptyCampaignJournal,
  createEmptyLiveBattle,
  type RoomDocument,
} from './index';
import { applyManualNewDayTickInRoomDoc } from './progression';
import pokedexData from '../../../public/data/pokedex.json';

function hasUndefinedValueDeep(value: unknown): boolean {
  if (value === undefined) return true;
  if (value === null || typeof value !== 'object') return false;
  if (Array.isArray(value)) return value.some((item) => hasUndefinedValueDeep(item));
  for (const v of Object.values(value as Record<string, unknown>)) {
    if (hasUndefinedValueDeep(v)) return true;
  }
  return false;
}

function makeBasePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pika-dc-1',
    speciesId: 'pikachu',
    nickname: 'Pikachu',
    rank: 'rookie',
    abilityId: 'static',
    nature: 'Modesta',
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: {
      tough: 1,
      cool: 2,
      beauty: 2,
      cute: 3,
      clever: 2,
    },
    skills: {
      brawl: 1,
      alert: 1,
    },
    currentHp: 6,
    currentWill: 5,
    happiness: 2,
    loyalty: 4,
    trainingPoints: 0,
    knownMoveIds: ['azione'],
    statuses: [],
    ...overrides,
  };
}

describe('daycareStayDays normalization & Live Room Firestore safety', () => {
  it('sanitizes daycareStayDays in normalizePokemonInstance without introducing undefined', () => {
    const valid = normalizePokemonInstance(makeBasePokemon({ daycareStayDays: 4 }));
    expect(valid.daycareStayDays).toBe(4);
    expect(hasUndefinedValueDeep(valid)).toBe(false);

    const fractional = normalizePokemonInstance(makeBasePokemon({ daycareStayDays: 3.9 }));
    expect(fractional.daycareStayDays).toBe(3);

    const negative = normalizePokemonInstance(makeBasePokemon({ daycareStayDays: -5 }));
    expect(negative.daycareStayDays).toBe(0);

    const nonFinite = normalizePokemonInstance(
      makeBasePokemon({ daycareStayDays: Number.NaN }),
    );
    expect(nonFinite.daycareStayDays).toBe(0);

    const omitted = normalizePokemonInstance(makeBasePokemon());
    expect('daycareStayDays' in omitted).toBe(false);
    expect(hasUndefinedValueDeep(omitted)).toBe(false);

    const nullish = normalizePokemonInstance(
      makeBasePokemon({ daycareStayDays: null as unknown as number }),
    );
    expect('daycareStayDays' in nullish).toBe(false);
    expect(hasUndefinedValueDeep(nullish)).toBe(false);
  });

  it('persists cumulative daycareStayDays and deletes it on Daycare exit with Firestore-safe payloads', () => {
    const pikachu =
      (pokedexData as unknown as PokemonSpecies[]).find((sp) => sp.id === 'pikachu') ??
      (pokedexData[0] as unknown as PokemonSpecies);
    const speciesMap: Record<string, PokemonSpecies> = {
      [pikachu.id]: pikachu,
    };

    const teamMon = makeBasePokemon({
      instanceId: 'mon-team-dc',
      speciesId: pikachu.id,
      happiness: 2,
      loyalty: 4,
    });
    const boxMon = makeBasePokemon({
      instanceId: 'mon-box-dc',
      speciesId: pikachu.id,
      happiness: 2,
      loyalty: 4,
      daycareStayDays: 4,
    });

    let room: RoomDocument = {
      roomCode: 'DCAY01',
      hostId: 'master-1',
      createdAt: 1000,
      updatedAt: 1000,
      defenseMode: 'videogame',
      weather: 'none',
      wildRoster: [],
      liveBattle: createEmptyLiveBattle(1000),
      players: {
        'player-1': {
          playerId: 'player-1',
          trainerName: 'Ash',
          trainerRank: 'rookie',
          role: 'player',
          joinedAt: 1000,
          updatedAt: 1000,
          lastPatchId: 'init-1',
          team: [teamMon],
          pcBox: [boxMon],
        },
      },
      arena: createEmptyArenaState(),
      npcRoster: [],
      campaignJournal: createEmptyCampaignJournal(),
    };

    // Tick 1: both Pokémon advance 1 day in Daycare (boxMon hits 5 cumulative days -> -1 Loyalty)
    const tick1 = applyManualNewDayTickInRoomDoc(
      room,
      {
        targetPlayerIds: ['player-1'],
        options: {
          days: 1,
          applyLongRest: false,
          healLethalDamage: false,
          advanceEggs: false,
          triggerPickup: false,
          triggerHoneyGather: false,
          advanceDaycare: true,
          consumeRations: false,
          rechargeKeyStone: false,
          triggerRegenerator: false,
        },
        speciesMap,
        daycareIdsByPlayer: {
          'player-1': ['mon-team-dc', 'mon-box-dc'],
        },
        rng: () => 0.5,
      },
      'dc-tick-1',
      2000,
    );

    expect(tick1.applied).toBe(true);
    expect(hasUndefinedValueDeep(tick1.firestoreFields)).toBe(false);
    const updatedTeam1 = tick1.firestoreFields[
      'players.player-1.team'
    ] as PokemonInstance[];
    const updatedBox1 = tick1.firestoreFields[
      'players.player-1.pcBox'
    ] as PokemonInstance[];
    expect(updatedTeam1[0].daycareStayDays).toBe(1);
    expect(updatedTeam1[0].happiness).toBe(3);
    expect(updatedTeam1[0].loyalty).toBe(4);
    expect(updatedBox1[0].daycareStayDays).toBe(5);
    expect(updatedBox1[0].happiness).toBe(2); // already had prevDays > 0
    expect(updatedBox1[0].loyalty).toBe(3); // crossed 5-day boundary

    // Apply tick1 updates to room and run tick2 with both Pokémon removed from Daycare
    room = {
      ...room,
      players: {
        ...room.players,
        'player-1': {
          ...room.players['player-1'],
          team: updatedTeam1,
          pcBox: updatedBox1,
        },
      },
    };

    const tick2 = applyManualNewDayTickInRoomDoc(
      room,
      {
        targetPlayerIds: ['player-1'],
        options: {
          days: 1,
          applyLongRest: false,
          healLethalDamage: false,
          advanceEggs: false,
          triggerPickup: false,
          triggerHoneyGather: false,
          advanceDaycare: true,
          consumeRations: false,
          rechargeKeyStone: false,
          triggerRegenerator: false,
        },
        speciesMap,
        daycareIdsByPlayer: {
          'player-1': [],
        },
        rng: () => 0.5,
      },
      'dc-tick-2',
      3000,
    );

    expect(tick2.applied).toBe(true);
    expect(hasUndefinedValueDeep(tick2.firestoreFields)).toBe(false);
    const updatedTeam2 = tick2.firestoreFields[
      'players.player-1.team'
    ] as PokemonInstance[];
    const updatedBox2 = tick2.firestoreFields[
      'players.player-1.pcBox'
    ] as PokemonInstance[];
    expect('daycareStayDays' in updatedTeam2[0]).toBe(false);
    expect('daycareStayDays' in updatedBox2[0]).toBe(false);
  });
});
