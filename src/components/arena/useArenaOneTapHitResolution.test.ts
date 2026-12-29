import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyBattlefield } from '../../engine';
import masterFightTabSource from './MasterFightTab.tsx?raw';
import playerArenaShellSource from './PlayerArenaShell.tsx?raw';
import arenaActionRulesSource from '../../engine/arenaActionRules.ts?raw';
import type {
  ArenaState,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
} from '../../types';
import { DEFAULT_ONE_TAP_HIT_CHECKLIST } from '../../types';
import type { ArenaDerivedState } from './useArenaDerivedState';

// Minimal stateful React hook harness so we can test useArenaOneTapHitResolution
// directly in Node Vitest without needing a DOM renderer.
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
    useState<T>(initial: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] {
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
  };
});

vi.mock('react', () => ({
  useState: hookState.useState,
  useRef: hookState.useRef,
}));

const mockRoomStoreState = vi.hoisted(() => ({
  errorMessage: null as string | null,
}));

vi.mock('../../store/useRoomStore', () => ({
  useRoomStore: {
    getState: () => mockRoomStoreState,
  },
}));

import { useArenaOneTapHitResolution } from './useArenaOneTapHitResolution';

function makePokemon(
  instanceId: string,
  nickname: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'pikachu',
    nickname,
    rank: 'starter',
    currentHp: 10,
    currentWill: 3,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    skills: {
      brawl: 1,
      channel: 2,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 0,
      stealth: 0,
      allure: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
      crafts: 0,
      lore: 0,
      medicine: 0,
      science: 0,
    },
    social: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    knownMoveIds: ['tackle'],
    statuses: [],
    heldItem: null,
    ability: 'Static',
    loyalty: 2,
    happiness: 2,
    battlesWon: 0,
    notes: '',
    ...overrides,
  } as unknown as PokemonInstance;
}

function makeSpecies(id = 'pikachu'): PokemonSpecies {
  return {
    id,
    dexNumber: 25,
    name: 'Pikachu',
    nameIt: 'Pikachu',
    types: ['Electric'],
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 4 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 4 },
      special: { min: 1, max: 4 },
      insight: { min: 1, max: 4 },
    },
    abilities: ['Static'],
    recommendedRank: 'starter',
    moves: [],
  } as unknown as PokemonSpecies;
}

function makeMove(overrides: Partial<MoveData> = {}): MoveData {
  return {
    id: 'thunderbolt',
    name: 'Thunderbolt',
    nameIt: 'Fulmine',
    type: 'Electric',
    category: 'Special',
    power: 3,
    accuracyAttribute: 'Dexterity',
    accuracySkill: 'Channel',
    damageAttribute: 'Special',
    target: 'Foe',
    effect: '',
    effectIt: '',
    description: '',
    descriptionIt: '',
    costsWillPoint: false,
    ...overrides,
  } as unknown as MoveData;
}

function buildDerivedMock(overrides: Partial<ArenaDerivedState> = {}) {
  const attacker = makePokemon('atk-1', 'Pikachu', { currentWill: 3 });
  const defender = makePokemon('def-1', 'Charmander', { currentHp: 8 });
  const defender2 = makePokemon('def-2', 'Squirtle', { currentHp: 8 });
  const species = makeSpecies('pikachu');

  const spies = {
    setWeather: vi.fn(),
    commitMultiTargetCombatHit: vi.fn(),
    commitRoomMultiTargetCombatHit: vi.fn(),
    setRoomWeather: vi.fn(),
    setPostMoveAppliedForRoll: vi.fn(),
    setHitResolved: vi.fn(),
    setWillSpentForRoll: vi.fn(),
    setPendingPivotSwitch: vi.fn(),
    setPendingEmergencyPivot: vi.fn(),
    setUseZMoveNext: vi.fn(),
    setActionIncrementedForRoll: vi.fn(),
    setLastMultiHitSummary: vi.fn(),
    commitHitResolutionUnified: vi.fn(),
    patchLiveBattle: vi.fn(async () => {}),
    applyHeldBerryCheck: vi.fn((pk: PokemonInstance) => ({
      pokemon: pk,
      logText: null,
    })),
  };

  const activeArena: ArenaState = {
    attackerId: 'atk-1',
    defenderId: 'def-1',
    round: 1,
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: {},
    defenderModifiers: {},
    battlefield: createEmptyBattlefield(),
    turnTracker: { active: false, round: 1, currentIndex: 0, entries: [] },
    combatLog: [],
    battleStatus: 'active',
  } as unknown as ArenaState;

  const derived = {
    data: {
      speciesMap: { pikachu: species },
      movesMap: {},
      itemsMap: {},
      typeChart: {},
    },
    ...spies,
    isLive: true,
    activeDefenseMode: 'standard',
    activeWeather: 'none',
    activeArena,
    masterBattleOptions: {},
    activeBattlefield: createEmptyBattlefield(),
    attacker,
    defender,
    attackerRefId: 'atk-1',
    defenderRefId: 'def-1',
    attackerSpecies: species,
    defenderSpecies: species,
    activeTurnTracker: activeArena.turnTracker,
    hitChecklist: { ...DEFAULT_ONE_TAP_HIT_CHECKLIST },
    willSpentForRoll: false,
    useZMoveNext: false,
    effectiveHoldBackHalf: false,
    effectiveShieldActive: false,
    effectiveAttackerInit: 5,
    effectiveDefenderInit: 4,
    effectiveAccuracyResult: {
      hit: true,
      netSuccesses: 2,
      isCriticalHit: false,
      summaryText: '2 successi',
    },
    effectiveReactionResult: null,
    effectiveDamageResult: {
      finalDamage: 3,
      formulaSummaryText: '3 danni',
      chanceResults: [],
    },
    attackerIgnoredPain: 0,
    selectedMove: makeMove(),
    actionIncrementedForRoll: false,
    combatantsById: {
      'atk-1': attacker,
      'def-1': defender,
      'def-2': defender2,
    },
    combatantOwnerById: {
      'atk-1': 'player-1',
      'def-1': 'wild',
      'def-2': 'wild',
    },
    battleSides: {
      format: '1v1',
      allySideIds: ['atk-1'],
      foeSideIds: ['def-1'],
      allActiveIds: ['atk-1', 'def-1'],
    },
    activeRedirections: [],
    resolvedMoveTargets: {
      targetRefIds: ['def-1'],
      redirection: null,
    },
    activePendingReactions: [],
    attackerDerived: { maxHp: 10 },
    defenderDerived: { maxHp: 10 },
    buildCombatLogEntry: vi.fn((kind, text, suffix = '') => ({
      id: `log${suffix}`,
      round: 1,
      kind,
      text,
      timestamp: 1,
    })),
    ...overrides,
  } as unknown as ArenaDerivedState;

  return { derived, spies };
}

const invokeOneTapHitResolution = useArenaOneTapHitResolution;

function renderHook(derived: ArenaDerivedState) {
  hookState.beginRender();
  return invokeOneTapHitResolution({ derived });
}

describe('useArenaOneTapHitResolution — transaction failure gating', () => {
  beforeEach(() => {
    hookState.reset();
    mockRoomStoreState.errorMessage = null;
  });

  it('single-target: does not lock hitResolved or mutate deferred UI state on failed commit, surfaces store error, and succeeds on retry', async () => {
    mockRoomStoreState.errorMessage = 'Conflitto transazione Firestore: riprova.';
    const { derived, spies } = buildDerivedMock({
      selectedMove: makeMove({
        id: 'u-turn',
        name: 'U-Turn',
        nameIt: 'Retromarcia',
        costsWillPoint: true,
        effectIt: 'User switches out after dealing damage.',
      }),
      useZMoveNext: true,
      effectiveDamageResult: null,
    });

    spies.commitHitResolutionUnified.mockResolvedValueOnce({ ok: false });

    let hook = renderHook(derived);
    await hook.handleResolveHitOneTap();
    hook = renderHook(derived);

    expect(spies.commitHitResolutionUnified).toHaveBeenCalledTimes(1);
    expect(spies.setHitResolved).not.toHaveBeenCalled();
    expect(spies.setPostMoveAppliedForRoll).not.toHaveBeenCalled();
    expect(spies.patchLiveBattle).not.toHaveBeenCalled();
    expect(spies.setWillSpentForRoll).not.toHaveBeenCalled();
    expect(spies.setUseZMoveNext).not.toHaveBeenCalled();
    expect(spies.setPendingPivotSwitch).not.toHaveBeenCalled();
    expect(spies.setPendingEmergencyPivot).not.toHaveBeenCalled();
    expect(hook.resolveHitBusy).toBe(false);
    expect(hook.resolveHitError).toBe('Conflitto transazione Firestore: riprova.');

    // Retry immediately: commit succeeds
    spies.commitHitResolutionUnified.mockResolvedValueOnce({
      ok: true,
      defenderEmergencyPivotPokemonId: 'def-1',
    });
    await hook.handleResolveHitOneTap();
    hook = renderHook(derived);

    expect(spies.commitHitResolutionUnified).toHaveBeenCalledTimes(2);
    expect(spies.commitHitResolutionUnified).toHaveBeenLastCalledWith(
      expect.objectContaining({
        liveBattlePatch: expect.objectContaining({
          damageApplied: true,
          effectsApplied: true,
          hitResolved: true,
          damageResult: expect.any(Object),
        }),
      }),
    );
    expect(hook.resolveHitError).toBeNull();
    expect(spies.setWillSpentForRoll).toHaveBeenCalledWith(true);
    expect(spies.setUseZMoveNext).toHaveBeenCalledWith(false);
    expect(spies.setPendingPivotSwitch).toHaveBeenCalledTimes(1);
    expect(spies.setPendingEmergencyPivot).toHaveBeenCalledTimes(1);
    expect(spies.setPostMoveAppliedForRoll).toHaveBeenCalledWith(true);
    expect(spies.setHitResolved).toHaveBeenCalledWith(true);
    expect(spies.patchLiveBattle).not.toHaveBeenCalled();
    expect(hook.resolveHitBusy).toBe(false);
  });

  it('single-target: uses Italian fallback message when store errorMessage is empty and allows dismissing alert', async () => {
    mockRoomStoreState.errorMessage = '   ';
    const { derived, spies } = buildDerivedMock();
    spies.commitHitResolutionUnified.mockResolvedValueOnce({ ok: false });

    let hook = renderHook(derived);
    await hook.handleResolveHitOneTap();
    hook = renderHook(derived);

    expect(hook.resolveHitError).toMatch(/Impossibile applicare il colpo/i);
    expect(hook.resolveHitError).toMatch(/Riprova/i);

    hook.clearResolveHitError();
    hook = renderHook(derived);
    expect(hook.resolveHitError).toBeNull();
  });

  it('multi-target batch: aborts before setRoomWeather, deferred UI state, and hitResolved when commitRoomMultiTargetCombatHit returns null', async () => {
    mockRoomStoreState.errorMessage = 'Errore rete durante sincronizzazione multi-bersaglio.';
    const { derived, spies } = buildDerivedMock({
      selectedMove: makeMove({
        id: 'rain-dance',
        name: 'Rain Dance',
        nameIt: 'Pioggiadanza',
        type: 'Water',
        category: 'Special',
        target: 'allFoes',
        costsWillPoint: true,
        effectIt: 'Starts Rain weather for 4 rounds.',
      }),
      useZMoveNext: true,
      battleSides: {
        format: '2v2',
        allySideIds: ['atk-1'],
        foeSideIds: ['def-1', 'def-2'],
        allActiveIds: ['atk-1', 'def-1', 'def-2'],
      } as ArenaDerivedState['battleSides'],
      resolvedMoveTargets: {
        targetRefIds: ['def-1', 'def-2'],
        redirection: null,
      } as unknown as ArenaDerivedState['resolvedMoveTargets'],
    });

    spies.commitRoomMultiTargetCombatHit.mockResolvedValueOnce(null);

    let hook = renderHook(derived);
    await hook.handleResolveHitOneTap();
    hook = renderHook(derived);

    expect(spies.commitRoomMultiTargetCombatHit).toHaveBeenCalledTimes(1);
    expect(spies.setRoomWeather).not.toHaveBeenCalled();
    expect(spies.setWillSpentForRoll).not.toHaveBeenCalled();
    expect(spies.setUseZMoveNext).not.toHaveBeenCalled();
    expect(spies.setLastMultiHitSummary).not.toHaveBeenCalled();
    expect(spies.setPostMoveAppliedForRoll).not.toHaveBeenCalled();
    expect(spies.setHitResolved).not.toHaveBeenCalled();
    expect(spies.patchLiveBattle).not.toHaveBeenCalled();
    expect(hook.resolveHitBusy).toBe(false);
    expect(hook.resolveHitError).toBe(
      'Errore rete durante sincronizzazione multi-bersaglio.',
    );

    // Retry succeeds
    spies.commitRoomMultiTargetCombatHit.mockResolvedValueOnce({
      nextArena: derived.activeArena,
      updatedTargets: [],
    });
    await hook.handleResolveHitOneTap();
    hook = renderHook(derived);

    expect(spies.commitRoomMultiTargetCombatHit).toHaveBeenCalledTimes(2);
    expect(spies.commitRoomMultiTargetCombatHit).toHaveBeenLastCalledWith(
      expect.objectContaining({
        weather: 'rain',
        battlefieldPatch: expect.objectContaining({
          weatherRoundsLeft: 4,
        }),
        liveBattlePatch: {
          damageApplied: true,
          effectsApplied: true,
          hitResolved: true,
        },
      }),
    );
    expect(hook.resolveHitError).toBeNull();
    expect(spies.setRoomWeather).not.toHaveBeenCalled();
    expect(spies.setWillSpentForRoll).toHaveBeenCalledWith(true);
    expect(spies.setUseZMoveNext).toHaveBeenCalledWith(false);
    expect(spies.setLastMultiHitSummary).toHaveBeenCalledTimes(1);
    expect(spies.setPostMoveAppliedForRoll).toHaveBeenCalledWith(true);
    expect(spies.setHitResolved).toHaveBeenCalledWith(true);
    expect(spies.patchLiveBattle).not.toHaveBeenCalled();
  });

  it('redirection branch: aborts before setWillSpentForRoll and hitResolved when commitRoomMultiTargetCombatHit returns null', async () => {
    mockRoomStoreState.errorMessage = 'Permesso negato sulla stanza live.';
    const { derived, spies } = buildDerivedMock({
      selectedMove: makeMove({
        id: 'follow-me',
        name: 'Follow Me',
        nameIt: 'Sonoqui',
        category: 'Support',
        power: 0,
        target: 'self',
        costsWillPoint: true,
        effectIt: 'Draws all enemy attacks to the user for this round.',
      }),
    });

    spies.commitRoomMultiTargetCombatHit.mockResolvedValueOnce(null);

    let hook = renderHook(derived);
    await hook.handleResolveHitOneTap();
    hook = renderHook(derived);

    expect(spies.commitRoomMultiTargetCombatHit).toHaveBeenCalledTimes(1);
    expect(spies.setWillSpentForRoll).not.toHaveBeenCalled();
    expect(spies.setLastMultiHitSummary).not.toHaveBeenCalled();
    expect(spies.setPostMoveAppliedForRoll).not.toHaveBeenCalled();
    expect(spies.setHitResolved).not.toHaveBeenCalled();
    expect(spies.patchLiveBattle).not.toHaveBeenCalled();
    expect(hook.resolveHitBusy).toBe(false);
    expect(hook.resolveHitError).toBe('Permesso negato sulla stanza live.');

    // Retry succeeds
    spies.commitRoomMultiTargetCombatHit.mockResolvedValueOnce({
      nextArena: derived.activeArena,
      updatedTargets: [],
    });
    await hook.handleResolveHitOneTap();
    hook = renderHook(derived);

    expect(spies.commitRoomMultiTargetCombatHit).toHaveBeenCalledTimes(2);
    expect(spies.commitRoomMultiTargetCombatHit).toHaveBeenLastCalledWith(
      expect.objectContaining({
        liveBattlePatch: {
          damageApplied: true,
          effectsApplied: true,
          hitResolved: true,
        },
      }),
    );
    expect(hook.resolveHitError).toBeNull();
    expect(spies.setWillSpentForRoll).toHaveBeenCalledWith(true);
    expect(spies.setLastMultiHitSummary).toHaveBeenCalledTimes(1);
    expect(spies.setPostMoveAppliedForRoll).toHaveBeenCalledWith(true);
    expect(spies.setHitResolved).toHaveBeenCalledWith(true);
    expect(spies.patchLiveBattle).not.toHaveBeenCalled();
  });
});

describe('useArenaOneTapHitResolution — offline mode fallback', () => {
  beforeEach(() => {
    hookState.reset();
    mockRoomStoreState.errorMessage = null;
  });

  it('single-target offline: omits liveBattlePatch from commit payload and still invokes patchLiveBattle', async () => {
    const { derived, spies } = buildDerivedMock({
      isLive: false,
      effectiveDamageResult: null,
    });
    spies.commitHitResolutionUnified.mockResolvedValueOnce({ ok: true });

    const hook = renderHook(derived);
    await hook.handleResolveHitOneTap();

    expect(spies.commitHitResolutionUnified).toHaveBeenCalledTimes(1);
    const sentPayload = spies.commitHitResolutionUnified.mock.calls[0][0];
    expect(sentPayload.liveBattlePatch).toBeUndefined();
    expect(spies.patchLiveBattle).toHaveBeenCalledTimes(1);
    expect(spies.patchLiveBattle).toHaveBeenCalledWith(
      expect.objectContaining({
        damageApplied: true,
        effectsApplied: true,
        hitResolved: true,
        damageResult: expect.any(Object),
      }),
    );
  });

  it('multi-target offline: calls commitMultiTargetCombatHit, setWeather, and patchLiveBattle without liveBattlePatch', async () => {
    const { derived, spies } = buildDerivedMock({
      isLive: false,
      selectedMove: makeMove({
        id: 'rain-dance',
        name: 'Rain Dance',
        nameIt: 'Pioggiadanza',
        type: 'Water',
        category: 'Special',
        target: 'allFoes',
        effectIt: 'Starts Rain weather for 4 rounds.',
      }),
      battleSides: {
        format: '2v2',
        allySideIds: ['atk-1'],
        foeSideIds: ['def-1', 'def-2'],
        allActiveIds: ['atk-1', 'def-1', 'def-2'],
      } as ArenaDerivedState['battleSides'],
      resolvedMoveTargets: {
        targetRefIds: ['def-1', 'def-2'],
        redirection: null,
      } as unknown as ArenaDerivedState['resolvedMoveTargets'],
    });

    const hook = renderHook(derived);
    await hook.handleResolveHitOneTap();

    expect(spies.commitMultiTargetCombatHit).toHaveBeenCalledTimes(1);
    const sentPayload = spies.commitMultiTargetCombatHit.mock.calls[0][0];
    expect(sentPayload.liveBattlePatch).toBeUndefined();
    expect(sentPayload.weather).toBeUndefined();
    expect(spies.commitRoomMultiTargetCombatHit).not.toHaveBeenCalled();
    expect(spies.setWeather).toHaveBeenCalledWith('rain');
    expect(spies.setRoomWeather).not.toHaveBeenCalled();
    expect(spies.patchLiveBattle).toHaveBeenCalledWith({
      damageApplied: true,
      effectsApplied: true,
      hitResolved: true,
    });
  });

  it('redirection offline: calls commitMultiTargetCombatHit without liveBattlePatch and invokes patchLiveBattle', async () => {
    const { derived, spies } = buildDerivedMock({
      isLive: false,
      selectedMove: makeMove({
        id: 'follow-me',
        name: 'Follow Me',
        nameIt: 'Sonoqui',
        category: 'Support',
        power: 0,
        target: 'self',
        effectIt: 'Draws all enemy attacks to the user for this round.',
      }),
    });

    const hook = renderHook(derived);
    await hook.handleResolveHitOneTap();

    expect(spies.commitMultiTargetCombatHit).toHaveBeenCalledTimes(1);
    const sentPayload = spies.commitMultiTargetCombatHit.mock.calls[0][0];
    expect(sentPayload.liveBattlePatch).toBeUndefined();
    expect(spies.commitRoomMultiTargetCombatHit).not.toHaveBeenCalled();
    expect(spies.patchLiveBattle).toHaveBeenCalledWith({
      damageApplied: true,
      effectsApplied: true,
      hitResolved: true,
    });
  });

  it('single-target hit resolution persists terrainRoundsLeft and screenRoundsLeft in arenaPatch.battlefield', async () => {
    const { derived: terrainDerived, spies: terrainSpies } = buildDerivedMock({
      isLive: false,
      selectedMove: makeMove({
        id: 'grassy-terrain',
        name: 'Grassy Terrain',
        nameIt: 'Campo Erboso',
        type: 'Grass',
        category: 'Support',
        power: 0,
        target: 'battlefield',
        effectIt: 'Sets Grassy Terrain for 5 rounds.',
      }),
    });
    terrainSpies.commitHitResolutionUnified.mockResolvedValueOnce({ ok: true });

    const terrainHook = renderHook(terrainDerived);
    await terrainHook.handleResolveHitOneTap();

    expect(terrainSpies.commitHitResolutionUnified).toHaveBeenCalledTimes(1);
    expect(terrainSpies.commitHitResolutionUnified).toHaveBeenCalledWith(
      expect.objectContaining({
        arenaPatch: expect.objectContaining({
          battlefield: expect.objectContaining({
            terrain: 'grassy',
            terrainRoundsLeft: 4,
          }),
        }),
      }),
    );

    const { derived: screenDerived, spies: screenSpies } = buildDerivedMock({
      isLive: false,
      selectedMove: makeMove({
        id: 'reflect',
        name: 'Reflect',
        nameIt: 'Riflesso',
        type: 'Psychic',
        category: 'Support',
        power: 0,
        target: 'self',
        effectIt: 'Raises physical Defense for 4 rounds.',
      }),
    });
    screenSpies.commitHitResolutionUnified.mockResolvedValueOnce({ ok: true });

    const screenHook = renderHook(screenDerived);
    await screenHook.handleResolveHitOneTap();

    expect(screenSpies.commitHitResolutionUnified).toHaveBeenCalledTimes(1);
    expect(screenSpies.commitHitResolutionUnified).toHaveBeenCalledWith(
      expect.objectContaining({
        arenaPatch: expect.objectContaining({
          battlefield: expect.objectContaining({
            attackerScreens: ['reflect'],
            screenRoundsLeft: {
              attacker: { reflect: 4 },
              defender: {},
            },
          }),
        }),
      }),
    );
  });

  it('multi-target Z-Move consumption syncs both attackerTransform.zMoveUsed and transformsByRefId[attackerRefId].zMoveUsed', async () => {
    const { derived, spies } = buildDerivedMock({
      isLive: true,
      selectedMove: makeMove({
        id: 'discharge',
        name: 'Discharge',
        nameIt: 'Scarica',
        type: 'Electric',
        category: 'Special',
        power: 3,
        target: 'allFoes',
      }),
      useZMoveNext: true,
      battleSides: {
        format: '2v2',
        allySideIds: ['atk-1'],
        foeSideIds: ['def-1', 'def-2'],
        allActiveIds: ['atk-1', 'def-1', 'def-2'],
      } as ArenaDerivedState['battleSides'],
      resolvedMoveTargets: {
        targetRefIds: ['def-1', 'def-2'],
        redirection: null,
      } as unknown as ArenaDerivedState['resolvedMoveTargets'],
    });
    spies.commitRoomMultiTargetCombatHit.mockResolvedValueOnce({
      nextArena: derived.activeArena,
      updatedTargets: [],
    });

    const hook = renderHook(derived);
    await hook.handleResolveHitOneTap();

    expect(spies.commitRoomMultiTargetCombatHit).toHaveBeenCalledTimes(1);
    const payload = spies.commitRoomMultiTargetCombatHit.mock.calls[0][0];
    expect(payload.battlefieldPatch?.attackerTransform?.zMoveUsed).toBe(true);
    expect(
      payload.battlefieldPatch?.transformsByRefId?.['atk-1']?.zMoveUsed,
    ).toBe(true);
  });

  it('queueStatChange keeps non-stacking highest positive/negative delta instead of summing duplicate same-stat buffs', async () => {
    const throatSprayMove = makeMove({
      id: 'torch-song-test',
      name: 'Torch Song',
      nameIt: 'Cantoardente',
      type: 'Fire',
      category: 'Special',
      power: 3,
      target: 'single',
      isSound: true,
      statChanges: [{ target: 'self', stat: 'special', delta: 1 }],
    });
    const { derived, spies } = buildDerivedMock({
      isLive: false,
      attacker: makePokemon('atk-1', 'Skeledirge', {
        heldItem: 'spray-gola',
      }),
      selectedMove: throatSprayMove,
      data: {
        speciesMap: { pikachu: makeSpecies('pikachu') },
        movesMap: {},
        itemsMap: {
          'spray-gola': {
            id: 'spray-gola',
            name: 'Throat Spray',
            nameIt: 'Spray Gola',
            category: 'held',
            descriptionIt: '+1 Speciale dopo mossa sonora.',
          } as never,
        },
        typeChart: {} as never,
      } as unknown as ArenaDerivedState['data'],
    });
    spies.commitHitResolutionUnified.mockResolvedValueOnce({ ok: true });

    const hook = renderHook(derived);
    await hook.handleResolveHitOneTap();

    expect(spies.commitHitResolutionUnified).toHaveBeenCalledTimes(1);
    const commitPayload = spies.commitHitResolutionUnified.mock.calls[0][0];
    // Throat Spray (+1 Special) + Move self-boost (+1 Special) must NOT sum to +2
    expect(commitPayload.attackerStatChanges?.special).toBe(1);
  });

  it('Baton Pass exports fresh nextAttackerChannels including same-resolution stat updates', async () => {
    const batonPassMove = makeMove({
      id: 'staffetta',
      name: 'Baton Pass',
      nameIt: 'Staffetta',
      type: 'Normal',
      category: 'Support',
      power: 0,
      target: 'self',
      isSound: true,
      effectIt:
        "Ogni incremento degli Attributi dell'Utilizzatore passa al Pokémon successivo.",
      statChanges: [{ target: 'self', stat: 'strength', delta: 2 }],
    });
    const { derived, spies } = buildDerivedMock({
      isLive: false,
      attacker: makePokemon('atk-1', 'Eevee', {
        heldItem: 'spray-gola',
      }),
      selectedMove: batonPassMove,
      effectiveDamageResult: null,
      data: {
        speciesMap: { pikachu: makeSpecies('pikachu') },
        movesMap: {},
        itemsMap: {
          'spray-gola': {
            id: 'spray-gola',
            name: 'Throat Spray',
            nameIt: 'Spray Gola',
            category: 'held',
            descriptionIt: '+1 Speciale dopo mossa sonora.',
          } as never,
        },
        typeChart: {} as never,
      } as unknown as ArenaDerivedState['data'],
    });
    spies.commitHitResolutionUnified.mockResolvedValueOnce({ ok: true });

    const hook = renderHook(derived);
    await hook.handleResolveHitOneTap();

    expect(spies.setPendingPivotSwitch).toHaveBeenCalledTimes(1);
    const pivotPayload = spies.setPendingPivotSwitch.mock.calls[0][0];
    expect(pivotPayload?.isBatonPass).toBe(true);
    expect(pivotPayload?.batonPassPayload?.modifierChannels?.strength?.buff).toBe(2);
    expect(pivotPayload?.batonPassPayload?.modifierChannels?.special?.buff).toBe(1);
    expect(pivotPayload?.batonPassPayload?.statModifiers?.strength).toBe(2);
    expect(pivotPayload?.batonPassPayload?.statModifiers?.special).toBe(1);
  });

  it('MasterFightTab and PlayerArenaShell multi-hit handlers persist attacker updates, berries outside fallback, Will deduction, Choice lock, and post-move effects', () => {
    for (const src of [masterFightTabSource, playerArenaShellSource]) {
      expect(src).toContain('res.updatedAttacker');
      expect(src).toContain('selectedMove.costsWillPoint');
      expect(src).toContain('choiceLockedMoveId: selectedMove.id');
      expect(src).toContain('resolvePostMoveEffects({');
      expect(src).toContain('resolveTargetSecondaryEffects({');
      expect(src).toContain('chanceResults: res.chanceResults');
      expect(src).toContain('applyHeldBerryCheck(');
    }
    expect(masterFightTabSource).toContain(
      'replaceCombatantPokemonByMode(\n                      isLive,\n                      attackerRefId,\n                      nextAttacker,',
    );
    expect(playerArenaShellSource).toContain(
      'replaceCombatantPokemon(attackerRefId, nextAttacker);',
    );
  });

  it('routes single-target Z-Move through activateZMove, persists battle-wide flags and zMoveUsedToday, and deducts 3 Will Points on daily repeats unless allowFree is true', async () => {
    const updateTrainer = vi.fn();
    const { derived, spies } = buildDerivedMock({
      isLive: false,
      useZMoveNext: true,
      effectiveDamageResult: null,
      attacker: makePokemon('atk-1', 'Pikachu', { currentWill: 5 }),
      trainer: {
        name: 'Ash',
        ageGroup: 'teen',
        rank: 'starter',
        nature: 'brave',
        concept: 'Allenatore',
        dexterity: 2,
        strength: 2,
        vitality: 2,
        insight: 2,
        throwSkill: 2,
        money: 0,
        badges: 0,
        currentWill: 5,
        zMoveUsedToday: true,
      },
      updateTrainer,
      combatantOwnerById: { 'atk-1': 'local-player' },
      data: {
        speciesMap: {
          pikachu: makeSpecies('pikachu'),
          charmander: makeSpecies('charmander'),
        },
        movesMap: {},
        itemsMap: {},
        typeChart: {
          Electric: {
            weaknesses: [],
            resistances: [],
            immunities: [],
          },
          Normal: {
            weaknesses: [],
            resistances: [],
            immunities: [],
          },
          Fire: {
            weaknesses: [],
            resistances: [],
            immunities: [],
          },
        } as never,
      } as unknown as ArenaDerivedState['data'],
    });
    spies.commitHitResolutionUnified.mockResolvedValueOnce({ ok: true });

    const hook = renderHook(derived);
    await hook.handleResolveHitOneTap();

    expect(spies.commitHitResolutionUnified).toHaveBeenCalledTimes(1);
    const payload = spies.commitHitResolutionUnified.mock.calls[0][0];
    expect(payload.attackerPokemon?.currentWill).toBe(2);
    expect(payload.arenaPatch?.battlefield?.zMoveUsedInBattle).toBe(true);
    expect(payload.arenaPatch?.battlefield?.zMoveUsedByTrainerId).toEqual({
      'local-player': true,
    });
    expect(updateTrainer).toHaveBeenCalledWith({
      zMoveUsedToday: true,
      currentWill: 2,
    });
    expect(spies.setUseZMoveNext).toHaveBeenCalledWith(false);

    // Master override bypasses 3 Will repeat cost and battle-wide cap
    const overrideUpdateTrainer = vi.fn();
    const overrideMock = buildDerivedMock({
      isLive: false,
      useZMoveNext: true,
      effectiveDamageResult: null,
      attacker: makePokemon('atk-1', 'Pikachu', { currentWill: 1 }),
      masterBattleOptions: {
        allowFreeTransformations: true,
        dynamaxSpotActive: false,
        hideMoveEffectiveness: false,
        freePokeballs: false,
        lockManualPokedexAdd: false,
      },
      activeBattlefield: {
        terrain: 'none',
        attackerHazards: [],
        defenderHazards: [],
        attackerScreens: [],
        defenderScreens: [],
        zMoveUsedInBattle: true,
        zMoveUsedByTrainerId: { 'local-player': true },
      },
      trainer: {
        name: 'Ash',
        ageGroup: 'teen',
        rank: 'starter',
        nature: 'brave',
        concept: 'Allenatore',
        dexterity: 2,
        strength: 2,
        vitality: 2,
        insight: 2,
        throwSkill: 2,
        money: 0,
        badges: 0,
        currentWill: 1,
        zMoveUsedToday: true,
      },
      updateTrainer: overrideUpdateTrainer,
      combatantOwnerById: { 'atk-1': 'local-player' },
      data: derived.data,
    });
    overrideMock.spies.commitHitResolutionUnified.mockResolvedValueOnce({
      ok: true,
    });

    const overrideHook = renderHook(overrideMock.derived);
    await overrideHook.handleResolveHitOneTap();

    const overridePayload =
      overrideMock.spies.commitHitResolutionUnified.mock.calls[0][0];
    expect(overridePayload.attackerPokemon?.currentWill).toBe(1);
    expect(overrideUpdateTrainer).toHaveBeenCalledWith({
      zMoveUsedToday: true,
    });
  });

  it('accepts explicit authorizedDisabledMoveOverrideRef for matching attacker/move/round, clears it after completion, and rejects mismatched or missing overrides', async () => {
    const disabledAttacker = makePokemon('atk-1', 'Pikachu', {
      statuses: [
        {
          id: 'disabled',
          disabledMoveId: 'thunderbolt',
          roundsElapsed: 0,
          treatmentSuccesses: 0,
        },
      ],
    });

    // 1. Matching explicit authorization allows hit resolution once and clears the ref
    const authRef = {
      current: { pokemonId: 'atk-1', moveId: 'thunderbolt', round: 1 } as {
        pokemonId: string;
        moveId: string;
        round: number;
      } | null,
    };
    const logCombatEvent = vi.fn();
    const { derived, spies } = buildDerivedMock({
      isLive: false,
      attacker: disabledAttacker,
      logCombatEvent,
    });
    spies.commitHitResolutionUnified.mockResolvedValue({ ok: true });

    hookState.reset();
    hookState.beginRender();
    const hook = invokeOneTapHitResolution({
      derived,
      authorizedDisabledMoveOverrideRef: authRef,
    });
    await hook.handleResolveHitOneTap();
    expect(spies.commitHitResolutionUnified).toHaveBeenCalledTimes(1);
    expect(authRef.current).toBeNull();

    // 2. Second call without re-authorizing is blocked
    await hook.handleResolveHitOneTap();
    expect(spies.commitHitResolutionUnified).toHaveBeenCalledTimes(1);
    expect(logCombatEvent).toHaveBeenCalledWith(
      'status',
      expect.stringContaining('Inibizione'),
    );

    // 3. Mismatched round/move authorization is rejected and cleared
    const staleRef = {
      current: { pokemonId: 'atk-1', moveId: 'thunderbolt', round: 2 } as {
        pokemonId: string;
        moveId: string;
        round: number;
      } | null,
    };
    const staleLogCombatEvent = vi.fn();
    const staleMock = buildDerivedMock({
      isLive: false,
      attacker: disabledAttacker,
      logCombatEvent: staleLogCombatEvent,
    });
    hookState.reset();
    hookState.beginRender();
    const staleHook = invokeOneTapHitResolution({
      derived: staleMock.derived,
      authorizedDisabledMoveOverrideRef: staleRef,
    });
    await staleHook.handleResolveHitOneTap();
    expect(staleMock.spies.commitHitResolutionUnified).not.toHaveBeenCalled();
    expect(staleRef.current).toBeNull();

    // 4. Contract guard: no module-global Disabled override Set remains and MasterFightTab passes overrideDisabledMove explicitly
    expect(arenaActionRulesSource).not.toContain('authorizedDisabledMoveOverrides');
    expect(arenaActionRulesSource).not.toContain('authorizeDisabledMoveOverrideOnce');
    expect(arenaActionRulesSource).not.toContain('consumeDisabledMoveOverride');
    expect(masterFightTabSource).not.toContain('authorizeDisabledMoveOverrideOnce');
    expect(masterFightTabSource).toContain('handleRollAccuracy(true, { overrideDisabledMove })');
    expect(masterFightTabSource).toContain('handleRollAccuracy(false, { overrideDisabledMove })');
  });

  it('randomizes move target across active non-KO combatants under shattered-world in one-tap hit resolution and honors Master Override', async () => {
    const attacker = makePokemon('atk-1', 'Pikachu', { currentHp: 10 });
    const defender = makePokemon('def-1', 'Rattata', { currentHp: 10 });
    const ally = makePokemon('ally-1', 'Eevee', { currentHp: 10 });
    const koFoe = makePokemon('ko-1', 'Zubat', { currentHp: 0 });

    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.8);
    try {
      const { derived, spies } = buildDerivedMock({
        isLive: false,
        attacker,
        defender,
      });
      derived.activeBattlefield = {
        ...createEmptyBattlefield(),
        envChallenge: 'shattered-world',
      };
      derived.battleSides = {
        format: '2v2',
        allySideIds: ['atk-1', 'ally-1'],
        foeSideIds: ['def-1', 'ko-1'],
        allActiveIds: ['atk-1', 'def-1', 'ally-1', 'ko-1'],
      };
      derived.combatantsById = {
        'atk-1': attacker,
        'def-1': defender,
        'ally-1': ally,
        'ko-1': koFoe,
      };
      derived.combatantOwnerById = {
        'atk-1': 'local',
        'def-1': 'wild',
        'ally-1': 'local',
        'ko-1': 'wild',
      };
      derived.masterBattleOptions = {
        ...derived.masterBattleOptions,
        allowFreeTransformations: false,
      };

      hookState.reset();
      hookState.beginRender();
      const hook = invokeOneTapHitResolution({ derived });
      await hook.handleResolveHitOneTap();

      expect(spies.commitMultiTargetCombatHit).toHaveBeenCalledTimes(1);
      const multiCall = spies.commitMultiTargetCombatHit.mock.calls[0]?.[0] as {
        targetResolutions: Array<{ targetRefId: string }>;
        logEntries: Array<{ text: string }>;
      };
      expect(multiCall.targetResolutions.map((r) => r.targetRefId)).toEqual([
        'ally-1',
      ]);
      expect(
        multiCall.logEntries.some(
          (e) => e.text.includes('Mondo Infranto') && e.text.includes('Eevee'),
        ),
      ).toBe(true);

      // With Master Override enabled, manual target def-1 is kept via single-target path
      const overrideMock = buildDerivedMock({
        isLive: false,
        attacker,
        defender,
      });
      overrideMock.derived.activeBattlefield = {
        ...createEmptyBattlefield(),
        envChallenge: 'shattered-world',
      };
      overrideMock.derived.battleSides = {
        format: '2v2',
        allySideIds: ['atk-1', 'ally-1'],
        foeSideIds: ['def-1', 'ko-1'],
        allActiveIds: ['atk-1', 'def-1', 'ally-1', 'ko-1'],
      };
      overrideMock.derived.combatantsById = {
        'atk-1': attacker,
        'def-1': defender,
        'ally-1': ally,
        'ko-1': koFoe,
      };
      overrideMock.derived.masterBattleOptions = {
        ...overrideMock.derived.masterBattleOptions,
        allowFreeTransformations: true,
      };
      overrideMock.spies.commitHitResolutionUnified.mockResolvedValue({
        ok: true,
      });

      hookState.reset();
      hookState.beginRender();
      const overrideHook = invokeOneTapHitResolution({
        derived: overrideMock.derived,
      });
      await overrideHook.handleResolveHitOneTap();

      expect(
        overrideMock.spies.commitHitResolutionUnified,
      ).toHaveBeenCalledTimes(1);
      const singleCall = overrideMock.spies.commitHitResolutionUnified.mock
        .calls[0]?.[0] as {
        logEntries?: Array<{ text: string }>;
      };
      expect(
        (singleCall.logEntries ?? []).some((e) =>
          e.text.includes('Override Master'),
        ),
      ).toBe(true);
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('runs shared Accendilotta, Erbachiara, Mentalerba, and Cartelrosso pipeline in Local Arena 1v1 resolution', async () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.9);
    try {
      const mock = buildDerivedMock({ isLive: false });
      mock.derived.attacker = {
        ...mock.derived.attacker!,
        nickname: 'Aegislash',
        abilityId: 'accendilotta',
        bladeFormeActive: false,
        heldItem: 'erbachiara',
      };
      mock.derived.defender = {
        ...mock.derived.defender!,
        nickname: 'Skarmory',
        heldItem: 'mentalerba',
        tauntedRounds: 2,
        currentHp: 10,
      };
      mock.derived.activeArena = {
        ...mock.derived.activeArena,
        round: 3,
        attackerModifiers: { strength: -1 },
        attackerModifierChannels: { strength: { buff: 0, debuff: 1 } },
      };
      mock.derived.combatantsById = {
        'atk-1': mock.derived.attacker,
        'def-1': mock.derived.defender,
      };
      mock.spies.commitHitResolutionUnified.mockResolvedValueOnce({ ok: true });

      hookState.reset();
      hookState.beginRender();
      const hook = invokeOneTapHitResolution({ derived: mock.derived });
      await hook.handleResolveHitOneTap();

      expect(mock.spies.commitHitResolutionUnified).toHaveBeenCalledTimes(1);
      const sent = mock.spies.commitHitResolutionUnified.mock.calls[0]?.[0] as {
        attackerPokemon?: PokemonInstance;
        defenderPokemon?: PokemonInstance;
        arenaPatch?: Partial<ArenaState>;
      };
      expect(sent.attackerPokemon?.bladeFormeActive).toBe(true);
      expect(sent.attackerPokemon?.stanceLockedRound).toBe(3);
      expect(sent.attackerPokemon?.itemConsumedInBattle).toBe(true);
      expect(sent.arenaPatch?.attackerModifiers?.strength).toBe(0);
      expect(sent.defenderPokemon?.tauntedRounds).toBe(0);
      expect(sent.defenderPokemon?.itemConsumedInBattle).toBe(true);
    } finally {
      randomSpy.mockRestore();
    }
  });
});
