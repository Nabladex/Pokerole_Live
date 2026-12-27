import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameData } from '../../hooks/useGameData';
import {
  formatLocalizedTime,
  itMessages,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import type { RoomCombatant } from '../../services/roomHelpers';
import type {
  AbilityData,
  MoveData,
  NpcTrainer,
  PokemonInstance,
  PokemonSpecies,
} from '../../types';
import {
  computeAllyBenchCandidates,
  computeFoeBenchCandidates,
  computeSelectedMoveFormulaPills,
  computeVictoryCandidate,
  groupLocalCombatants,
  groupRoomCombatants,
} from './combatHelpers';
import {
  MODIFIER_KEYS,
  MODIFIER_LABELS_IT,
  createCombatLogEntry,
  getLocalizedModifierKeys,
  resolveAbilityName,
  resolveAbilityNameIt,
  resolveCombatantOwnerBadge,
  resolveMasterOwnerLabelPure,
} from './helpers';

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'pikachu',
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

function makeSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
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

function makeRoomCombatant(
  overrides: Partial<RoomCombatant> = {},
): RoomCombatant {
  const pokemon = overrides.pokemon ?? makePokemon();
  return {
    refId: `p1:${pokemon.instanceId}`,
    ownerId: 'p1',
    ownerName: 'Ash',
    isLocalOwner: true,
    pokemon,
    ...overrides,
  };
}

function makeNpcTrainer(overrides: Partial<NpcTrainer> = {}): NpcTrainer {
  return {
    id: 'npc-1',
    name: 'Brock',
    title: 'Gym Leader',
    rank: 'rookie',
    team: [makePokemon({ instanceId: 'npc-pk-1', nickname: 'Onix', currentHp: 8 })],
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

describe('Arena combat helpers i18n (helpers.ts & combatHelpers.ts)', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    setEnMessagesForTests(enMessages);
    setLanguage('it');
  });

  afterEach(() => {
    vi.useRealTimers();
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  it('maintains 1:1 key parity and non-empty values for arena.helpers.* keys in IT and EN', () => {
    const itArenaHelperKeys = Object.keys(itMessages)
      .filter((k) => k.startsWith('arena.helpers.'))
      .sort();
    const enArenaHelperKeys = Object.keys(enMessages)
      .filter((k) => k.startsWith('arena.helpers.'))
      .sort();

    expect(itArenaHelperKeys.length).toBeGreaterThanOrEqual(14);
    expect(enArenaHelperKeys).toEqual(itArenaHelperKeys);

    for (const key of itArenaHelperKeys) {
      const k = key as keyof typeof itMessages;
      expect(itMessages[k].trim().length).toBeGreaterThan(0);
      expect(enMessages[k].trim().length).toBeGreaterThan(0);
    }
  });

  it('formats createCombatLogEntry timestamps using active or explicit locale while preserving CombatLogEntry schema', () => {
    vi.useFakeTimers();
    const fixedDate = new Date(Date.UTC(2026, 11, 27, 15, 4, 9));
    vi.setSystemTime(fixedDate);

    const timeOptions: Intl.DateTimeFormatOptions = {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    };

    const itEntry = createCombatLogEntry(2, 'attack', 'Pikachu uses Tackle', '-a', 'it');
    expect(itEntry.round).toBe(2);
    expect(itEntry.kind).toBe('attack');
    expect(itEntry.text).toBe('Pikachu uses Tackle');
    expect(itEntry.id.endsWith('-a')).toBe(true);
    expect(itEntry.timestamp).toBe(formatLocalizedTime(fixedDate, timeOptions, 'it'));

    const enEntry = createCombatLogEntry(3, 'info', 'Round 3 started', '', 'en');
    expect(enEntry.round).toBe(3);
    expect(enEntry.kind).toBe('info');
    expect(enEntry.text).toBe('Round 3 started');
    expect(enEntry.timestamp).toBe(formatLocalizedTime(fixedDate, timeOptions, 'en'));

    // Respects active language store when lang argument is omitted (backward-compatible signature)
    setLanguage('en');
    const storeEnEntry = createCombatLogEntry(4, 'round', 'Sync complete');
    expect(storeEnEntry.timestamp).toBe(formatLocalizedTime(fixedDate, timeOptions, 'en'));
  });

  it('localizes modifier short keys while preserving MODIFIER_KEYS and MODIFIER_LABELS_IT exports', () => {
    expect(getLocalizedModifierKeys('it')).toEqual([
      { key: 'strength', label: 'For' },
      { key: 'special', label: 'Spe' },
      { key: 'dexterity', label: 'Des' },
      { key: 'defense', label: 'Dif' },
      { key: 'spDefense', label: 'D.Sp' },
      { key: 'accuracy', label: 'Prec' },
    ]);
    expect(getLocalizedModifierKeys('en')).toEqual([
      { key: 'strength', label: 'Str' },
      { key: 'special', label: 'Spe' },
      { key: 'dexterity', label: 'Dex' },
      { key: 'defense', label: 'Def' },
      { key: 'spDefense', label: 'Sp.D' },
      { key: 'accuracy', label: 'Acc' },
    ]);
    expect(MODIFIER_KEYS).toEqual(getLocalizedModifierKeys('it'));
    expect(MODIFIER_LABELS_IT.strength).toBe('Forza');
    expect(MODIFIER_LABELS_IT.accuracy).toBe('Precisione');
  });

  it('resolves ability names in IT and EN and keeps resolveAbilityNameIt backward-compatible', () => {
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
    const data = {
      abilities,
      abilitiesMap: {
        'surge-surfer': abilities[0],
        'flash-fire': abilities[1],
      },
    } as unknown as GameData;

    expect(resolveAbilityName(data, 'surge-surfer', 'it')).toBe('Codasurf');
    expect(resolveAbilityName(data, 'surge-surfer', 'en')).toBe('Surge Surfer');
    expect(resolveAbilityName(data, '  FLASH FIRE ', 'en')).toBe('Flash Fire');
    expect(resolveAbilityName(data, 'fuocardore', 'en')).toBe('Flash Fire');
    expect(resolveAbilityName(data, 'UnknownAbility', 'en')).toBe('UnknownAbility');

    // Backward-compatible wrapper always returns Italian even when active language is EN
    setLanguage('en');
    expect(resolveAbilityName(data, 'surge-surfer')).toBe('Surge Surfer');
    expect(resolveAbilityNameIt(data, 'surge-surfer')).toBe('Codasurf');
  });

  it('localizes resolveCombatantOwnerBadge and resolveMasterOwnerLabelPure in IT and EN', () => {
    const wildPkmn = makePokemon({ instanceId: 'w1', isWild: true });
    const playerPkmn = makePokemon({ instanceId: 'p1', isWild: false });

    const wildIt = resolveCombatantOwnerBadge({
      pkmn: wildPkmn,
      refId: 'w1',
      isLive: false,
      roomCombatants: [],
      npcRoster: [],
      localTrainerName: '',
      lang: 'it',
    });
    const wildEn = resolveCombatantOwnerBadge({
      pkmn: wildPkmn,
      refId: 'w1',
      isLive: false,
      roomCombatants: [],
      npcRoster: [],
      localTrainerName: '',
      lang: 'en',
    });
    expect(wildIt).toEqual({ kind: 'wild', label: 'Selvatico' });
    expect(wildEn).toEqual({ kind: 'wild', label: 'Wild' });

    const playerIt = resolveCombatantOwnerBadge({
      pkmn: playerPkmn,
      refId: 'p1',
      isLive: false,
      roomCombatants: [],
      npcRoster: [],
      localTrainerName: '',
      lang: 'it',
    });
    const playerEn = resolveCombatantOwnerBadge({
      pkmn: playerPkmn,
      refId: 'p1',
      isLive: false,
      roomCombatants: [],
      npcRoster: [],
      localTrainerName: '',
      lang: 'en',
    });
    expect(playerIt).toEqual({ kind: 'player', label: 'Allenatore' });
    expect(playerEn).toEqual({ kind: 'player', label: 'Trainer' });

    expect(
      resolveMasterOwnerLabelPure({
        refId: 'trainer:local',
        isLive: false,
        trainerName: '   ',
        roomCombatants: [],
        activeNpcRoster: [],
        resolveCombatantByRef: () => null,
        lang: 'it',
      }),
    ).toBe('Allenatore');
    expect(
      resolveMasterOwnerLabelPure({
        refId: 'trainer:local',
        isLive: false,
        trainerName: '   ',
        roomCombatants: [],
        activeNpcRoster: [],
        resolveCombatantByRef: () => null,
        lang: 'en',
      }),
    ).toBe('Trainer');
    expect(
      resolveMasterOwnerLabelPure({
        ownerId: 'wild',
        isLive: false,
        trainerName: '',
        roomCombatants: [],
        activeNpcRoster: [],
        resolveCombatantByRef: () => null,
        lang: 'en',
      }),
    ).toBe('Wild');
    expect(
      resolveMasterOwnerLabelPure({
        ownerId: 'npc',
        isLive: false,
        trainerName: '',
        roomCombatants: [],
        activeNpcRoster: [],
        resolveCombatantByRef: () => null,
        lang: 'en',
      }),
    ).toBe('Master');
  });

  it('localizes groupRoomCombatants and groupLocalCombatants in IT and EN', () => {
    const localMon = makePokemon({ instanceId: 'p-1', nickname: 'Pikachu' });
    const otherMon = makePokemon({ instanceId: 'p-2', nickname: 'Staryu' });
    const wildMon = makePokemon({
      instanceId: 'w-1',
      nickname: 'Zubat',
      isWild: true,
    });

    const roomCombatants: RoomCombatant[] = [
      makeRoomCombatant({
        refId: 'p1:p-1',
        ownerId: 'p1',
        ownerName: 'Ash',
        isLocalOwner: true,
        pokemon: localMon,
      }),
      makeRoomCombatant({
        refId: 'p2:p-2',
        ownerId: 'p2',
        ownerName: 'Misty',
        isLocalOwner: false,
        pokemon: otherMon,
      }),
      makeRoomCombatant({
        refId: 'wild:w-1',
        ownerId: 'wild',
        ownerName: 'Wild',
        isLocalOwner: false,
        pokemon: wildMon,
      }),
    ];

    const roomIt = groupRoomCombatants({
      isLive: true,
      roomCombatants,
      activeNpcRoster: [],
      lang: 'it',
    });
    expect(roomIt.map((g) => g.label)).toEqual([
      'Tua Squadra (Ash)',
      'Squadra di Misty',
      'Selvatico',
    ]);

    const roomEn = groupRoomCombatants({
      isLive: true,
      roomCombatants,
      activeNpcRoster: [],
      lang: 'en',
    });
    expect(roomEn.map((g) => g.label)).toEqual([
      'Your Team (Ash)',
      "Misty's Team",
      'Wild',
    ]);

    const localIt = groupLocalCombatants({
      team: [localMon],
      wildRoster: [wildMon],
      activeNpcRoster: [],
      trainerName: '  ',
      lang: 'it',
    });
    expect(localIt.map((g) => g.label)).toEqual(['Squadra', 'Selvatico']);

    const localEn = groupLocalCombatants({
      team: [localMon],
      wildRoster: [wildMon],
      activeNpcRoster: [],
      trainerName: '  ',
      lang: 'en',
    });
    expect(localEn.map((g) => g.label)).toEqual(['Team', 'Wild']);
  });

  it('localizes computeVictoryCandidate reason labels in IT and EN', () => {
    const ally = makePokemon({ instanceId: 'ally-1', currentHp: 6 });
    const defeatedNpc = makeNpcTrainer({
      name: 'Brock',
      team: [makePokemon({ instanceId: 'npc-1', nickname: 'Onix', currentHp: 0 })],
    });

    const npcIt = computeVictoryCandidate({
      turnEntries: [],
      isLive: false,
      roomCombatants: [],
      team: [ally],
      attackerCombatant: null,
      defenderCombatant: null,
      attacker: ally,
      defender: defeatedNpc.team[0],
      activeNpcTrainer: defeatedNpc,
      allLocalCombatants: [ally, defeatedNpc.team[0]],
      localDefender: defeatedNpc.team[0],
      localAttacker: ally,
      lastCapturedWildInfo: null,
      lang: 'it',
    });
    const npcEn = computeVictoryCandidate({
      turnEntries: [],
      isLive: false,
      roomCombatants: [],
      team: [ally],
      attackerCombatant: null,
      defenderCombatant: null,
      attacker: ally,
      defender: defeatedNpc.team[0],
      activeNpcTrainer: defeatedNpc,
      allLocalCombatants: [ally, defeatedNpc.team[0]],
      localDefender: defeatedNpc.team[0],
      localAttacker: ally,
      lastCapturedWildInfo: null,
      lang: 'en',
    });
    expect(npcIt?.reasonLabel).toBe('Squadra di Brock sconfitta');
    expect(npcEn?.reasonLabel).toBe("Brock's team defeated");

    const capturedIt = computeVictoryCandidate({
      turnEntries: [],
      isLive: false,
      roomCombatants: [],
      team: [ally],
      attackerCombatant: null,
      defenderCombatant: null,
      attacker: ally,
      defender: null,
      activeNpcTrainer: null,
      allLocalCombatants: [ally],
      localDefender: null,
      localAttacker: ally,
      lastCapturedWildInfo: {
        pokemonId: 'w-cap',
        name: 'Pidgey',
        isBossOrAlpha: false,
        round: 1,
      },
      lang: 'it',
    });
    const capturedEn = computeVictoryCandidate({
      turnEntries: [],
      isLive: false,
      roomCombatants: [],
      team: [ally],
      attackerCombatant: null,
      defenderCombatant: null,
      attacker: ally,
      defender: null,
      activeNpcTrainer: null,
      allLocalCombatants: [ally],
      localDefender: null,
      localAttacker: ally,
      lastCapturedWildInfo: {
        pokemonId: 'w-cap',
        name: 'Pidgey',
        isBossOrAlpha: false,
        round: 1,
      },
      lang: 'en',
    });
    expect(capturedIt?.reasonLabel).toBe('Pidgey catturato!');
    expect(capturedEn?.reasonLabel).toBe('Pidgey captured!');

    const wild1 = makePokemon({
      instanceId: 'w-1',
      nickname: 'Rattata',
      isWild: true,
      currentHp: 0,
    });
    const wild2 = makePokemon({
      instanceId: 'w-2',
      nickname: 'Spearow',
      isWild: true,
      currentHp: 0,
    });

    const singleWildIt = computeVictoryCandidate({
      turnEntries: [],
      isLive: false,
      roomCombatants: [],
      team: [ally],
      attackerCombatant: null,
      defenderCombatant: null,
      attacker: ally,
      defender: wild1,
      activeNpcTrainer: null,
      allLocalCombatants: [ally, wild1],
      localDefender: wild1,
      localAttacker: ally,
      lastCapturedWildInfo: null,
      lang: 'it',
    });
    const singleWildEn = computeVictoryCandidate({
      turnEntries: [],
      isLive: false,
      roomCombatants: [],
      team: [ally],
      attackerCombatant: null,
      defenderCombatant: null,
      attacker: ally,
      defender: wild1,
      activeNpcTrainer: null,
      allLocalCombatants: [ally, wild1],
      localDefender: wild1,
      localAttacker: ally,
      lastCapturedWildInfo: null,
      lang: 'en',
    });
    expect(singleWildIt?.reasonLabel).toBe('Rattata sconfitto');
    expect(singleWildEn?.reasonLabel).toBe('Rattata defeated');

    const multiWildEn = computeVictoryCandidate({
      turnEntries: [
        {
          refId: 'w-1',
          ownerId: 'wild',
          displayName: 'Rattata',
          side: 'foes',
          entityKind: 'pokemon',
          baseInitiative: 3,
          initiativeDie: 1,
          initiativeTotal: 4,
          actionsUsed: 0,
          turnCompleted: false,
        },
        {
          refId: 'w-2',
          ownerId: 'wild',
          displayName: 'Spearow',
          side: 'foes',
          entityKind: 'pokemon',
          baseInitiative: 4,
          initiativeDie: 1,
          initiativeTotal: 5,
          actionsUsed: 0,
          turnCompleted: false,
        },
      ],
      isLive: false,
      roomCombatants: [],
      team: [ally],
      attackerCombatant: null,
      defenderCombatant: null,
      attacker: ally,
      defender: wild1,
      activeNpcTrainer: null,
      allLocalCombatants: [ally, wild1, wild2],
      localDefender: wild1,
      localAttacker: ally,
      lastCapturedWildInfo: null,
      lang: 'en',
    });
    expect(multiWildEn?.reasonLabel).toBe('All 2 wild Pokémon defeated');
  });

  it('localizes ally and foe bench candidate labels in IT and EN', () => {
    const benchAlly = makePokemon({
      instanceId: 'ally-bench',
      nickname: 'Bulbasaur',
      currentHp: 9,
    });
    const benchWild = makePokemon({
      instanceId: 'wild-bench',
      nickname: 'Zubat',
      isWild: true,
      currentHp: 5,
    });

    const allyLocalIt = computeAllyBenchCandidates({
      allActiveIds: [],
      isLive: false,
      roomCombatants: [],
      team: [benchAlly],
      lang: 'it',
    });
    const allyLocalEn = computeAllyBenchCandidates({
      allActiveIds: [],
      isLive: false,
      roomCombatants: [],
      team: [benchAlly],
      lang: 'en',
    });
    expect(allyLocalIt[0]?.label).toBe('Bulbasaur (9 PS)');
    expect(allyLocalEn[0]?.label).toBe('Bulbasaur (9 HP)');

    const foeLocalIt = computeFoeBenchCandidates({
      allActiveIds: [],
      isLive: false,
      roomCombatants: [],
      wildRoster: [benchWild],
      activeNpcRoster: [],
      lang: 'it',
    });
    const foeLocalEn = computeFoeBenchCandidates({
      allActiveIds: [],
      isLive: false,
      roomCombatants: [],
      wildRoster: [benchWild],
      activeNpcRoster: [],
      lang: 'en',
    });
    expect(foeLocalIt[0]?.label).toBe('Zubat (Selvatico · 5 PS)');
    expect(foeLocalEn[0]?.label).toBe('Zubat (Wild · 5 HP)');
  });

  it('localizes computeSelectedMoveFormulaPills prefixes in IT and EN', () => {
    const attacker = makePokemon({ instanceId: 'atk', currentHp: 6 });
    const defender = makePokemon({ instanceId: 'def', currentHp: 6 });
    const species = makeSpecies();
    const dragonRage = makeMove({
      id: 'ira-di-drago',
      name: 'Dragon Rage',
      nameIt: 'Ira di Drago',
      type: 'Dragon',
      category: 'Special',
    });

    const pillsIt = computeSelectedMoveFormulaPills({
      selectedMove: dragonRage,
      attacker,
      defender,
      attackerSpecies: species,
      defenderSpecies: species,
      attackerEffectiveDexterity: 3,
      defenderEffectiveDexterity: 3,
      attackerModifiers: {},
      defenderModifiers: {},
      weather: 'none',
      itemsMap: {},
      lang: 'it',
    });
    const pillsEn = computeSelectedMoveFormulaPills({
      selectedMove: dragonRage,
      attacker,
      defender,
      attackerSpecies: species,
      defenderSpecies: species,
      attackerEffectiveDexterity: 3,
      defenderEffectiveDexterity: 3,
      attackerModifiers: {},
      defenderModifiers: {},
      weather: 'none',
      itemsMap: {},
      lang: 'en',
    });

    expect(pillsIt.some((p) => p.text.startsWith('📐 Formula Speciale:'))).toBe(true);
    expect(pillsEn.some((p) => p.text.startsWith('📐 Special Formula:'))).toBe(true);

    const electroBall = makeMove({
      id: 'energisfera',
      name: 'Electro Ball',
      nameIt: 'Energisfera',
      type: 'Electric',
      category: 'Special',
    });
    const dynamicIt = computeSelectedMoveFormulaPills({
      selectedMove: electroBall,
      attacker,
      defender,
      attackerSpecies: species,
      defenderSpecies: species,
      attackerEffectiveDexterity: 6,
      defenderEffectiveDexterity: 2,
      attackerModifiers: {},
      defenderModifiers: {},
      weather: 'none',
      itemsMap: {},
      lang: 'it',
    });
    const dynamicEn = computeSelectedMoveFormulaPills({
      selectedMove: electroBall,
      attacker,
      defender,
      attackerSpecies: species,
      defenderSpecies: species,
      attackerEffectiveDexterity: 6,
      defenderEffectiveDexterity: 2,
      attackerModifiers: {},
      defenderModifiers: {},
      weather: 'none',
      itemsMap: {},
      lang: 'en',
    });

    expect(dynamicIt.some((p) => p.text.startsWith('⚡ Bonus Dinamico:'))).toBe(true);
    expect(dynamicEn.some((p) => p.text.startsWith('⚡ Dynamic Bonus:'))).toBe(true);
  });
});
