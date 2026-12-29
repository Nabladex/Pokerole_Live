import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  calculateCaptureParameters,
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
  TurnTrackerState,
  TypeChart,
} from '../../types';
import { MasterActionsTab } from './MasterActionsTab';
import type { MasterActionsTabCtx } from './masterUiTypes';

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

function buildCtx(overrides: Partial<MasterActionsTabCtx> = {}): MasterActionsTabCtx {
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

  const speciesMap: Record<string, PokemonSpecies> = {
    pikachu: makeSpecies('pikachu', 'Pikachu', 4),
    zubat: makeSpecies('zubat', 'Zubat', 3),
    oddish: makeSpecies('oddish', 'Oddish', 4),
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
    name: 'Master',
    inventory: {
      'poke-ball': 5,
      'great-ball': 2,
    },
  });

  const tracker: TurnTrackerState = {
    active: false,
    round: 2,
    entries: [],
    activeTurnRefId: null,
    freeplayPaused: false,
  };

  const activeArena: ArenaState = {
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
    turnTracker: tracker,
  };

  const captureTarget = overrides.captureTarget ?? oddish;
  const captureTargetSpecies =
    overrides.captureTargetSpecies ?? speciesMap[captureTarget.speciesId]!;
  const captureParams =
    overrides.captureParams ??
    calculateCaptureParameters(
      captureTarget,
      captureTargetSpecies,
      overrides.effectiveBallId ?? 'great-ball',
      { inCave: false, isNight: true, inWater: false, round: 2, defenseMode: 'tabletop' },
    );

  return {
    data,
    trainer,
    normalizedTrainer: trainer,
    combatantsById: {
      'ally-1': ally,
      'wild:wild-1': zubat,
      'wild:wild-2': oddish,
    },
    groupedRoomCombatants: [],
    groupedLocalCombatants: [],
    addCaughtOrObtainedPokemon: vi.fn().mockReturnValue({
      destination: 'added_to_team',
    }),
    removeWildPokemon: vi.fn(),
    addRoomCaughtPokemon: vi.fn().mockResolvedValue({ ok: true }),
    removeRoomWild: vi.fn(),
    isLive: false,
    applyArenaMoveStatChange: vi.fn(),
    applyRoomMoveStatChange: vi.fn(),
    activeDefenseMode: 'tabletop',
    activeWeather: 'none',
    activeSceneClock: { day: 2, timeOfDay: 'night', environment: 'open', sceneCount: 1 },
    activeTurnTracker: tracker,
    isTrackerAutoCounting: false,
    activeArena,
    masterBattleOptions: {
      freePokeballs: false,
      allowFreeTransformations: false,
      dynamaxSpotActive: false,
      hideMoveEffectiveness: false,
    },
    activeBattlefield: createEmptyBattlefield(),
    patchBattlefield: vi.fn(),
    attacker: ally,
    defender: zubat,
    attackerRefId: 'ally-1',
    defenderRefId: 'wild:wild-1',
    attackerSpecies: speciesMap.pikachu,
    defenderSpecies: speciesMap.zubat,
    setLastCapturedWildInfo: vi.fn(),
    effectiveAttackerActionNumber: 1,
    effectiveHoldBackHalf: false,
    effectiveShieldActive: false,
    effectiveExtraDice: 0,
    effectiveAccuracyResult: null,
    effectiveReactionResult: null,
    effectiveBallId: 'great-ball',
    effectiveThrowRollResult: null,
    effectiveCaptureResult: null,
    attackerIgnoredPain: 0,
    selectedMove: undefined,
    hitChecklist: {
      applyDamageAndRecoil: true,
      applyMoveEffectsAndChance: true,
      applyFieldDrainAndPivot: true,
      spendWillPoint: false,
      applyContactAndBerries: true,
    },
    overrideOutOfRange: false,
    terrainRoundsLeft: 0,
    resolveHitBusy: false,
    recruitBusy: false,
    setRecruitBusy: vi.fn(),
    recruitInFlightRef: { current: false },
    attackerDerived: calculateDerivedStats(ally, speciesMap.pikachu, 'tabletop'),
    defenderDerived: calculateDerivedStats(zubat, speciesMap.zubat, 'tabletop'),
    mutateCombatantPokemon: vi.fn(),
    logCombatEvent: vi.fn(),
    patchLiveBattle: vi.fn(),
    applyHeldBerryCheck: vi.fn((pk) => ({ pokemon: pk, logText: null })),
    handleCompleteBattleWithRewards: vi.fn().mockResolvedValue(undefined),
    handleReaction: vi.fn().mockReturnValue(null),
    handleUseDefenderReactionMove: vi.fn().mockReturnValue(null),
    incrementCombatantActions: vi.fn(),
    handleEndRound: vi.fn(),
    isNight: true,
    inCave: false,
    inWater: false,
    hasCaptureEnvOverride: false,
    setIsNightOverride: vi.fn(),
    setInCaveOverride: vi.fn(),
    setInWaterOverride: vi.fn(),
    consumeBallFromBag: true,
    setConsumeBallFromBag: vi.fn(),
    addedCaughtMsg: null,
    setAddedCaughtMsg: vi.fn(),
    addCaughtBusy: false,
    ballFetchMsg: null,
    captureWildTargets: [
      { refId: 'wild:wild-1', pokemon: zubat, species: speciesMap.zubat },
      { refId: 'wild:wild-2', pokemon: oddish, species: speciesMap.oddish },
    ],
    captureTargetRefId: 'wild:wild-2',
    captureTarget,
    captureTargetSpecies,
    setCaptureTargetRefId: vi.fn(),
    captureParams,
    escapeMasterOverride: false,
    setEscapeMasterOverride: vi.fn(),
    lastWildEscapeResult: null,
    handleRollTrainerThrow: vi.fn(),
    handleAttemptCapture: vi.fn().mockResolvedValue(undefined),
    handleAddCaughtToTeam: vi.fn().mockResolvedValue(undefined),
    handleAttemptWildEscape: vi.fn(),
    effectiveSceneIgnoredPain: {},
    ...overrides,
  };
}

describe('MasterActionsTab — Tenta Cattura inline wild target selector', () => {
  it('renders inline wild target chips in 2v2/Horde encounters and binds throw button to the selected capture target', () => {
    const html = renderToStaticMarkup(
      createElement(MasterActionsTab, { ctx: buildCtx() }),
    );
    expect(html).toContain('Bersaglio cattura');
    expect(html).toContain('Zubat');
    expect(html).toContain('Oddish');
    expect(html).toContain('Lancia Mega Ball su Oddish');
    expect(html).toContain('Recluta per Amicizia');
  });

  it('omits multi-chip picker in 1v1 encounters and displays single-line target summary', () => {
    const zubat = makePokemon('wild-1', 'zubat', 'Zubat', {
      isWild: true,
      currentHp: 5,
    });
    const zubatSpecies = makeSpecies('zubat', 'Zubat', 3);
    const html = renderToStaticMarkup(
      createElement(MasterActionsTab, {
        ctx: buildCtx({
          captureWildTargets: [
            { refId: 'wild:wild-1', pokemon: zubat, species: zubatSpecies },
          ],
          captureTargetRefId: 'wild:wild-1',
          captureTarget: zubat,
          captureTargetSpecies: zubatSpecies,
        }),
      }),
    );
    expect(html).not.toContain('aria-label="Bersaglio cattura"');
    expect(html).toContain('Zubat');
    expect(html).toContain('Lancia Mega Ball');
    expect(html).not.toContain('Lancia Mega Ball su Zubat');
  });

  it('shows Corebook v3.0 ITA KO capture penalty warning when Master selects a KO wild target', () => {
    const koOddish = makePokemon('wild-2', 'oddish', 'Oddish', {
      isWild: true,
      currentHp: 0,
    });
    const oddishSpecies = makeSpecies('oddish', 'Oddish', 4);
    const zubat = makePokemon('wild-1', 'zubat', 'Zubat', {
      isWild: true,
      currentHp: 5,
    });
    const zubatSpecies = makeSpecies('zubat', 'Zubat', 3);
    const html = renderToStaticMarkup(
      createElement(MasterActionsTab, {
        ctx: buildCtx({
          captureWildTargets: [
            { refId: 'wild:wild-1', pokemon: zubat, species: zubatSpecies },
            { refId: 'wild:wild-2', pokemon: koOddish, species: oddishSpecies },
          ],
          captureTargetRefId: 'wild:wild-2',
          captureTarget: koOddish,
          captureTargetSpecies: oddishSpecies,
        }),
      }),
    );
    expect(html).toContain('(KO)');
    expect(html).toContain('Bersaglio KO: tutti i bonus persi');
  });
});
