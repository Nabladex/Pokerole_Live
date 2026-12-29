import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createEmptyBattlefield,
  normalizeTrainer,
} from '../../engine';
import type {
  ArenaState,
  PokemonInstance,
  PokemonSpecies,
  StatModifiers,
  TurnTrackerState,
} from '../../types';

const hookState = vi.hoisted(() => {
  const states: unknown[] = [];
  const refs: Array<{ current: unknown }> = [];
  let stateCursor = 0;
  let refCursor = 0;

  return {
    reset() {
      states.length = 0;
      refs.length = 0;
      stateCursor = 0;
      refCursor = 0;
    },
    beginRender() {
      stateCursor = 0;
      refCursor = 0;
    },
    useState<T>(
      initial: T | (() => T),
    ): [T, (next: T | ((prev: T) => T)) => void] {
      const idx = stateCursor++;
      if (idx >= states.length) {
        states.push(
          typeof initial === 'function' ? (initial as () => T)() : initial,
        );
      }
      const setter = (next: T | ((prev: T) => T)) => {
        const prev = states[idx] as T;
        states[idx] =
          typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
      };
      return [states[idx] as T, setter];
    },
    useRef<T>(initial: T): { current: T } {
      const idx = refCursor++;
      if (idx >= refs.length) {
        refs.push({ current: initial });
      }
      return refs[idx] as { current: T };
    },
    useMemo<T>(factory: () => T): T {
      return factory();
    },
  };
});

vi.mock('react', () => ({
  useState: hookState.useState,
  useRef: hookState.useRef,
  useMemo: hookState.useMemo,
  useCallback: <T>(fn: T) => fn,
  useEffect: () => undefined,
  useSyncExternalStore: <T>(_subscribe: unknown, getSnapshot: () => T) =>
    getSnapshot(),
}));

import {
  executeLocalCaptureClaim,
  useArenaCaptureAndEscape,
  type UseArenaCaptureAndEscapeParams,
} from './useArenaCaptureAndEscape';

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

function makeArena(): ArenaState {
  return {
    attackerId: 'ally-1',
    defenderId: 'wild-1',
    battleStatus: 'active',
    round: 2,
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: makeModifiers(),
    defenderModifiers: makeModifiers(),
    combatLog: [],
    battlefield: createEmptyBattlefield(),
    turnTracker: {
      active: false,
      round: 2,
      entries: [],
      activeTurnRefId: null,
      freeplayPaused: false,
    },
  };
}

function buildParams(
  overrides: Partial<UseArenaCaptureAndEscapeParams> = {},
): UseArenaCaptureAndEscapeParams {
  const ally = makePokemon('ally-1', 'pikachu', 'Pikachu', { isWild: false });
  const wild1 = makePokemon('wild-1', 'zubat', 'Zubat', {
    isWild: true,
    currentHp: 5,
  });
  const wild2 = makePokemon('wild-2', 'oddish', 'Oddish', {
    isWild: true,
    currentHp: 2,
    statuses: [{ id: 'paralysis', roundsElapsed: 1, treatmentSuccesses: 0 }],
  });
  const wild3 = makePokemon('wild-3', 'spinarak', 'Spinarak', {
    isWild: true,
    currentHp: 4,
  });

  const speciesMap: Record<string, PokemonSpecies> = {
    pikachu: makeSpecies('pikachu', 'Pikachu', 4),
    zubat: makeSpecies('zubat', 'Zubat', 3),
    oddish: makeSpecies('oddish', 'Oddish', 4),
    spinarak: makeSpecies('spinarak', 'Spinarak', 3),
  };

  const trainer = normalizeTrainer({
    name: 'Red',
    inventory: {
      'poke-ball': 5,
      'great-ball': 3,
      'master-ball': 2,
    },
  });

  const arena = makeArena();
  const battlefield = {
    ...createEmptyBattlefield(),
    format: 'horde' as const,
    allySideIds: ['ally-1'],
    foeSideIds: ['wild:wild-1', 'wild:wild-2', 'wild:wild-3'],
  };

  return {
    isLive: false,
    uiRole: 'master',
    trainer,
    team: [ally],
    activeSceneClock: { day: 2, timeOfDay: 'night', environment: 'open', sceneCount: 1 },
    activeArena: arena,
    activeBattlefield: battlefield,
    activeDefenseMode: 'tabletop',
    activeTurnTracker: arena.turnTracker!,
    isTrackerAutoCounting: false,
    activeNpcTrainer: null,
    masterBattleOptions: {
      freePokeballs: false,
      allowFreeTransformations: false,
      dynamaxSpotActive: false,
      hideMoveEffectiveness: false,
    },
    attacker: ally,
    defender: wild1,
    attackerRefId: 'ally-1',
    defenderRefId: 'wild:wild-1',
    defenderSpecies: speciesMap.zubat,
    speciesMap,
    manualTargetIds: undefined,
    attackerOwnerTrainer: null,
    combatantsById: {
      'ally-1': ally,
      'wild:wild-1': wild1,
      'wild:wild-2': wild2,
      'wild:wild-3': wild3,
    },
    battleSides: {
      format: 'horde',
      allySideIds: ['ally-1'],
      foeSideIds: ['wild:wild-1', 'wild:wild-2', 'wild:wild-3'],
      allActiveIds: ['ally-1', 'wild:wild-1', 'wild:wild-2', 'wild:wild-3'],
    },
    effectiveBallId: 'great-ball',
    effectiveCaptureResult: null,
    setLastCapturedWildInfo: vi.fn(),
    updateTrainer: vi.fn(),
    incrementCombatantActions: vi.fn(),
    recordRoomBallFetch: vi.fn(),
    recordLocalBallFetch: vi.fn(),
    addRoomCaughtPokemon: vi.fn().mockResolvedValue({ ok: true }),
    attemptRoomWildCapture: vi.fn().mockResolvedValue({ ok: true }),
    claimRoomCapturedWild: vi.fn().mockResolvedValue({ ok: true }),
    removeRoomWild: vi.fn(),
    addCaughtOrObtainedPokemon: vi.fn().mockReturnValue({
      destination: 'added_to_team',
    }),
    removeWildPokemon: vi.fn(),
    updateRoomBattlefield: vi.fn(),
    updateArenaBattlefield: vi.fn(),
    syncTurnTrackerUpdate: vi.fn(),
    patchLiveBattle: vi.fn(),
    logCombatEvent: vi.fn(),
    enableMasterPreviews: true,
    ...overrides,
  };
}

const invokeCaptureAndEscape = useArenaCaptureAndEscape;

function renderHook(params: UseArenaCaptureAndEscapeParams) {
  hookState.beginRender();
  return invokeCaptureAndEscape(params);
}

describe('useArenaCaptureAndEscape — capture-scoped wild target selection', () => {
  beforeEach(() => {
    hookState.reset();
    vi.clearAllMocks();
  });

  it('initializes captureTargetRefId to the single wild foe in manualTargetIds without mutating defenderRefId', () => {
    const params = buildParams({
      defenderRefId: 'wild:wild-1',
      manualTargetIds: ['wild:wild-2'],
    });
    const res = renderHook(params);
    expect(res.captureWildTargets.map((t) => t.refId)).toEqual([
      'wild:wild-1',
      'wild:wild-2',
      'wild:wild-3',
    ]);
    expect(res.captureTargetRefId).toBe('wild:wild-2');
    expect(res.captureTarget?.nickname).toBe('Oddish');
    expect(params.defenderRefId).toBe('wild:wild-1');
  });

  it('falls back to wild defenderRefId when manualTargetIds has 0 or 2+ wild foes', () => {
    const zeroManual = renderHook(buildParams({ manualTargetIds: [] }));
    expect(zeroManual.captureTargetRefId).toBe('wild:wild-1');

    hookState.reset();
    const multiManual = renderHook(
      buildParams({ manualTargetIds: ['wild:wild-2', 'wild:wild-3'] }),
    );
    expect(multiManual.captureTargetRefId).toBe('wild:wild-1');
  });

  it('updates captureParams when switching capture target without changing defenderRefId', () => {
    const params = buildParams({
      enableMasterPreviews: true,
      effectiveBallId: 'poke-ball',
    });
    const first = renderHook(params);
    expect(first.captureTargetRefId).toBe('wild:wild-1');
    const zubatBonus = first.captureParams?.bonusSuccesses ?? 0;

    first.setCaptureTargetRefId('wild:wild-2');
    const second = renderHook(params);
    expect(second.captureTargetRefId).toBe('wild:wild-2');
    expect(second.captureTarget?.nickname).toBe('Oddish');
    // Oddish is weakened (2 HP) and paralyzed, so its weakening bonus is higher than healthy Zubat
    expect(second.captureParams?.bonusSuccesses).toBeGreaterThan(zubatBonus);
    expect(params.defenderRefId).toBe('wild:wild-1');
  });

  it('passes selected captureTargetRefId as defenderRefId to attemptRoomWildCapture in live non-master mode', async () => {
    const attemptRoomWildCapture = vi.fn().mockResolvedValue({ ok: true });
    const params = buildParams({
      isLive: true,
      uiRole: 'player',
      enableMasterPreviews: false,
      effectiveBallId: 'great-ball',
      attemptRoomWildCapture,
    });

    const first = renderHook(params);
    first.setCaptureTargetRefId('wild:wild-2');
    const second = renderHook(params);
    await second.handleAttemptCapture();

    expect(attemptRoomWildCapture).toHaveBeenCalledTimes(1);
    expect(attemptRoomWildCapture).toHaveBeenCalledWith({
      ballId: 'great-ball',
      defenderRefId: 'wild:wild-2',
      options: {
        inCave: false,
        isNight: true,
        inWater: false,
      },
    });
  });

  it('captures a non-primary wild foe in local mode and executeLocalCaptureClaim removes that specific foe from foeSideIds and turnTracker', async () => {
    const patchLiveBattle = vi.fn();
    const setLastCapturedWildInfo = vi.fn();
    const removeWildPokemon = vi.fn();
    const updateArenaBattlefield = vi.fn();
    const syncTurnTrackerUpdate = vi.fn();

    const params = buildParams({
      isLive: false,
      uiRole: 'master',
      effectiveBallId: 'master-ball',
      patchLiveBattle,
      setLastCapturedWildInfo,
      removeWildPokemon,
      updateArenaBattlefield,
      syncTurnTrackerUpdate,
    });

    const first = renderHook(params);
    first.setCaptureTargetRefId('wild:wild-2');
    const second = renderHook(params);
    await second.handleAttemptCapture();

    expect(patchLiveBattle).toHaveBeenCalledTimes(1);
    const captureResult = patchLiveBattle.mock.calls[0]?.[0]?.captureResult;
    expect(captureResult?.outcome).toBe('caught');
    expect(captureResult?.capturedWildInstanceId).toBe('wild-2');
    expect(captureResult?.capturedWildRefId).toBe('wild:wild-2');
    expect(setLastCapturedWildInfo).toHaveBeenCalledWith(
      expect.objectContaining({
        pokemonId: 'wild-2',
        name: 'Oddish',
      }),
    );

    const tracker: TurnTrackerState = {
      active: true,
      round: 2,
      activeTurnRefId: 'ally-1',
      freeplayPaused: false,
      entries: [
        {
          refId: 'ally-1',
          displayName: 'Pikachu',
          side: 'players',
          baseInitiative: 3,
          initiativeDie: 2,
          initiativeTotal: 5,
          actionsUsed: 0,
          turnCompleted: false,
        },
        {
          refId: 'wild:wild-1',
          displayName: 'Zubat',
          side: 'foes',
          baseInitiative: 2,
          initiativeDie: 2,
          initiativeTotal: 4,
          actionsUsed: 0,
          turnCompleted: false,
        },
        {
          refId: 'wild:wild-2',
          displayName: 'Oddish',
          side: 'foes',
          baseInitiative: 2,
          initiativeDie: 1,
          initiativeTotal: 3,
          actionsUsed: 0,
          turnCompleted: false,
        },
      ],
    };

    const claimRes = executeLocalCaptureClaim({
      captureResult,
      defender: params.defender,
      defenderRefId: params.defenderRefId,
      activeBattlefield: params.activeBattlefield,
      activeTurnTracker: tracker,
      addCaughtOrObtainedPokemon: params.addCaughtOrObtainedPokemon,
      removeWildPokemon,
      updateArenaBattlefield,
      syncTurnTrackerUpdate,
      patchLiveBattle,
    });

    expect(claimRes?.removedWildInstanceId).toBe('wild-2');
    expect(removeWildPokemon).toHaveBeenCalledWith('wild-2');
    expect(updateArenaBattlefield).toHaveBeenCalledWith({
      foeSideIds: ['wild:wild-1', 'wild:wild-3'],
    });
    expect(syncTurnTrackerUpdate).toHaveBeenCalledTimes(1);
    const updatedTracker = syncTurnTrackerUpdate.mock.calls[0]?.[0]?.tracker;
    expect(updatedTracker.entries.map((e: { refId: string }) => e.refId)).toEqual(
      ['ally-1', 'wild:wild-1'],
    );
  });

  it('automatically falls back to the next valid active wild foe when the selected target is defeated or captured, while allowing explicit KO selection', () => {
    const params = buildParams();
    const first = renderHook(params);
    first.setCaptureTargetRefId('wild:wild-2');
    const selectedAlive = renderHook(params);
    expect(selectedAlive.captureTargetRefId).toBe('wild:wild-2');

    // Oddish gets defeated (0 HP) while Zubat and Spinarak are still alive
    const koOddish = {
      ...params.combatantsById['wild:wild-2']!,
      currentHp: 0,
    };
    const afterDefeatParams = buildParams({
      combatantsById: {
        ...params.combatantsById,
        'wild:wild-2': koOddish,
      },
    });
    const afterDefeat = renderHook(afterDefeatParams);
    expect(afterDefeat.captureTargetRefId).toBe('wild:wild-1');

    // Master explicitly selects the KO Oddish -> stays selected and shows faintedPenalty
    afterDefeat.setCaptureTargetRefId('wild:wild-2');
    const masterKoSelected = renderHook(afterDefeatParams);
    expect(masterKoSelected.captureTargetRefId).toBe('wild:wild-2');
    expect(masterKoSelected.captureParams?.faintedPenalty).toBe(true);

    // Oddish is removed (captured) -> automatically falls back to next active wild foe
    const afterCaptureParams = buildParams({
      battleSides: {
        format: 'horde',
        allySideIds: ['ally-1'],
        foeSideIds: ['wild:wild-1', 'wild:wild-3'],
        allActiveIds: ['ally-1', 'wild:wild-1', 'wild:wild-3'],
      },
      combatantsById: {
        'ally-1': params.combatantsById['ally-1'],
        'wild:wild-1': params.combatantsById['wild:wild-1'],
        'wild:wild-3': params.combatantsById['wild:wild-3'],
      },
    });
    const afterCapture = renderHook(afterCaptureParams);
    expect(afterCapture.captureTargetRefId).toBe('wild:wild-1');
  });
});
