import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  calculateDerivedStats,
  createEmptyBattlefield,
  normalizeTrainer,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import type {
  ArenaState,
  PokemonInstance,
  PokemonSpecies,
  StatModifiers,
  TypeChart,
} from '../../types';
import { CaptureMenuPanel } from './BagCaptureTeamPanels';
import type { PlayerArenaViewProps } from './types';
import type { PlayerArenaCtx } from './usePlayerArenaController';

function makeModifiers(): StatModifiers {
  return {
    strength: 0,
    special: 0,
    dexterity: 0,
    defense: 0,
    spDefense: 0,
    accuracy: 0,
  };
}

function makeSpecies(id: string, name: string, baseHp = 4): PokemonSpecies {
  return {
    id,
    dexNumber: 1,
    name,
    types: ['Normal'],
    baseHp,
    attributes: {
      strength: { min: 1, max: 3 },
      dexterity: { min: 1, max: 3 },
      vitality: { min: 1, max: 3 },
      special: { min: 1, max: 3 },
      insight: { min: 1, max: 3 },
    },
    abilities: ['Static'],
    learnset: [],
    recommendedRank: 'starter',
  } as unknown as PokemonSpecies;
}

function makePokemon(
  instanceId: string,
  speciesId: string,
  nickname: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  const base: PokemonInstance = {
    instanceId,
    speciesId,
    nickname,
    rank: 'starter',
    nature: 'Hardy',
    abilityId: 'static',
    isWild: false,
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
    currentHp: 6,
    currentWill: 3,
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    statuses: [],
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
    knownMoveIds: ['tackle'],
  };
  return Object.assign(base, overrides);
}

function buildPropsAndCtx(
  overrides: Partial<PlayerArenaViewProps> = {},
  ctxOverrides: Partial<PlayerArenaCtx> = {},
): { p: PlayerArenaViewProps; ctx: PlayerArenaCtx } {
  const ally = makePokemon('ally-1', 'pikachu', 'Pikachu');
  const zubat = makePokemon('wild-1', 'zubat', 'Zubat', {
    isWild: true,
    currentHp: 5,
  });
  const oddish = makePokemon('wild-2', 'oddish', 'Oddish', {
    isWild: true,
    currentHp: 2,
    statuses: [{ id: 'paralysis', roundsElapsed: 1, treatmentSuccesses: 0 }],
  });
  const spinarak = makePokemon('wild-3', 'spinarak', 'Spinarak', {
    isWild: true,
    currentHp: 4,
    specialWildTag: 'uncatchable',
  });

  const speciesMap: Record<string, PokemonSpecies> = {
    pikachu: makeSpecies('pikachu', 'Pikachu', 4),
    zubat: makeSpecies('zubat', 'Zubat', 3),
    oddish: makeSpecies('oddish', 'Oddish', 4),
    spinarak: makeSpecies('spinarak', 'Spinarak', 3),
  };

  const data = {
    pokedex: Object.values(speciesMap),
    speciesMap,
    moves: [],
    movesMap: {},
    abilities: [],
    abilitiesMap: {},
    items: [],
    itemsMap: {},
    typeChart: {} as TypeChart,
    loading: false,
    error: null,
  } as unknown as GameData;

  const trainer = normalizeTrainer({
    name: 'Red',
    inventory: {
      'poke-ball': 4,
      'great-ball': 2,
    },
  });

  const arena: ArenaState = {
    attackerId: 'ally-1',
    defenderId: 'wild:wild-1',
    battleStatus: 'active',
    round: 2,
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: makeModifiers(),
    defenderModifiers: makeModifiers(),
    combatLog: [],
    battlefield: createEmptyBattlefield(),
  };

  const p: PlayerArenaViewProps = {
    data,
    isLive: false,
    roomCode: null,
    trainer,
    ownTeam: [{ refId: 'ally-1', pokemon: ally }],
    attacker: ally,
    defender: zubat,
    attackerSpecies: speciesMap.pikachu,
    defenderSpecies: speciesMap.zubat,
    attackerDerived: calculateDerivedStats(ally, speciesMap.pikachu, 'tabletop'),
    defenderDerived: calculateDerivedStats(zubat, speciesMap.zubat, 'tabletop'),
    attackerRefId: 'ally-1',
    defenderRefId: 'wild:wild-1',
    attackerIgnoredPain: 0,
    defenderIgnoredPain: 0,
    arena,
    battlefield: createEmptyBattlefield(),
    masterBattleOptions: {
      freePokeballs: false,
      allowFreeTransformations: false,
      dynamaxSpotActive: false,
      hideMoveEffectiveness: false,
    },
    groups: [],
    activeWeather: 'none',
    sceneClock: { day: 2, timeOfDay: 'night', environment: 'open', sceneCount: 1 },
    activeMoveId: 'tackle',
    accuracyResult: null,
    reactionResult: null,
    damageResult: null,
    damageApplied: false,
    effectsApplied: false,
    attackerInit: null,
    defenderInit: null,
    ballId: 'great-ball',
    throwResult: null,
    captureResult: null,
    addedCaughtMsg: null,
    holdBackHalf: false,
    shieldActive: false,
    extraDice: 0,
    hasClashMove: false,
    useZMoveNext: false,
    captureTargetRefId: 'wild:wild-2',
    onSelectCaptureTarget: vi.fn(),
    combatantSlots: [
      {
        refId: 'ally-1',
        pokemon: ally,
        species: speciesMap.pikachu,
        displayName: 'Pikachu',
        side: 'ally',
        maxHp: 6,
      },
      {
        refId: 'wild:wild-1',
        pokemon: zubat,
        species: speciesMap.zubat,
        displayName: 'Zubat',
        side: 'foe',
        maxHp: 5,
      },
      {
        refId: 'wild:wild-2',
        pokemon: oddish,
        species: speciesMap.oddish,
        displayName: 'Oddish',
        side: 'foe',
        maxHp: 6,
      },
      {
        refId: 'wild:wild-3',
        pokemon: spinarak,
        species: speciesMap.spinarak,
        displayName: 'Spinarak',
        side: 'foe',
        maxHp: 4,
      },
    ],
    onSelectMove: vi.fn(),
    onUseMove: vi.fn(),
    onUseMultiHit: vi.fn(),
    onToggleZMove: vi.fn(),
    onActivateMega: vi.fn(),
    onMaintainMega: vi.fn(),
    onEndTransform: vi.fn(),
    onActivateDynamax: vi.fn(),
    onActivateTera: vi.fn(),
    onMorphosynchroCure: vi.fn(),
    onUseBagItem: vi.fn().mockReturnValue(null),
    onReaction: vi.fn(),
    onUseReactionMove: vi.fn(),
    onCompletePivotSwitch: vi.fn(),
    onSkipPivotSwitch: vi.fn(),
    onApplyDamage: vi.fn(),
    onApplyEffects: vi.fn(),
    onEndRound: vi.fn(),
    onSpendWill: vi.fn(),
    onRollInitiative: vi.fn(),
    onSelectCombatant: vi.fn(),
    onSwap: vi.fn(),
    onSelectBall: vi.fn(),
    onRollThrow: vi.fn(),
    onAttemptCapture: vi.fn(),
    onAddCaught: vi.fn(),
    onPatchBattle: vi.fn(),
    onWeather: vi.fn(),
    onActionNumber: vi.fn(),
    onModifier: vi.fn(),
    onResetModifiers: vi.fn(),
    onClearLog: vi.fn(),
    ...overrides,
  };

  const ctx = {
    panel: 'capture',
    turnTracker: undefined,
    activeTurnEntry: null,
    isLiveNonMaster: false,
    isRefOwnedByLocalPlayer: (refId: string | null | undefined) =>
      refId === 'ally-1',
    isEnemyDetailsHiddenForRef: (refId: string | null | undefined) =>
      Boolean(p.hideEnemyDetails && refId !== 'ally-1'),
    ...ctxOverrides,
  } as unknown as PlayerArenaCtx;

  return { p, ctx };
}

describe('CaptureMenuPanel — inline wild target selector', () => {
  it('renders selectable wild foe chips in 2v2/Horde encounters with status icons and uncatchable disabled state', () => {
    const { p, ctx } = buildPropsAndCtx();
    const html = renderToStaticMarkup(
      createElement(CaptureMenuPanel, { p, ctx }),
    );
    expect(html).toContain('Bersaglio cattura');
    expect(html).toContain('Zubat');
    expect(html).toContain('(5/5 PS)');
    expect(html).toContain('Oddish');
    expect(html).toContain('(2/6 PS)');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('Spinarak');
    expect(html).toContain('Non catturabile');
    expect(html).toContain('disabled=""');
    expect(html).toContain('aria-label="Lancia Mega Ball su Oddish"');
    expect(html).toContain('Lancia Mega Ball!');
  });

  it('masks enemy HP numbers when hideEnemyDetails is active', () => {
    const { p, ctx } = buildPropsAndCtx({ hideEnemyDetails: true });
    const html = renderToStaticMarkup(
      createElement(CaptureMenuPanel, { p, ctx }),
    );
    expect(html).toContain('(???)');
    expect(html).not.toContain('(5/5 PS)');
    expect(html).not.toContain('(2/6 PS)');
  });

  it('renders a compact single-line target summary without multi-chip picker in 1v1 battles', () => {
    const zubat = makePokemon('wild-1', 'zubat', 'Zubat', {
      isWild: true,
      currentHp: 5,
    });
    const { p, ctx } = buildPropsAndCtx({
      defender: zubat,
      defenderRefId: 'wild:wild-1',
      captureTargetRefId: 'wild:wild-1',
      combatantSlots: [
        {
          refId: 'wild:wild-1',
          pokemon: zubat,
          displayName: 'Zubat',
          side: 'foe',
          maxHp: 5,
        },
      ],
    });
    const html = renderToStaticMarkup(
      createElement(CaptureMenuPanel, { p, ctx }),
    );
    expect(html).toContain('Bersaglio cattura:');
    expect(html).toContain('Zubat');
    expect(html).not.toContain('<fieldset');
  });
});
