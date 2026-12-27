import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computeContestStandings, createContestState } from '../engine/contests';
import {
  createSecretMasterRoll,
  generateQuickLootForRank,
} from '../engine/encounters';
import {
  buildRoomCombatants,
  makeLocalLogEntry,
  type RoomPlayerEntry,
} from '../services/roomHelpers/shared';
import {
  completeBattleWithRewards,
  deployNpcReplacement,
} from '../store/actions/arenaActions';
import { giftLocalPokemon } from '../store/actions/pcBoxActions';
import { useGameStore } from '../store/useGameStore';
import type { NpcTrainer, PokemonInstance } from '../types';
import { formatLocalizedNumber, formatLocalizedTime } from './locale';
import { resetLanguageStoreForTests, setLanguage } from './store';

const TIME_OPTIONS: Intl.DateTimeFormatOptions = {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
};

const FIXED_DATE = new Date(2026, 5, 15, 14, 5, 9);

function makePokemon(id: string, nickname: string): PokemonInstance {
  return {
    instanceId: id,
    speciesId: 'bulbasaur',
    nickname,
    rank: 'starter',
    nature: 'hardy',
    abilityId: 'overgrow',
    currentHp: 5,
    currentWill: 3,
    statuses: [],
    attributes: {
      strength: 2,
      dexterity: 2,
      vitality: 2,
      special: 2,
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
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    knownMoveIds: ['tackle'],
    loyalty: 2,
    happiness: 2,
    trainingPoints: 0,
    isWild: false,
  };
}

function makeRoomPlayer(
  playerId: string,
  trainerName: string,
  role: 'player' | 'master' = 'player',
): RoomPlayerEntry {
  return {
    playerId,
    role,
    trainerName,
    trainerRank: 'starter',
    team: [makePokemon(`pkmn-${playerId}`, `${trainerName}Mon`)],
    pcBox: [],
    joinedAt: FIXED_DATE.getTime(),
    updatedAt: FIXED_DATE.getTime(),
    lastPatchId: `patch-${playerId}`,
  };
}

describe('locale migration in store, engine, and shared room helpers', () => {
  const initialStoreState = useGameStore.getState();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(FIXED_DATE);
    resetLanguageStoreForTests();
    setLanguage('it');
    useGameStore.setState(initialStoreState, true);
  });

  afterEach(() => {
    useGameStore.setState(initialStoreState, true);
    resetLanguageStoreForTests();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('formats timestamps according to active IT/EN language in store actions and encounters', () => {
    const expectedIt = formatLocalizedTime(FIXED_DATE, TIME_OPTIONS, 'it');
    const expectedEn = formatLocalizedTime(FIXED_DATE, TIME_OPTIONS, 'en');
    expect(expectedIt).toBe(
      new Intl.DateTimeFormat('it-IT', TIME_OPTIONS).format(FIXED_DATE),
    );
    expect(expectedEn).toBe(
      new Intl.DateTimeFormat('en-US', TIME_OPTIONS).format(FIXED_DATE),
    );
    expect(expectedIt).not.toBe(expectedEn);

    const npcPokemon = makePokemon('npc-pkmn-1', 'Charmander');
    const npcTrainer: NpcTrainer = {
      id: 'npc-1',
      name: 'Gary',
      title: 'Rival',
      rank: 'starter',
      team: [npcPokemon],
    };

    for (const [lang, expected] of [
      ['it', expectedIt],
      ['en', expectedEn],
    ] as const) {
      setLanguage(lang);
      useGameStore.setState({
        ...initialStoreState,
        npcRoster: [npcTrainer],
        arena: {
          ...initialStoreState.arena,
          combatLog: [],
        },
      });

      useGameStore.getState().appendCombatLog('info', `Append ${lang}`);
      expect(useGameStore.getState().arena.combatLog[0]?.timestamp).toBe(
        expected,
      );

      const deployRes = deployNpcReplacement({
        npcTrainerId: npcTrainer.id,
        nextPokemonId: npcPokemon.instanceId,
        slot: 'defender',
      });
      expect(deployRes.ok).toBe(true);
      expect(useGameStore.getState().arena.combatLog[0]?.timestamp).toBe(
        expected,
      );

      completeBattleWithRewards({
        grantRewards: false,
        cleanArena: false,
      });
      expect(useGameStore.getState().arena.combatLog[0]?.timestamp).toBe(
        expected,
      );

      giftLocalPokemon(makePokemon(`gift-${lang}`, 'Eevee'), 'Master');
      expect(useGameStore.getState().arena.combatLog[0]?.timestamp).toBe(
        expected,
      );

      const secretRoll = createSecretMasterRoll('Percezione', 3, () => 0.9);
      expect(secretRoll.timestamp).toBe(expected);
    }
  });

  it('formats quick loot currency with active locale without changing loot math or fields', () => {
    const catalog = [
      { id: 'ultra-ball', nameIt: 'Ultra Ball', price: 1200 },
      { id: 'max-potion', nameIt: 'Pozione Max', price: 2500 },
    ];
    const fixedRng = () => 0.5;

    setLanguage('it');
    const itLoot = generateQuickLootForRank('master', catalog, fixedRng);

    setLanguage('en');
    const enLoot = generateQuickLootForRank('master', catalog, fixedRng);

    expect(enLoot.rank).toBe(itLoot.rank);
    expect(enLoot.rankNameIt).toBe(itLoot.rankNameIt);
    expect(enLoot.money).toBe(itLoot.money);
    expect(enLoot.itemId).toBe(itLoot.itemId);
    expect(enLoot.itemNameIt).toBe(itLoot.itemNameIt);
    expect(enLoot.itemQty).toBe(itLoot.itemQty);

    const formattedIt = formatLocalizedNumber(itLoot.money, undefined, 'it');
    const formattedEn = formatLocalizedNumber(enLoot.money, undefined, 'en');
    expect(formattedIt).not.toBe(formattedEn);
    expect(itLoot.summaryIt).toContain(`₽${formattedIt}`);
    expect(enLoot.summaryIt).toContain(`₽${formattedEn}`);
  });

  it('sorts room combatants with compareLocalizedText while preserving local player and master priority', () => {
    const roomDoc = {
      players: {
        p_z: makeRoomPlayer('p_z', 'zoe'),
        p_a: makeRoomPlayer('p_a', 'Alice'),
        p_b: makeRoomPlayer('p_b', 'bruno'),
        p_master: makeRoomPlayer('p_master', 'Zed Master', 'master'),
        p_local: makeRoomPlayer('p_local', 'Zara Local', 'player'),
      },
      wildRoster: [],
    };

    for (const lang of ['it', 'en'] as const) {
      setLanguage(lang);
      const combatants = buildRoomCombatants(roomDoc, 'p_local');
      expect(combatants.map((c) => c.ownerId)).toEqual([
        'p_local',
        'p_master',
        'p_a',
        'p_b',
        'p_z',
      ]);
    }
  });

  it('preserves deterministic computeContestStandings tie-breaker order across IT and EN UI languages', () => {
    const baseSocial = { tough: 2, cool: 2, beauty: 2, cute: 2, clever: 2 };
    const contest = createContestState({
      title: 'Gara di Cuoripoli',
      category: 'beauty',
      rank: 'standard',
      participants: [
        {
          id: 'p-1',
          refId: 'ref-1',
          name: 'Éclair',
          speciesId: 'milotic',
          ownerName: 'A',
          socialStats: baseSocial,
          performSkill: 2,
        },
        {
          id: 'p-2',
          refId: 'ref-2',
          name: 'Eclair',
          speciesId: 'milotic',
          ownerName: 'B',
          socialStats: baseSocial,
          performSkill: 2,
        },
        {
          id: 'p-3',
          refId: 'ref-3',
          name: 'Aurelia',
          speciesId: 'milotic',
          ownerName: 'C',
          socialStats: baseSocial,
          performSkill: 2,
        },
        {
          id: 'p-4',
          refId: 'ref-4',
          name: 'Zaffiro',
          speciesId: 'milotic',
          ownerName: 'D',
          socialStats: baseSocial,
          performSkill: 2,
        },
      ],
    });

    setLanguage('it');
    const itStandings = computeContestStandings(contest).map((p) => p.id);

    setLanguage('en');
    const enStandings = computeContestStandings(contest).map((p) => p.id);

    expect(enStandings).toEqual(itStandings);
    expect(itStandings).toEqual(['p-3', 'p-2', 'p-1', 'p-4']);
  });

  it('keeps makeLocalLogEntry on deterministic 24-hour it-IT HH:MM:SS format regardless of UI language', () => {
    const expectedDeterministic = new Date(FIXED_DATE.getTime()).toLocaleTimeString(
      'it-IT',
      TIME_OPTIONS,
    );

    setLanguage('it');
    const itEntry = makeLocalLogEntry(2, 'info', 'Test IT', FIXED_DATE.getTime());

    setLanguage('en');
    const enEntry = makeLocalLogEntry(2, 'info', 'Test EN', FIXED_DATE.getTime());

    expect(itEntry.timestamp).toBe(expectedDeterministic);
    expect(enEntry.timestamp).toBe(expectedDeterministic);
    expect(enEntry.timestamp).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  });
});
