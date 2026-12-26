import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameData } from '../../hooks/useGameData';
import {
  calculateDerivedStats,
  createEmptyBattlefield,
  normalizeTrainer,
} from '../../engine';
import type {
  ArenaState,
  MasterArenaReactionRequest,
  MasterBattleOptions,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  StatModifiers,
  TypeChart,
} from '../../types';

const spies = vi.hoisted(() => ({
  calculateAccuracyPool: vi.fn(),
  calculateDamagePool: vi.fn(),
}));

vi.mock('../../engine', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../engine')>();
  return {
    ...actual,
    calculateAccuracyPool: (
      ...args: Parameters<typeof actual.calculateAccuracyPool>
    ) => {
      spies.calculateAccuracyPool(...args);
      return actual.calculateAccuracyPool(...args);
    },
    calculateDamagePool: (
      ...args: Parameters<typeof actual.calculateDamagePool>
    ) => {
      spies.calculateDamagePool(...args);
      return actual.calculateDamagePool(...args);
    },
  };
});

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
    baseHp: 4,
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
  overrides: Partial<MoveData> & { id: string; nameIt: string },
): MoveData {
  return {
    name: overrides.nameIt,
    type: 'Electric',
    category: 'Special',
    power: 3,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    damageAttribute: 'special',
    target: 'foe',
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
      allure: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    knownMoveIds: ['fulmine', 'ruggito', 'movimento-sismico'],
    statuses: [],
    isWild: false,
    ...overrides,
  } as unknown as PokemonInstance;
}

function makeGameData(): GameData {
  const pikachu = makeSpecies('pikachu', 'Pikachu', ['Electric']);
  const squirtle = makeSpecies('squirtle', 'Squirtle', ['Water']);
  const thunderbolt = makeMove({
    id: 'fulmine',
    nameIt: 'Fulmine',
    type: 'Electric',
    category: 'Special',
    power: 3,
  });
  const growl = makeMove({
    id: 'ruggito',
    nameIt: 'Ruggito',
    type: 'Normal',
    category: 'Support',
    power: 0,
    accuracyAttributes: ['cute'],
    accuracySkills: ['perform'],
    effectIt: 'Riduce la Forza del bersaglio.',
  });
  const seismicToss = makeMove({
    id: 'movimento-sismico',
    nameIt: 'Movimento Sismico',
    type: 'Fight',
    category: 'Physical',
    power: 0,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['brawl'],
    effectIt: 'Infligge danni fissi in base al Rango.',
  });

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
    Normal: {
      nameIt: 'Normale',
      color: '#A8A77A',
      weaknesses: ['Fight'],
      resistances: [],
      immunities: ['Ghost'],
    },
    Fight: {
      nameIt: 'Lotta',
      color: '#C22E28',
      weaknesses: ['Flying', 'Psychic', 'Fairy'],
      resistances: ['Bug', 'Rock', 'Dark'],
      immunities: [],
    },
  } as unknown as TypeChart;

  return {
    pokedex: [pikachu, squirtle],
    speciesMap: { pikachu, squirtle },
    moves: [thunderbolt, growl, seismicToss],
    movesMap: {
      fulmine: thunderbolt,
      ruggito: growl,
      'movimento-sismico': seismicToss,
    },
    abilities: [],
    abilitiesMap: {},
    items: [],
    itemsMap: {},
    typeChart,
  };
}

function makeProps(
  overrides: Partial<PlayerArenaViewProps> = {},
  options: { openFightPanel?: boolean } = {},
): PlayerArenaViewProps {
  const data = makeGameData();
  const attacker =
    overrides.attacker ?? makePokemon('pk-atk', 'pikachu', 'Sparky');
  const defender =
    overrides.defender ??
    makePokemon('pk-def', 'squirtle', 'Shellby', { isWild: true });
  const attackerSpecies = data.speciesMap[attacker.speciesId];
  const defenderSpecies = data.speciesMap[defender.speciesId];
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
          reason: 'Scegli una mossa',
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
    battlefield: arena.battlefield ?? createEmptyBattlefield(),
    masterBattleOptions: makeMasterOptions(),
    groups: [
      {
        key: 'team',
        label: 'Ash',
        items: [{ refId: attacker.instanceId, pokemon: attacker }],
      },
      {
        key: 'wild',
        label: 'Selvatico',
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

describe('PlayerArena inline dice formulas and HUD stat-stage badges', () => {
  beforeEach(() => {
    spies.calculateAccuracyPool.mockClear();
    spies.calculateDamagePool.mockClear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not invoke calculateAccuracyPool or calculateDamagePool when panel is null', () => {
    const props = makeProps({}, { openFightPanel: false });
    const html = renderToStaticMarkup(<PlayerArenaView {...props} />);

    expect(html).toContain('Sparky');
    expect(spies.calculateAccuracyPool).not.toHaveBeenCalled();
    expect(spies.calculateDamagePool).not.toHaveBeenCalled();
  });

  it('renders both Precisione and Danno stimato inside SelectedMoveInspector for a damaging move when LOTTA is open', () => {
    const props = makeProps({}, { openFightPanel: true });
    const html = renderToStaticMarkup(<PlayerArenaView {...props} />);

    expect(spies.calculateAccuracyPool).toHaveBeenCalledTimes(1);
    expect(spies.calculateDamagePool).toHaveBeenCalledTimes(1);
    expect(html).toContain('Precisione');
    expect(html).toContain('Danno stimato');
    expect(html).toContain('d6 (Richiesti: 1)');
  });

  it('renders Precisione without a Danno stimato box for a Support move', () => {
    const data = makeGameData();
    const props = makeProps(
      {
        selectedMove: data.movesMap.ruggito,
        activeMoveId: 'ruggito',
      },
      { openFightPanel: true },
    );
    const html = renderToStaticMarkup(<PlayerArenaView {...props} />);

    expect(spies.calculateAccuracyPool).toHaveBeenCalledTimes(1);
    expect(spies.calculateDamagePool).not.toHaveBeenCalled();
    expect(html).toContain('Precisione');
    expect(html).not.toContain('Danno stimato');
  });

  it('renders non-zero stat-stage badges on HudCard and hides zero-value stages', () => {
    const props = makeProps({
      arena: {
        battleStatus: 'active',
        round: 1,
        attackerId: 'pk-atk',
        defenderId: 'pk-def',
        attackerActionNumber: 1,
        defenderActionNumber: 1,
        attackerModifiers: {
          ...makeEmptyModifiers(),
          strength: 2,
          accuracy: -1,
        },
        defenderModifiers: {
          ...makeEmptyModifiers(),
          defense: -2,
          spDefense: 1,
        },
        battlefield: createEmptyBattlefield(),
        combatLog: [],
      },
    });
    const html = renderToStaticMarkup(<PlayerArenaView {...props} />);

    expect(html).toContain('For +2');
    expect(html).toContain('Prec -1');
    expect(html).toContain('Dif -2');
    expect(html).toContain('D.Sp +1');
    expect(html).not.toContain('Spe +0');
    expect(html).not.toContain('Des 0');
  });

  it('hides enemy stat-stage chips and suppresses Danno stimato when hideEnemyDetails is enabled for a non-Master player', () => {
    const confusedTangledFeetDefender = makePokemon(
      'pk-def',
      'squirtle',
      'Shellby',
      {
        isWild: true,
        abilityId: 'tangled-feet',
        statuses: [
          { id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 },
        ],
      },
    );
    const props = makeProps(
      {
        isLive: true,
        isRoomMaster: false,
        hideEnemyDetails: true,
        defender: confusedTangledFeetDefender,
        arena: {
          battleStatus: 'active',
          round: 1,
          attackerId: 'pk-atk',
          defenderId: 'pk-def',
          attackerActionNumber: 1,
          defenderActionNumber: 1,
          attackerModifiers: { ...makeEmptyModifiers(), strength: 2 },
          defenderModifiers: { ...makeEmptyModifiers(), defense: -1 },
          battlefield: createEmptyBattlefield(),
          combatLog: [],
        },
      },
      { openFightPanel: true },
    );
    const html = renderToStaticMarkup(<PlayerArenaView {...props} />);

    // Attacker's own stat badge and own Precisione formula remain visible
    expect(html).toContain('For +2');
    expect(html).toContain('Precisione');
    // Enemy stat badge and Danno stimato are hidden
    expect(html).not.toContain('Dif -1');
    expect(html).not.toContain('Danno stimato');
    expect(spies.calculateDamagePool).not.toHaveBeenCalled();
    // Tangled Feet (-2 penalty) from hidden defender must not leak into Precisione
    expect(html).not.toContain('−2 succ. penalità');
  });

  it('suppresses Danno stimato when hideMoveEffectiveness is enabled for a non-Master player', () => {
    const props = makeProps(
      {
        isRoomMaster: false,
        hideEnemyDetails: false,
        masterBattleOptions: makeMasterOptions({
          hideMoveEffectiveness: true,
        }),
      },
      { openFightPanel: true },
    );
    const html = renderToStaticMarkup(<PlayerArenaView {...props} />);

    expect(html).toContain('Precisione');
    expect(html).not.toContain('Danno stimato');
    expect(spies.calculateDamagePool).not.toHaveBeenCalled();
  });

  it('keeps formulas and enemy stat-stage chips visible for Room Masters even with hideEnemyDetails and hideMoveEffectiveness', () => {
    const props = makeProps(
      {
        isLive: true,
        isRoomMaster: true,
        hideEnemyDetails: true,
        masterBattleOptions: makeMasterOptions({
          hideMoveEffectiveness: true,
        }),
        arena: {
          battleStatus: 'active',
          round: 1,
          attackerId: 'pk-atk',
          defenderId: 'pk-def',
          attackerActionNumber: 1,
          defenderActionNumber: 1,
          attackerModifiers: { ...makeEmptyModifiers(), strength: 2 },
          defenderModifiers: { ...makeEmptyModifiers(), defense: -1 },
          battlefield: createEmptyBattlefield(),
          combatLog: [],
        },
      },
      { openFightPanel: true },
    );
    const html = renderToStaticMarkup(<PlayerArenaView {...props} />);

    expect(html).toContain('For +2');
    expect(html).toContain('Dif -1');
    expect(html).toContain('Precisione');
    expect(html).toContain('Danno stimato');
    expect(spies.calculateDamagePool).toHaveBeenCalledTimes(1);
  });
});
