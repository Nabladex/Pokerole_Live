import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createEmptyBattlefield, normalizeTrainer } from '../../engine';
import { ActionsMenuPanel } from '../playerArena/ActionsMenuPanel';
import { MasterActionsTab } from './MasterActionsTab';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type { PlayerArenaViewProps } from '../playerArena/types';
import type { PlayerArenaCtx } from '../playerArena/usePlayerArenaController';
import type { MasterActionsTabCtx } from './masterUiTypes';
import type {
  EnvChallengeId,
  PokemonInstance,
  PokemonSpecies,
} from '../../types';

function makeSpecies(): PokemonSpecies {
  return {
    id: 'pikachu',
    dexNumber: 25,
    name: 'Pikachu',
    types: ['Electric'],
    baseHp: 4,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 0.4,
    weightKg: 6,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 6 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: ['statico'],
    descriptionIt: '',
    learnset: [],
  };
}

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pk-1',
    speciesId: 'pikachu',
    abilityId: 'static',
    nature: 'hardy',
    nickname: 'Pikachu',
    rank: 'starter',
    currentHp: 2,
    currentWill: 3,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 0,
      stealth: 0,
    },
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    knownMoveIds: ['tackle'],
    statuses: [{ id: 'poison', roundsElapsed: 1, treatmentSuccesses: 0 }],
    loyalty: 2,
    happiness: 2,
    trainingPoints: 0,
    ...overrides,
  };
}

function makePlayerProps(envChallenge: EnvChallengeId): PlayerArenaViewProps {
  const species = makeSpecies();
  const attacker = makePokemon();
  const bf = { ...createEmptyBattlefield(), envChallenge };
  return {
    data: {
      pokedex: [species],
      speciesMap: { pikachu: species },
      moves: [],
      movesMap: {},
      items: [],
      itemsMap: {},
      abilities: [],
      abilitiesMap: {},
      natures: [],
      typeChart: {},
    },
    isLive: false,
    roomCode: null,
    isRoomMaster: true,
    trainer: normalizeTrainer({ name: 'Ash' }),
    ownTeam: [{ refId: 'pk-1', pokemon: attacker }],
    attacker,
    defender: null,
    attackerSpecies: species,
    attackerDerived: { maxHp: 6 } as PlayerArenaViewProps['attackerDerived'],
    defenderDerived: null,
    attackerRefId: 'pk-1',
    defenderRefId: null,
    arena: {
      battleStatus: 'active',
      round: 1,
      attackerId: 'pk-1',
      defenderId: null,
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      attackerModifiers: {},
      defenderModifiers: {},
      combatLog: [],
      battlefield: bf,
    },
    battlefield: bf,
    hasClashMove: false,
    onReaction: vi.fn(),
    onUseReactionMove: vi.fn(),
    onSpendWill: vi.fn(),
    onRollInitiative: vi.fn(),
    onEndRound: vi.fn(),
    onActionNumber: vi.fn(),
  } as unknown as PlayerArenaViewProps;
}

function makePlayerCtx(isLiveNonMaster = false): PlayerArenaCtx {
  return {
    panel: 'actions',
    isLiveNonMaster,
    controlsAttacker: true,
    isSelectedMoveNeverMiss: false,
    reactionMoveEntries: [],
    pain: 0,
    canReact: false,
    hasParallelPendingReactionsToResolve: false,
  } as unknown as PlayerArenaCtx;
}

function makeMasterCtx(envChallenge: EnvChallengeId): MasterActionsTabCtx {
  const species = makeSpecies();
  const attacker = makePokemon();
  const trainer = normalizeTrainer({ name: 'Master' });
  const bf = { ...createEmptyBattlefield(), envChallenge };
  return {
    data: {
      pokedex: [species],
      speciesMap: { pikachu: species },
      moves: [],
      movesMap: {},
      items: [],
      itemsMap: {},
      abilities: [],
      abilitiesMap: {},
      natures: [],
      typeChart: {},
    },
    trainer,
    normalizedTrainer: trainer,
    combatantsById: { 'pk-1': attacker },
    groupedRoomCombatants: [],
    groupedLocalCombatants: [
      { key: 'team', label: 'Squadra', items: [attacker] },
    ],
    addCaughtOrObtainedPokemon: vi.fn(),
    removeWildPokemon: vi.fn(),
    addRoomCaughtPokemon: vi.fn(),
    removeRoomWild: vi.fn(),
    isLive: false,
    activeDefenseMode: 'videogame',
    activeSceneClock: { day: 1, timeOfDay: 'day', environment: 'urban' },
    activeTurnTracker: {
      active: true,
      round: 1,
      paused: false,
      trickRoom: false,
      activeTurnRefId: 'pk-1',
      entries: [],
    },
    isTrackerAutoCounting: true,
    activeArena: {
      battleStatus: 'active',
      round: 1,
      attackerId: 'pk-1',
      defenderId: null,
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      attackerModifiers: {},
      defenderModifiers: {},
      combatLog: [],
      battlefield: bf,
    },
    masterBattleOptions: {
      allowFreeTransformations: false,
      hideEnemyDetails: false,
      hideMoveEffectiveness: false,
      autoTriggerHeldItems: true,
    },
    activeBattlefield: bf,
    attacker,
    defender: null,
    attackerRefId: 'pk-1',
    defenderRefId: null,
    attackerSpecies: species,
    defenderSpecies: undefined,
    setLastCapturedWildInfo: vi.fn(),
    effectiveAccuracyResult: null,
    effectiveReactionResult: null,
    effectiveBallId: 'poke-ball',
    effectiveThrowRollResult: null,
    effectiveCaptureResult: null,
    attackerIgnoredPain: 0,
    selectedMove: undefined,
    resolveHitBusy: false,
    recruitBusy: false,
    setRecruitBusy: vi.fn(),
    recruitInFlightRef: { current: false },
    attackerDerived: { maxHp: 6, pain: { penalty: 0 } },
    defenderDerived: null,
    mutateCombatantPokemon: vi.fn(),
    logCombatEvent: vi.fn(),
    patchLiveBattle: vi.fn(),
    handleCompleteBattleWithRewards: vi.fn(),
    handleReaction: vi.fn(),
    handleUseDefenderReactionMove: vi.fn(),
    incrementCombatantActions: vi.fn(),
    isNight: false,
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
    captureWildTargets: [],
    captureTargetRefId: null,
    captureTarget: null,
    captureTargetSpecies: undefined,
    setCaptureTargetRefId: vi.fn(),
    captureParams: null,
    escapeMasterOverride: false,
    setEscapeMasterOverride: vi.fn(),
    lastWildEscapeResult: null,
    handleRollTrainerThrow: vi.fn(),
    handleAttemptCapture: vi.fn(),
    handleAddCaughtToTeam: vi.fn(),
    handleAttemptWildEscape: vi.fn(),
    effectiveSceneIgnoredPain: {},
  } as unknown as MasterActionsTabCtx;
}

describe('Requirement 2: Contextual Healing Zone action in ActionsMenuPanel and MasterActionsTab', () => {
  beforeEach(() => {
    useGameStore.getState().resetToDefaults();
    useRoomStore.setState({ roomDoc: null });
  });

  it('renders Healing Zone controls in ActionsMenuPanel only when envChallenge === healing-zones', () => {
    const htmlNone = renderToStaticMarkup(
      <ActionsMenuPanel p={makePlayerProps('none')} ctx={makePlayerCtx(false)} />,
    );
    expect(htmlNone).not.toContain('Zone di Cura (1 Azione)');

    const htmlActive = renderToStaticMarkup(
      <ActionsMenuPanel
        p={makePlayerProps('healing-zones')}
        ctx={makePlayerCtx(false)}
      />,
    );
    expect(htmlActive).toContain('Zone di Cura (1 Azione)');
    expect(htmlActive).toContain('Zona di Cura (+PS)');
    expect(htmlActive).toContain('Cura Stato');
    expect(htmlActive).toContain('Override PS');

    const htmlLivePlayer = renderToStaticMarkup(
      <ActionsMenuPanel
        p={makePlayerProps('healing-zones')}
        ctx={makePlayerCtx(true)}
      />,
    );
    expect(htmlLivePlayer).toContain('Zona di Cura (+PS)');
    expect(htmlLivePlayer).not.toContain('Override PS');
  });

  it('renders Healing Zone controls with Master custom HP override in MasterActionsTab only when envChallenge === healing-zones', () => {
    const htmlNone = renderToStaticMarkup(
      <MasterActionsTab ctx={makeMasterCtx('none')} />,
    );
    expect(htmlNone).not.toContain('Usa Zona di Cura (+PS)');

    const htmlActive = renderToStaticMarkup(
      <MasterActionsTab ctx={makeMasterCtx('healing-zones')} />,
    );
    expect(htmlActive).toContain('Zone di Cura (su');
    expect(htmlActive).toContain('Override PS Master');
    expect(htmlActive).toContain('Usa Zona di Cura (+PS)');
    expect(htmlActive).toContain('Zona di Cura (Cura Stato)');
  });
});
