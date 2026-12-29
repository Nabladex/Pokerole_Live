import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../i18n')>();
  return {
    ...actual,
    useI18n: () => {
      const lang = actual.getLanguage();
      return {
        lang,
        intlLocale: actual.getIntlLocale(lang),
        dataOverlayVersion: actual.getEnDataOverlayVersion(),
        setLanguage: actual.setLanguage,
        toggleLanguage: actual.toggleLanguage,
        t: (
          key: Parameters<typeof actual.translate>[0],
          params?: Parameters<typeof actual.translate>[1],
        ) => actual.translate(key, params, lang),
      };
    },
  };
});

import type { GameData } from '../../hooks/useGameData';
import {
  calculateDerivedStats,
  createEmptyBattlefield,
  normalizeTrainer,
} from '../../engine';
import { enMessages } from '../../i18n/en';
import {
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnDataOverlayForTests,
  setEnMessagesForTests,
  setLanguage,
  translate,
} from '../../i18n';
import playerArenaShellSource from '../arena/PlayerArenaShell.tsx?raw';
import type {
  AbilityData,
  ArenaState,
  ItemData,
  MasterArenaReactionRequest,
  MasterBattleOptions,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  StatModifiers,
  TypeChart,
} from '../../types';

vi.mock('../../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useGameStore')>();
  const wrapped = ((
    selector?: (s: ReturnType<typeof actual.useGameStore.getState>) => unknown,
  ) => {
    const state = actual.useGameStore.getState();
    return selector ? selector(state) : state;
  }) as typeof actual.useGameStore;
  Object.assign(wrapped, actual.useGameStore);
  return { ...actual, useGameStore: wrapped };
});

vi.mock('../../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useRoomStore')>();
  const wrapped = ((
    selector?: (s: ReturnType<typeof actual.useRoomStore.getState>) => unknown,
  ) => {
    const state = actual.useRoomStore.getState();
    return selector ? selector(state) : state;
  }) as typeof actual.useRoomStore;
  Object.assign(wrapped, actual.useRoomStore);
  return { ...actual, useRoomStore: wrapped };
});

import { PlayerArenaView } from '../PlayerArenaView';
import type { PlayerArenaViewProps } from './types';

function makeEmptyModifiers(): StatModifiers {
  return {
    strength: 0,
    special: 0,
    dexterity: 0,
    defense: 0,
    spDefense: 0,
    accuracy: 0,
  };
}

function makeMasterOptions(
  overrides: Partial<MasterBattleOptions> = {},
): MasterBattleOptions {
  return {
    hideMoveEffectiveness: false,
    allowFreeTransformations: false,
    dynamaxSpotActive: false,
    ...overrides,
  };
}

function makeSpecies(
  id: string,
  nameIt: string,
  types: PokemonSpecies['types'],
): PokemonSpecies {
  return {
    id,
    dexNumber: id === 'pikachu' ? 25 : 7,
    name: nameIt,
    nameIt,
    types,
    recommendedRank: 'starter',
    baseHp: 6,
    attributes: {
      strength: { min: 1, max: 4 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 4 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 4 },
    },
    abilities: ['statico'],
    learnset: [],
  } as unknown as PokemonSpecies;
}

function makeMove(
  overrides: Partial<MoveData> & { id: string; name: string; nameIt: string },
): MoveData {
  return {
    type: 'Electric',
    category: 'Special',
    power: 3,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    damageAttribute: 'special',
    target: 'single',
    priority: 0,
    effectIt: 'Un attacco elettrico.',
    tags: [],
    ...overrides,
  } as unknown as MoveData;
}

function makePokemon(
  instanceId: string,
  speciesId: string,
  nickname: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId,
    nickname,
    rank: 'starter',
    currentHp: 6,
    currentWill: 3,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 2, clever: 1 },
    skills: {
      brawl: 1,
      channel: 2,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
      charm: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    knownMoveIds: ['fulmine', 'braciere', 'ruggito', 'terremoto'],
    statuses: [],
    isWild: false,
    ...overrides,
  } as unknown as PokemonInstance;
}

function makeGameData(): GameData {
  const pikachu = makeSpecies('pikachu', 'Pikachu', ['Electric']);
  const squirtle = makeSpecies('squirtle', 'Squirtle', ['Water']);
  const gengar = makeSpecies('gengar', 'Gengar', ['Ghost']);

  const thunderbolt = makeMove({
    id: 'fulmine',
    name: 'Thunderbolt',
    nameIt: 'Fulmine',
    type: 'Electric',
    category: 'Special',
    power: 3,
  });
  const ember = makeMove({
    id: 'braciere',
    name: 'Ember',
    nameIt: 'Braciere',
    type: 'Fire',
    category: 'Special',
    power: 2,
  });
  const growl = makeMove({
    id: 'ruggito',
    name: 'Growl',
    nameIt: 'Ruggito',
    type: 'Normal',
    category: 'Support',
    power: 0,
  });
  const tackle = makeMove({
    id: 'azione',
    name: 'Tackle',
    nameIt: 'Azione',
    type: 'Normal',
    category: 'Physical',
    power: 2,
  });
  const solarBeam = makeMove({
    id: 'solarraggio',
    name: 'Solar Beam',
    nameIt: 'Solarraggio',
    type: 'Grass',
    category: 'Special',
    power: 5,
  });
  const fly = makeMove({
    id: 'volo',
    name: 'Fly',
    nameIt: 'Volo',
    type: 'Flying',
    category: 'Physical',
    power: 3,
  });

  const staticAbility = {
    id: 'statico',
    name: 'Static',
    nameIt: 'Statico',
    effectIt: 'Può paralizzare al contatto.',
  } as unknown as AbilityData;

  const leftovers = {
    id: 'avanzi',
    name: 'Leftovers',
    nameIt: 'Avanzi',
    category: 'held',
    effectIt: 'Recupera PS ogni round.',
  } as unknown as ItemData;

  const typeChart = {
    Electric: {
      nameIt: 'Elettro',
      color: '#F7D02C',
      weaknesses: ['Ground'],
      resistances: ['Electric', 'Flying', 'Steel'],
      immunities: [],
    },
    Water: {
      nameIt: 'Acqua',
      color: '#6390F0',
      weaknesses: ['Electric', 'Grass'],
      resistances: ['Fire', 'Water', 'Ice', 'Steel'],
      immunities: [],
    },
    Fire: {
      nameIt: 'Fuoco',
      color: '#EE8130',
      weaknesses: ['Water', 'Ground', 'Rock'],
      resistances: ['Fire', 'Grass', 'Ice', 'Bug', 'Steel', 'Fairy'],
      immunities: [],
    },
    Normal: {
      nameIt: 'Normale',
      color: '#A8A77A',
      weaknesses: ['Fight'],
      resistances: [],
      immunities: ['Ghost'],
    },
    Ghost: {
      nameIt: 'Spettro',
      color: '#735797',
      weaknesses: ['Ghost', 'Dark'],
      resistances: ['Poison', 'Bug'],
      immunities: ['Normal', 'Fight'],
    },
    Grass: {
      nameIt: 'Erba',
      color: '#7AC74C',
      weaknesses: ['Fire', 'Ice', 'Poison', 'Flying', 'Bug'],
      resistances: ['Water', 'Electric', 'Grass', 'Ground'],
      immunities: [],
    },
    Flying: {
      nameIt: 'Volante',
      color: '#A98FF3',
      weaknesses: ['Electric', 'Ice', 'Rock'],
      resistances: ['Grass', 'Fight', 'Bug'],
      immunities: ['Ground'],
    },
  } as unknown as TypeChart;

  return {
    pokedex: [pikachu, squirtle, gengar],
    speciesMap: { pikachu, squirtle, gengar },
    moves: [thunderbolt, ember, growl, tackle, solarBeam, fly],
    movesMap: {
      fulmine: thunderbolt,
      braciere: ember,
      ruggito: growl,
      azione: tackle,
      solarraggio: solarBeam,
      volo: fly,
    },
    abilities: [staticAbility],
    abilitiesMap: { statico: staticAbility },
    items: [leftovers],
    itemsMap: { avanzi: leftovers },
    typeChart,
  };
}

function makeProps(
  overrides: Partial<PlayerArenaViewProps> = {},
  options: { openFightPanel?: boolean } = {},
): PlayerArenaViewProps {
  const data = overrides.data ?? makeGameData();
  const attacker =
    overrides.attacker ??
    makePokemon('pk-atk', 'pikachu', 'Sparky', {
      knownMoveIds: ['fulmine', 'braciere', 'ruggito', 'azione'],
    });
  const defender =
    overrides.defender ??
    makePokemon('pk-def', 'squirtle', 'Shellby', { isWild: true });
  const attackerSpecies =
    overrides.attackerSpecies ?? data.speciesMap[attacker.speciesId];
  const defenderSpecies =
    overrides.defenderSpecies ?? data.speciesMap[defender.speciesId];
  const arena: ArenaState = {
    battleStatus: 'active',
    round: 1,
    attackerId: attacker.instanceId,
    defenderId: defender.instanceId,
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: makeEmptyModifiers(),
    defenderModifiers: makeEmptyModifiers(),
    battlefield: createEmptyBattlefield(),
    combatLog: [],
    ...overrides.arena,
  };
  const selectedMove = overrides.selectedMove ?? data.movesMap.fulmine;
  const noop = () => {};

  const openFightRequest: MasterArenaReactionRequest | null =
    options.openFightPanel
      ? {
          id: 'req-open-fight',
          kind: 'arena_reaction',
          reaction: 'arena_action',
          subject: 'pokemon',
          reason: 'Pick a move',
          targetPlayerIds: ['player-1'],
          createdAt: 1,
          completedBy: [],
        }
      : null;

  return {
    data,
    isLive: false,
    roomCode: null,
    roomPlayerId: 'player-1',
    isRoomMaster: false,
    trainer: normalizeTrainer({}),
    ownTeam: [{ refId: attacker.instanceId, pokemon: attacker }],
    attacker,
    defender,
    attackerSpecies,
    defenderSpecies,
    attackerDerived: calculateDerivedStats(
      attacker,
      attackerSpecies,
      'videogame',
      arena.attackerModifiers,
    ),
    defenderDerived: calculateDerivedStats(
      defender,
      defenderSpecies,
      'videogame',
      arena.defenderModifiers,
    ),
    attackerRefId: attacker.instanceId,
    defenderRefId: defender.instanceId,
    attackerIgnoredPain: 0,
    defenderIgnoredPain: 0,
    arena,
    battlefield: overrides.battlefield ?? arena.battlefield ?? createEmptyBattlefield(),
    masterBattleOptions: makeMasterOptions(),
    groups: [
      {
        key: 'team',
        label: 'Ash',
        items: [{ refId: attacker.instanceId, pokemon: attacker }],
      },
      {
        key: 'wild',
        label: 'Wild',
        items: [{ refId: defender.instanceId, pokemon: defender }],
      },
    ],
    activeWeather: 'none',
    selectedMove,
    activeMoveId: selectedMove.id,
    accuracyResult: null,
    reactionResult: null,
    damageResult: null,
    damageApplied: false,
    effectsApplied: false,
    attackerInit: null,
    defenderInit: null,
    ballId: 'poke-ball',
    throwResult: null,
    captureResult: null,
    addedCaughtMsg: null,
    holdBackHalf: false,
    shieldActive: false,
    extraDice: 0,
    hasClashMove: false,
    hideEnemyDetails: false,
    useZMoveNext: false,
    pendingMasterRequest: openFightRequest,
    masterRequestFocusToken: options.openFightPanel ? 1 : 0,
    onSelectMove: noop,
    onUseMove: noop,
    onUseMultiHit: noop,
    onToggleZMove: noop,
    onActivateMega: noop,
    onMaintainMega: noop,
    onEndTransform: noop,
    onActivateDynamax: noop,
    onActivateTera: noop,
    onMorphosynchroCure: noop,
    onUseBagItem: () => null,
    onReaction: noop,
    onUseReactionMove: noop,
    onCompletePivotSwitch: noop,
    onSkipPivotSwitch: noop,
    onApplyDamage: noop,
    onApplyEffects: noop,
    onEndRound: noop,
    onSpendWill: noop,
    onRollInitiative: noop,
    onSelectCombatant: noop,
    onSwap: noop,
    onSelectBall: noop,
    onRollThrow: noop,
    onAttemptCapture: noop,
    onAddCaught: noop,
    onPatchBattle: noop,
    onWeather: noop,
    onActionNumber: noop,
    onModifier: noop,
    onResetModifiers: noop,
    onClearLog: noop,
    ...overrides,
  };
}

describe('Player Arena PR 1 i18n (BattlefieldHud & FightMenuPanel)', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests({
      species: {},
      moves: {
        fulmine: { name: 'Thunderbolt' },
        braciere: { name: 'Ember' },
        ruggito: { name: 'Growl' },
        azione: { name: 'Tackle' },
        solarraggio: { name: 'Solar Beam' },
        volo: { name: 'Fly' },
      },
      abilities: {
        statico: { name: 'Static' },
      },
      items: {
        avanzi: { name: 'Leftovers' },
      },
    });
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    vi.restoreAllMocks();
  });

  it('localizes BattlefieldHud status chips, modifiers, field effects, and dialogue buttons in IT and EN', () => {
    const attacker = makePokemon('pk-atk', 'pikachu', 'Sparky', {
      currentHp: 2,
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
      flinched: true,
      trappedRounds: 2,
      substituteHp: 3,
      perishSongRounds: 2,
      chargingMove: {
        moveId: 'solarraggio',
        moveNameIt: 'Solarraggio',
        startedRound: 1,
      },
      outOfRange: {
        moveId: 'volo',
        moveNameIt: 'Volo',
        zone: 'sky',
        startedRound: 1,
      },
      heldItem: 'avanzi',
      itemKnockedOff: true,
      isSeeded: true,
      isCursed: true,
      volatileAbilityId: 'statico',
    });

    const battlefield = {
      ...createEmptyBattlefield(),
      terrain: 'electric' as const,
      trickRoomActive: true,
      attackerTailwindRounds: 3,
      attackerTransform: {
        kind: 'terastallize' as const,
        teraType: 'Water' as const,
      },
    };

    const props = makeProps({
      attacker,
      activeWeather: 'rain',
      battlefield,
      arena: {
        battleStatus: 'active',
        round: 1,
        attackerId: 'pk-atk',
        defenderId: 'pk-def',
        attackerActionNumber: 1,
        defenderActionNumber: 1,
        attackerModifiers: { ...makeEmptyModifiers(), strength: 2 },
        defenderModifiers: { ...makeEmptyModifiers(), defense: -2 },
        battlefield,
        combatLog: [],
      },
      accuracyResult: {
        diceRoll: {
          dice: [6, 5],
          successes: 2,
          poolSize: 2,
          isCritical: false,
          isBotch: false,
        },
        rolls: [6, 5],
        successes: 2,
        critical: false,
        fumble: false,
        hit: true,
        requiredSuccesses: 1,
      } as unknown as PlayerArenaViewProps['accuracyResult'],
      onResolveHitOneTap: () => {},
    });

    // Italian
    setLanguage('it');
    const htmlIt = renderToStaticMarkup(<PlayerArenaView {...props} />);
    expect(htmlIt).toContain('STADIO LOTTA');
    expect(htmlIt).toContain('Meteo: Pioggia');
    expect(htmlIt).toContain('Campo: Campo Elettrico');
    expect(htmlIt).toContain('Distortozona');
    expect(htmlIt).toContain('Ventoincoda');
    expect(htmlIt).toContain('TERA Acqua');
    expect(htmlIt).toContain('Bruciatura 1°');
    expect(htmlIt).toContain('BRU');
    expect(htmlIt).toContain('Tentennamento');
    expect(htmlIt).toContain('Intrappolato (2R)');
    expect(htmlIt).toContain('Sostituto 3 PS');
    expect(htmlIt).toContain('Ultimocanto: 2');
    expect(htmlIt).toContain('Carica: Solarraggio');
    expect(htmlIt).toContain('Fuori Tiro: Volo');
    expect(htmlIt).toContain('Dolore −');
    expect(htmlIt).toContain('For +2');
    expect(htmlIt).toContain('Dif -2');
    expect(htmlIt).toContain('Strumento rimosso');
    expect(htmlIt).toContain('Avanzi');
    expect(htmlIt).toContain('Parassiseme');
    expect(htmlIt).toContain('Maledizione');
    expect(htmlIt).toContain('Traccia: Statico');
    expect(htmlIt).toContain('Risolvi Colpo');
    expect(htmlIt).toContain('Cronologia &amp; Dadi');

    // English
    setLanguage('en');
    const htmlEn = renderToStaticMarkup(<PlayerArenaView {...props} />);
    expect(htmlEn).toContain('BATTLE STADIUM');
    expect(htmlEn).toContain('Weather: Rain');
    expect(htmlEn).toContain('Terrain: Electric Terrain');
    expect(htmlEn).toContain('Trick Room');
    expect(htmlEn).toContain('Tailwind');
    expect(htmlEn).toContain('TERA Water');
    expect(htmlEn).toContain('Burn 1');
    expect(htmlEn).toContain('BRN');
    expect(htmlEn).toContain('Flinched');
    expect(htmlEn).toContain('Trapped (2R)');
    expect(htmlEn).toContain('Substitute 3 HP');
    expect(htmlEn).toContain('Perish Song: 2');
    expect(htmlEn).toContain('Charging: Solar Beam');
    expect(htmlEn).toContain('Out of Range: Fly');
    expect(htmlEn).toContain('Pain −');
    expect(htmlEn).toContain('Str +2');
    expect(htmlEn).toContain('Def -2');
    expect(htmlEn).toContain('Item knocked off');
    expect(htmlEn).toContain('Leftovers');
    expect(htmlEn).toContain('Leech Seed');
    expect(htmlEn).toContain('Cursed');
    expect(htmlEn).toContain('Trace: Static');
    expect(htmlEn).toContain('Resolve Hit');
    expect(htmlEn).toContain('History &amp; Dice');

    // Ensure no Italian status/field strings leak into English HUD
    expect(htmlEn).not.toContain('Tentennamento');
    expect(htmlEn).not.toContain('Intrappolato');
    expect(htmlEn).not.toContain('Sostituto');
    expect(htmlEn).not.toContain('Ultimocanto');
    expect(htmlEn).not.toContain('Strumento rimosso');
    expect(htmlEn).not.toContain('Parassiseme');
    expect(htmlEn).not.toContain('Maledizione');
    expect(htmlEn).not.toContain('Distortozona');
    expect(htmlEn).not.toContain('Ventoincoda');
  });

  it('localizes FightMenuPanel move names, power labels, effectiveness badges, out-of-range banners, and CTA in IT and EN', () => {
    const defender = makePokemon('pk-def', 'squirtle', 'Shellby', {
      isWild: true,
      substituteHp: 2,
      outOfRange: {
        moveId: 'volo',
        moveNameIt: 'Volo',
        zone: 'sky',
        startedRound: 1,
      },
    });
    const props = makeProps(
      {
        defender,
        disobedienceInfo: {
          requiresCheck: true,
          reasonIt: 'Rango superiore',
          rankGap: 1,
          lowLoyalty: false,
          difficulty: 2,
          dicePool: 3,
        },
        onRollDisobedienceCheck: () => {},
      },
      { openFightPanel: true },
    );

    // Italian
    setLanguage('it');
    const htmlIt = renderToStaticMarkup(<PlayerArenaView {...props} />);
    expect(htmlIt).toContain('Fulmine');
    expect(htmlIt).toContain('Braciere');
    expect(htmlIt).toContain('Ruggito');
    expect(htmlIt).toContain('POT 3');
    expect(htmlIt).toContain('Super Efficace (+1)');
    expect(htmlIt).toContain('Poco Efficace (−1)');
    expect(htmlIt).toContain('Rischio Disobbedienza');
    expect(htmlIt).toContain('Tira Obbedienza');
    expect(htmlIt).toContain('Colpisce Sostituto (2 PS)');
    expect(htmlIt).toContain('Usa Fulmine');

    // English
    setLanguage('en');
    const htmlEn = renderToStaticMarkup(<PlayerArenaView {...props} />);
    expect(htmlEn).toContain('Thunderbolt');
    expect(htmlEn).toContain('Ember');
    expect(htmlEn).toContain('Growl');
    expect(htmlEn).toContain('PWR 3');
    expect(htmlEn).toContain('Super Effective (+1)');
    expect(htmlEn).toContain('Not Very Effective (−1)');
    expect(htmlEn).toContain('Out of Range');
    expect(htmlEn).toContain('Fly');
    expect(htmlEn).toContain('Disobedience Risk (Rank higher than Trainer)');
    expect(htmlEn).toContain('Roll Obedience');
    expect(htmlEn).toContain('Hits Substitute (2 HP)');
    expect(htmlEn).toContain('Use Thunderbolt');

    expect(htmlEn).not.toContain('POT 3');
    expect(htmlEn).not.toContain('Super Efficace');
    expect(htmlEn).not.toContain('Poco Efficace');
    expect(htmlEn).not.toContain('Rischio Disobbedienza');
    expect(htmlEn).not.toContain('Colpisce Sostituto');
    expect(htmlEn).not.toContain('Usa Fulmine');
  });

  it('localizes Dynamax move names, Guard/Barrier power labels, and Immune effectiveness badges in EN', () => {
    const data = makeGameData();
    const ghostDefender = makePokemon('pk-def', 'gengar', 'Shade', {
      isWild: true,
    });
    const battlefield = {
      ...createEmptyBattlefield(),
      attackerTransform: {
        kind: 'dynamax' as const,
        roundsRemaining: 3,
      },
    };
    const props = makeProps(
      {
        data,
        defender: ghostDefender,
        defenderSpecies: data.speciesMap.gengar,
        battlefield,
        arena: {
          battleStatus: 'active',
          round: 1,
          attackerId: 'pk-atk',
          defenderId: 'pk-def',
          attackerActionNumber: 1,
          defenderActionNumber: 1,
          attackerModifiers: makeEmptyModifiers(),
          defenderModifiers: makeEmptyModifiers(),
          battlefield,
          combatLog: [],
        },
        selectedMove: data.movesMap.azione,
        activeMoveId: 'azione',
      },
      { openFightPanel: true },
    );

    setLanguage('en');
    const htmlEn = renderToStaticMarkup(<PlayerArenaView {...props} />);
    expect(htmlEn).toContain('Max Lightning');
    expect(htmlEn).toContain('Max Guard');
    expect(htmlEn).toContain('Max Strike');
    expect(htmlEn).toContain('PWR 3+2');
    expect(htmlEn).toContain('GRD');
    expect(htmlEn).toContain('Immune');
    expect(htmlEn).toContain('Use Max Strike');

    expect(htmlEn).not.toContain('Dynasaetta');
    expect(htmlEn).not.toContain('Dynabarriera');
    expect(htmlEn).not.toContain('Dynattacco');
    expect(htmlEn).not.toContain('POT 3+2');
  });

  it('localizes Disabled and Psychic Terrain move block warnings in PlayerArenaShell without hardcoded Italian fallbacks', () => {
    expect(
      translate('playerArena.shell.disabledMoveBlockedFallback', undefined, 'en'),
    ).toBe('⚠️ Disable [p. 89]: move blocked.');
    expect(
      translate(
        'playerArena.shell.disabledMoveNamedFallback',
        { pokemon: 'Sparky', move: 'Thunderbolt' },
        'en',
      ),
    ).toBe('⚠️ Disable [p. 89]: Sparky cannot use Thunderbolt.');
    expect(
      translate(
        'playerArena.shell.psychicTerrainMoveBlockedFallback',
        { pokemon: 'Sparky', move: 'Quick Attack' },
        'en',
      ),
    ).toBe(
      'Psychic Terrain: Sparky cannot use Quick Attack (use Master Override to bypass).',
    );
    expect(
      translate(
        'playerArena.shell.psychicTerrainMoveBlockedFallback',
        { pokemon: 'Sparky', move: 'Attacco Rapido' },
        'it',
      ),
    ).toBe(
      'Campo Psichico: Sparky non può usare Attacco Rapido (usa Override Master per aggirare).',
    );

    expect(playerArenaShellSource).toContain(
      "t('playerArena.shell.disabledMoveBlockedFallback')",
    );
    expect(playerArenaShellSource).toContain(
      "t('playerArena.shell.disabledMoveNamedFallback'",
    );
    expect(playerArenaShellSource).toContain(
      "t('playerArena.shell.psychicTerrainMoveBlockedFallback'",
    );
    expect(playerArenaShellSource).not.toContain('Inibizione [p. 89]');
    expect(playerArenaShellSource).not.toContain('Campo Psichico:');
  });
});
