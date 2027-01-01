import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyBattlefield } from '../../engine';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import type {
  ArenaState,
  CombatantTurnEntry,
  PendingEntryAbilityPrompt,
  PokemonInstance,
  TurnTrackerState,
} from '../../types';
import type { BattleFormationPayload } from '../../services/roomHelpers';
import type { ArenaDerivedState } from './useArenaDerivedState';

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
    useCallback<T extends (...args: never[]) => unknown>(fn: T): T {
      return fn;
    },
    useSyncExternalStore<T>(
      _subscribe: (onStoreChange: () => void) => () => void,
      getSnapshot: () => T,
    ): T {
      return getSnapshot();
    },
    useEffect(): void {
      // No-op in unit tests calling hook directly
    },
  };
});

vi.mock('react', () => ({
  useState: hookState.useState,
  useRef: hookState.useRef,
  useMemo: hookState.useMemo,
  useCallback: hookState.useCallback,
  useSyncExternalStore: hookState.useSyncExternalStore,
  useEffect: hookState.useEffect,
}));

import {
  syncArenaAutoSeenPokedex,
  useArenaFieldAndSession,
} from './useArenaFieldAndSession';

describe('syncArenaAutoSeenPokedex', () => {
  it('returns early when battle is inactive or activeArenaSpeciesIds is empty', () => {
    const markRoomPokedexSeen = vi.fn();
    const markLocalPokedexSeen = vi.fn();
    const session = new Set<string>();

    expect(
      syncArenaAutoSeenPokedex({
        battleStatus: 'idle',
        activeArenaSpeciesIds: ['pikachu'],
        isLive: true,
        isRoomMaster: true,
        roomCode: 'ROOM1',
        roomPlayers: { p1: { pokedex: { seenSpeciesIds: [] } } },
        localSeenSpeciesIds: [],
        seenPokedexSession: session,
        markRoomPokedexSeen,
        markLocalPokedexSeen,
      }),
    ).toEqual([]);

    expect(
      syncArenaAutoSeenPokedex({
        battleStatus: 'active',
        activeArenaSpeciesIds: [],
        isLive: true,
        isRoomMaster: true,
        roomCode: 'ROOM1',
        roomPlayers: { p1: { pokedex: { seenSpeciesIds: [] } } },
        localSeenSpeciesIds: [],
        seenPokedexSession: session,
        markRoomPokedexSeen,
        markLocalPokedexSeen,
      }),
    ).toEqual([]);

    expect(markRoomPokedexSeen).not.toHaveBeenCalled();
    expect(markLocalPokedexSeen).not.toHaveBeenCalled();
  });

  it('never writes from non-Master player clients in live rooms', () => {
    const markRoomPokedexSeen = vi.fn();
    const markLocalPokedexSeen = vi.fn();
    const session = new Set<string>();

    const marked = syncArenaAutoSeenPokedex({
      battleStatus: 'active',
      activeArenaSpeciesIds: ['pikachu', 'eevee'],
      isLive: true,
      isRoomMaster: false,
      roomCode: 'ROOM1',
      roomPlayers: {
        p1: { pokedex: { seenSpeciesIds: [] } },
        p2: { pokedex: { seenSpeciesIds: [] } },
      },
      localSeenSpeciesIds: [],
      seenPokedexSession: session,
      markRoomPokedexSeen,
      markLocalPokedexSeen,
    });

    expect(marked).toEqual([]);
    expect(markRoomPokedexSeen).not.toHaveBeenCalled();
    expect(markLocalPokedexSeen).not.toHaveBeenCalled();
  });

  it('skips redundant writes on Master reload when all players already saw the species', () => {
    const markRoomPokedexSeen = vi.fn();
    const markLocalPokedexSeen = vi.fn();
    const freshReloadSession = new Set<string>();

    const marked = syncArenaAutoSeenPokedex({
      battleStatus: 'active',
      activeArenaSpeciesIds: ['pikachu', 'bulbasaur'],
      isLive: true,
      isRoomMaster: true,
      roomCode: 'ROOM1',
      roomPlayers: {
        p1: { pokedex: { seenSpeciesIds: ['pikachu', 'bulbasaur'] } },
        p2: { pokedex: { seenSpeciesIds: ['bulbasaur', 'pikachu'] } },
      },
      localSeenSpeciesIds: [],
      seenPokedexSession: freshReloadSession,
      markRoomPokedexSeen,
      markLocalPokedexSeen,
    });

    expect(marked).toEqual([]);
    expect(markRoomPokedexSeen).not.toHaveBeenCalled();
    expect(markLocalPokedexSeen).not.toHaveBeenCalled();
  });

  it('marks unseen species once on Master and still updates a late-joining player mid-battle', () => {
    const markRoomPokedexSeen = vi.fn();
    const markLocalPokedexSeen = vi.fn();
    const masterSession = new Set<string>();

    const initialPlayers = {
      p1: { pokedex: { seenSpeciesIds: ['pikachu'] } },
      p2: { pokedex: { seenSpeciesIds: [] } },
    };

    const first = syncArenaAutoSeenPokedex({
      battleStatus: 'active',
      activeArenaSpeciesIds: ['pikachu'],
      isLive: true,
      isRoomMaster: true,
      roomCode: 'ROOM1',
      roomPlayers: initialPlayers,
      localSeenSpeciesIds: [],
      seenPokedexSession: masterSession,
      markRoomPokedexSeen,
      markLocalPokedexSeen,
    });
    expect(first).toEqual(['pikachu']);
    expect(markRoomPokedexSeen).toHaveBeenCalledTimes(1);
    expect(markRoomPokedexSeen).toHaveBeenCalledWith(['pikachu'], 'all');

    // Re-running before Firestore snapshot updates p2 does not duplicate writes.
    const inFlightRepeat = syncArenaAutoSeenPokedex({
      battleStatus: 'active',
      activeArenaSpeciesIds: ['pikachu'],
      isLive: true,
      isRoomMaster: true,
      roomCode: 'ROOM1',
      roomPlayers: initialPlayers,
      localSeenSpeciesIds: [],
      seenPokedexSession: masterSession,
      markRoomPokedexSeen,
      markLocalPokedexSeen,
    });
    expect(inFlightRepeat).toEqual([]);
    expect(markRoomPokedexSeen).toHaveBeenCalledTimes(1);

    // Late-joining player p3 enters mid-battle lacking 'pikachu'.
    const withLateJoiner = {
      p1: { pokedex: { seenSpeciesIds: ['pikachu'] } },
      p2: { pokedex: { seenSpeciesIds: ['pikachu'] } },
      p3: { pokedex: { seenSpeciesIds: [] } },
    };
    const lateJoin = syncArenaAutoSeenPokedex({
      battleStatus: 'active',
      activeArenaSpeciesIds: ['pikachu'],
      isLive: true,
      isRoomMaster: true,
      roomCode: 'ROOM1',
      roomPlayers: withLateJoiner,
      localSeenSpeciesIds: [],
      seenPokedexSession: masterSession,
      markRoomPokedexSeen,
      markLocalPokedexSeen,
    });
    expect(lateJoin).toEqual(['pikachu']);
    expect(markRoomPokedexSeen).toHaveBeenCalledTimes(2);
    expect(markRoomPokedexSeen).toHaveBeenLastCalledWith(['pikachu'], 'all');
  });

  it('preserves local solo-mode markLocalPokedexSeen behavior', () => {
    const markRoomPokedexSeen = vi.fn();
    const markLocalPokedexSeen = vi.fn();
    const session = new Set<string>();

    const first = syncArenaAutoSeenPokedex({
      battleStatus: 'active',
      activeArenaSpeciesIds: ['charmander', 'squirtle'],
      isLive: false,
      isRoomMaster: false,
      roomCode: null,
      roomPlayers: undefined,
      localSeenSpeciesIds: ['squirtle'],
      seenPokedexSession: session,
      markRoomPokedexSeen,
      markLocalPokedexSeen,
    });
    expect(first).toEqual(['charmander']);
    expect(markLocalPokedexSeen).toHaveBeenCalledTimes(1);
    expect(markLocalPokedexSeen).toHaveBeenCalledWith(['charmander']);
    expect(markRoomPokedexSeen).not.toHaveBeenCalled();

    const second = syncArenaAutoSeenPokedex({
      battleStatus: 'active',
      activeArenaSpeciesIds: ['charmander', 'squirtle'],
      isLive: false,
      isRoomMaster: false,
      roomCode: null,
      roomPlayers: undefined,
      localSeenSpeciesIds: ['squirtle'],
      seenPokedexSession: session,
      markRoomPokedexSeen,
      markLocalPokedexSeen,
    });
    expect(second).toEqual([]);
    expect(markLocalPokedexSeen).toHaveBeenCalledTimes(1);
  });
});

function makeMon(
  instanceId: string,
  speciesId: string,
  nickname: string,
  currentHp: number,
): PokemonInstance {
  return {
    instanceId,
    speciesId,
    nickname,
    currentHp,
    currentWill: 3,
    attributes: {
      strength: 2,
      dexterity: 2,
      vitality: 2,
      special: 2,
      insight: 2,
    },
  } as unknown as PokemonInstance;
}

function createFieldAndSessionHarness(overrides: {
  isLive?: boolean;
  isRoomMaster?: boolean;
  attackerRefId?: string;
  defenderRefId?: string;
  allySideIds?: string[];
  foeSideIds?: string[];
  combatantsById?: Record<string, PokemonInstance>;
  activeArena?: Partial<ArenaState>;
  activeBattlefield?: Partial<ReturnType<typeof createEmptyBattlefield>>;
  attackerDerived?: { pain: { penalty: number } } | null;
  trickRoomActive?: boolean;
  activeTurnTracker?: TurnTrackerState;
  pendingEntryAbilities?: PendingEntryAbilityPrompt[];
  buildHpByRefId?: () => Record<string, number>;
}) {
  const ally1 = makeMon('ally-1', 'pikachu', 'Sparky', 6);
  const ally2 = makeMon('ally-2', 'eevee', 'Vee', 6);
  const foe1 = makeMon('foe-1', 'rattata', 'Rattata 1', 6);
  const foe2 = makeMon('foe-2', 'pidgey', 'Pidgey 2', 6);

  const combatantsById = overrides.combatantsById ?? {
    'ally-1': ally1,
    'ally-2': ally2,
    'foe-1': foe1,
    'foe-2': foe2,
  };
  const allySideIds = overrides.allySideIds ?? ['ally-1', 'ally-2'];
  const foeSideIds = overrides.foeSideIds ?? ['foe-1', 'foe-2'];
  const attackerRefId = overrides.attackerRefId ?? 'ally-1';
  const defenderRefId = overrides.defenderRefId ?? 'foe-1';

  const activeBattlefield = {
    ...createEmptyBattlefield(),
    format: '2v2' as const,
    allySideIds,
    foeSideIds,
    ...overrides.activeBattlefield,
  };

  const activeArena = {
    battleStatus: 'active' as const,
    attackerId: attackerRefId,
    defenderId: defenderRefId,
    attackerModifiers: {},
    defenderModifiers: {},
    attackerModifierChannels: {},
    defenderModifierChannels: {},
    modifiersByRefId: {},
    modifierChannelsByRefId: {},
    ...overrides.activeArena,
  } as unknown as ArenaState;

  const mocks = {
    switchArenaActiveSlots: vi.fn(),
    swapArenaCombatants: vi.fn(),
    updateArenaBattlefield: vi.fn(),
    resetArenaEncounter: vi.fn(),
    setArenaBattleFormation: vi.fn(),
    setRoomBattleFormation: vi.fn(async (_payload: BattleFormationPayload) => true),
    mutateCombatantPokemon: vi.fn(),
    logCombatEvent: vi.fn(),
    switchRoomArenaSlots: vi.fn(async (_params: unknown) => true),
    swapRoomCombatants: vi.fn(async () => true),
    updateRoomBattlefield: vi.fn(async (_patch: unknown) => true),
    setHitResolved: vi.fn(),
    setWillSpentForRoll: vi.fn(),
    setOverrideOutOfRange: vi.fn(),
    setManualTargetIds: vi.fn(),
    setLastMultiHitSummary: vi.fn(),
  };

  const derived = {
    data: { speciesMap: {}, movesMap: {}, abilitiesMap: {}, itemsMap: {} },
    trainer: { pokedex: { seenSpeciesIds: [] } },
    switchArenaActiveSlots: mocks.switchArenaActiveSlots,
    swapArenaCombatants: mocks.swapArenaCombatants,
    updateArenaBattlefield: mocks.updateArenaBattlefield,
    resetArenaEncounter: mocks.resetArenaEncounter,
    setArenaBattleFormation: mocks.setArenaBattleFormation,
    enqueueEntryAbilityPrompts: vi.fn(),
    applyEntryAbilityPrompt: vi.fn(),
    dismissEntryAbilityPrompt: vi.fn(),
    completeBattleWithRewards: vi.fn(),
    markLocalPokedexSeen: vi.fn(),
    roomCode: overrides.isLive ? 'ROOM1' : null,
    roomPlayers: {},
    switchRoomArenaSlots: mocks.switchRoomArenaSlots,
    swapRoomCombatants: mocks.swapRoomCombatants,
    resetRoomEncounter: vi.fn(),
    setRoomBattleFormation: mocks.setRoomBattleFormation,
    enqueueRoomEntryAbilityPrompts: vi.fn(),
    applyRoomEntryAbilityPrompt: vi.fn(),
    dismissRoomEntryAbilityPrompt: vi.fn(),
    completeRoomBattleWithRewards: vi.fn(),
    updateRoomBattlefield: mocks.updateRoomBattlefield,
    markRoomPokedexSeen: vi.fn(),
    isLive: overrides.isLive ?? false,
    isRoomMaster: overrides.isRoomMaster ?? false,
    activeWeather: 'clear',
    activeArena,
    activeBattlefield,
    attacker: combatantsById[attackerRefId] ?? null,
    defender: combatantsById[defenderRefId] ?? null,
    attackerRefId,
    defenderRefId,
    trickRoomActive: overrides.trickRoomActive ?? false,
    activeTurnTracker: overrides.activeTurnTracker ?? {
      active: false,
      round: 1,
      freeplayPaused: false,
      activeTurnRefId: attackerRefId,
      entries: [],
    },
    isTrackerAutoCounting: false,
    pendingEntryAbilities: overrides.pendingEntryAbilities ?? [],
    setDismissedVictoryKey: vi.fn(),
    setVictoryFormOverrides: vi.fn(),
    setLastCapturedWildInfo: vi.fn(),
    setSceneIgnoredPain: vi.fn(),
    setAccuracyResult: vi.fn(),
    setReactionResult: vi.fn(),
    setDamageResult: vi.fn(),
    setDamageAppliedForRoll: vi.fn(),
    setEffectsAppliedForRoll: vi.fn(),
    setPostMoveAppliedForRoll: vi.fn(),
    setHitResolved: mocks.setHitResolved,
    setWillSpentForRoll: mocks.setWillSpentForRoll,
    setOverrideOutOfRange: mocks.setOverrideOutOfRange,
    setSkipTwoTurnCharge: vi.fn(),
    setPendingPivotSwitch: vi.fn(),
    setPendingEmergencyPivot: vi.fn(),
    setUseZMoveNext: vi.fn(),
    setThrowRollResult: vi.fn(),
    setCaptureResult: vi.fn(),
    effectiveSceneIgnoredPain: {},
    attackerIgnoredPain: 0,
    manualTargetIds: undefined,
    setManualTargetIds: mocks.setManualTargetIds,
    setAddAllyRefId: vi.fn(),
    setAddFoeRefId: vi.fn(),
    setMultiKoSelections: vi.fn(),
    setActionIncrementedForRoll: vi.fn(),
    setLastMultiHitSummary: mocks.setLastMultiHitSummary,
    combatantsById,
    battleSides: {
      format: '2v2' as const,
      allySideIds,
      foeSideIds,
      allActiveIds: [...allySideIds, ...foeSideIds],
    },
    clashAppliedRef: { current: false },
    setClashDamageApplied: vi.fn(),
    resolvedMoveTargets: null,
    attackerDerived: overrides.attackerDerived ?? null,
    mutateCombatantPokemon: mocks.mutateCombatantPokemon,
    logCombatEvent: mocks.logCombatEvent,
    restoreIceFaceOnHail: vi.fn(),
    patchLiveBattle: vi.fn(),
    resolveCombatantByRef: vi.fn((id: string) => combatantsById[id] ?? null),
  } as unknown as ArenaDerivedState;

  hookState.beginRender();
  const runFieldAndSessionHook = useArenaFieldAndSession;
  const controller = runFieldAndSessionHook({
    derived,
    startBattleRollInitiatives: vi.fn(),
    buildTurnCombatantInput: vi.fn(),
    buildHpByRefId: overrides.buildHpByRefId,
    syncTurnTrackerUpdate: vi.fn(),
    setLastWildEscapeResult: vi.fn(),
    setBallFetchMsg: vi.fn(),
    setAddedCaughtMsg: vi.fn(),
  });

  return { controller, mocks };
}

describe('handleSelectSlotAsAttacker', () => {
  beforeEach(() => {
    hookState.reset();
    vi.clearAllMocks();
  });

  it('switches active focus in local 2v2 while preserving per-slot modifiers/recharge and leaving allySideIds untouched', () => {
    const { controller, mocks } = createFieldAndSessionHarness({
      isLive: false,
      isRoomMaster: false,
      attackerRefId: 'ally-1',
      defenderRefId: 'foe-1',
      activeArena: {
        attackerModifiers: { strength: 2 },
        defenderModifiers: { dexterity: -1 },
        modifiersByRefId: {
          'ally-2': { special: 1 },
        },
      },
      activeBattlefield: {
        attackerMustRecharge: true,
        mustRechargeByRefId: {
          'ally-2': false,
        },
      },
    });

    controller.handleSelectSlotAsAttacker('ally-2');

    expect(mocks.setHitResolved).toHaveBeenCalledWith(false);
    expect(mocks.setWillSpentForRoll).toHaveBeenCalledWith(false);
    expect(mocks.setOverrideOutOfRange).toHaveBeenCalledWith(false);
    expect(mocks.setManualTargetIds).toHaveBeenCalledWith(undefined);
    expect(mocks.setLastMultiHitSummary).toHaveBeenCalledWith(null);

    expect(mocks.updateArenaBattlefield).toHaveBeenCalledTimes(1);
    expect(mocks.updateArenaBattlefield).toHaveBeenCalledWith(
      expect.objectContaining({
        mustRechargeByRefId: expect.objectContaining({
          'ally-1': true,
          'ally-2': false,
          'foe-1': false,
        }),
        attackerMustRecharge: false,
        defenderMustRecharge: false,
      }),
    );
    expect(
      mocks.updateArenaBattlefield.mock.calls[0]?.[0],
    ).not.toHaveProperty('allySideIds');

    expect(mocks.switchArenaActiveSlots).toHaveBeenCalledTimes(1);
    expect(mocks.switchArenaActiveSlots).toHaveBeenCalledWith(
      expect.objectContaining({
        attackerId: 'ally-2',
        attackerModifiers: { special: 1 },
        modifiersByRefId: expect.objectContaining({
          'ally-1': { strength: 2 },
          'ally-2': { special: 1 },
          'foe-1': { dexterity: -1 },
        }),
      }),
    );
    expect(
      mocks.switchArenaActiveSlots.mock.calls[0]?.[0],
    ).not.toHaveProperty('defenderId');
    expect(mocks.updateRoomBattlefield).not.toHaveBeenCalled();
    expect(mocks.switchRoomArenaSlots).not.toHaveBeenCalled();
  });

  it('skips updateRoomBattlefield and omits defenderId for live non-Master players when the current defender is KO', () => {
    const ally1 = makeMon('ally-1', 'pikachu', 'Sparky', 6);
    const ally2 = makeMon('ally-2', 'eevee', 'Vee', 6);
    const koFoe = makeMon('foe-1', 'rattata', 'Rattata KO', 0);
    const livingFoe = makeMon('foe-2', 'pidgey', 'Pidgey Vivo', 6);

    const { controller, mocks } = createFieldAndSessionHarness({
      isLive: true,
      isRoomMaster: false,
      attackerRefId: 'ally-1',
      defenderRefId: 'foe-1',
      combatantsById: {
        'ally-1': ally1,
        'ally-2': ally2,
        'foe-1': koFoe,
        'foe-2': livingFoe,
      },
      activeArena: {
        attackerModifiers: { dexterity: 1 },
        modifiersByRefId: {
          'ally-2': { special: 2 },
        },
      },
    });

    controller.handleSelectSlotAsAttacker('ally-2');

    expect(mocks.updateRoomBattlefield).not.toHaveBeenCalled();
    expect(mocks.switchRoomArenaSlots).toHaveBeenCalledTimes(1);
    const payload = mocks.switchRoomArenaSlots.mock.calls[0]?.[0];
    expect(payload).toMatchObject({
      attackerId: 'ally-2',
      attackerModifiers: { special: 2 },
    });
    expect(payload).not.toHaveProperty('defenderId');
    expect(payload).not.toHaveProperty('defenderModifiers');
    expect(payload).not.toHaveProperty('defenderModifierChannels');
  });

  it('still calls updateRoomBattlefield and updates defenderId for live Master when the current defender is KO', () => {
    const ally1 = makeMon('ally-1', 'pikachu', 'Sparky', 6);
    const ally2 = makeMon('ally-2', 'eevee', 'Vee', 6);
    const koFoe = makeMon('foe-1', 'rattata', 'Rattata KO', 0);
    const livingFoe = makeMon('foe-2', 'pidgey', 'Pidgey Vivo', 6);

    const { controller, mocks } = createFieldAndSessionHarness({
      isLive: true,
      isRoomMaster: true,
      attackerRefId: 'ally-1',
      defenderRefId: 'foe-1',
      combatantsById: {
        'ally-1': ally1,
        'ally-2': ally2,
        'foe-1': koFoe,
        'foe-2': livingFoe,
      },
    });

    controller.handleSelectSlotAsAttacker('ally-2');

    expect(mocks.updateRoomBattlefield).toHaveBeenCalledTimes(1);
    expect(mocks.switchRoomArenaSlots).toHaveBeenCalledTimes(1);
    expect(mocks.switchRoomArenaSlots.mock.calls[0]?.[0]).toMatchObject({
      attackerId: 'ally-2',
      defenderId: 'foe-2',
    });
  });

  it('returns early without mutating state when selecting the already-active attacker', () => {
    const { controller, mocks } = createFieldAndSessionHarness({
      isLive: true,
      isRoomMaster: false,
      attackerRefId: 'ally-1',
      defenderRefId: 'foe-1',
    });

    controller.handleSelectSlotAsAttacker('ally-1');

    expect(mocks.setHitResolved).not.toHaveBeenCalled();
    expect(mocks.updateRoomBattlefield).not.toHaveBeenCalled();
    expect(mocks.switchRoomArenaSlots).not.toHaveBeenCalled();
    expect(mocks.updateArenaBattlefield).not.toHaveBeenCalled();
    expect(mocks.switchArenaActiveSlots).not.toHaveBeenCalled();
  });

  it('handleResetBattle deletes dynamaxExtraHp and clamps legacy HP for active Dynamax/Gigamax combatants', () => {
    const dynMon = {
      ...makeMon('ally-1', 'pikachu', 'Sparky', 6),
      dynamaxExtraHp: 12,
    };
    const gigaMon = {
      ...makeMon('foe-1', 'rattata', 'Rattata Max', 20),
      dynamaxExtraHp: 14,
    };

    const mutated: Record<string, PokemonInstance> = {};
    const { controller, mocks } = createFieldAndSessionHarness({
      isLive: false,
      attackerRefId: 'ally-1',
      defenderRefId: 'foe-1',
      combatantsById: {
        'ally-1': dynMon,
        'foe-1': gigaMon,
      },
      activeBattlefield: {
        attackerTransform: { kind: 'dynamax', roundsRemaining: 2, dynamaxHpBonus: 12 },
        defenderTransform: { kind: 'gigamax', roundsRemaining: 1, dynamaxHpBonus: 14 },
        transformsByRefId: {
          'ally-1': { kind: 'dynamax', roundsRemaining: 2, dynamaxHpBonus: 12 },
          'foe-1': { kind: 'gigamax', roundsRemaining: 1, dynamaxHpBonus: 14 },
        },
      },
    });
    mocks.mutateCombatantPokemon.mockImplementation(
      (refId: string, updater: (p: PokemonInstance) => PokemonInstance) => {
        const src = refId === 'ally-1' ? dynMon : gigaMon;
        mutated[refId] = updater(src);
      },
    );

    controller.handleResetEncounterUnified();

    expect(mutated['ally-1']).toBeDefined();
    expect('dynamaxExtraHp' in mutated['ally-1']).toBe(false);
    expect(mutated['foe-1']).toBeDefined();
    expect('dynamaxExtraHp' in mutated['foe-1']).toBe(false);
    expect(mocks.resetArenaEncounter).toHaveBeenCalledTimes(1);
  });
});

describe('useArenaFieldAndSession i18n (IT & EN)', () => {
  beforeEach(() => {
    hookState.reset();
    vi.clearAllMocks();
    resetLanguageStoreForTests();
    setEnMessagesForTests(enMessages);
    setLanguage('it');
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  it('localizes format change, slot add/remove, and Will-for-pain combat logs in Italian and English', () => {
    const allyBench = makeMon('ally-3', 'bulbasaur', 'Bulba', 8);
    const foeBench = makeMon('foe-3', 'zubat', 'Zubat', 5);
    const baseCombatants = {
      'ally-1': makeMon('ally-1', 'pikachu', 'Sparky', 6),
      'ally-2': makeMon('ally-2', 'eevee', 'Vee', 6),
      'ally-3': allyBench,
      'foe-1': makeMon('foe-1', 'rattata', 'Rattata 1', 6),
      'foe-2': makeMon('foe-2', 'pidgey', 'Pidgey 2', 6),
      'foe-3': foeBench,
    };

    // Italian
    const itHarness = createFieldAndSessionHarness({
      combatantsById: baseCombatants,
      attackerDerived: { pain: { penalty: 2 } },
    });
    itHarness.controller.handleChangeBattleFormat('horde');
    itHarness.controller.handleAddSlotToSide('ally', 'ally-3');
    itHarness.controller.handleAddSlotToSide('foe', 'foe-3');
    itHarness.controller.handleRemoveSlotFromSide('ally', 'ally-2');
    itHarness.controller.handleSpendWillForPain();

    expect(
      itHarness.mocks.setArenaBattleFormation.mock.calls.map(
        (call) => (call[0] as { logEntry?: { text: string } }).logEntry?.text,
      ),
    ).toEqual([
      'Formato lotta impostato su Orda (2–5).',
      'Bulba entra nello schieramento (Alleati).',
      'Zubat entra nello schieramento (Avversari).',
      'Vee rimosso dallo schieramento attivo.',
    ]);
    expect(itHarness.mocks.logCombatEvent).toHaveBeenCalledWith(
      'status',
      'Sparky spende 1 PV per ignorare 1 Penalità da Dolore per il resto della Scena (1/2).',
    );

    // English
    hookState.reset();
    setLanguage('en');
    const enHarness = createFieldAndSessionHarness({
      combatantsById: baseCombatants,
      attackerDerived: { pain: { penalty: 2 } },
    });
    enHarness.controller.handleChangeBattleFormat('horde');
    enHarness.controller.handleAddSlotToSide('ally', 'ally-3');
    enHarness.controller.handleAddSlotToSide('foe', 'foe-3');
    enHarness.controller.handleRemoveSlotFromSide('ally', 'ally-2');
    enHarness.controller.handleSpendWillForPain();

    expect(
      enHarness.mocks.setArenaBattleFormation.mock.calls.map(
        (call) => (call[0] as { logEntry?: { text: string } }).logEntry?.text,
      ),
    ).toEqual([
      'Battle format set to Horde (2–5).',
      'Bulba joins the formation (Allies).',
      'Zubat joins the formation (Foes).',
      'Vee removed from the active formation.',
    ]);
    expect(enHarness.mocks.logCombatEvent).toHaveBeenCalledWith(
      'status',
      'Sparky spends 1 Will to ignore 1 Pain Penalty for the rest of the Scene (1/2).',
    );
  });
});

function makeTurnEntry(
  refId: string,
  displayName: string,
  side: 'players' | 'foes',
  initiativeTotal: number,
  extra: Partial<CombatantTurnEntry> = {},
): CombatantTurnEntry {
  return {
    refId,
    displayName,
    side,
    baseInitiative: initiativeTotal,
    initiativeDie: 0,
    initiativeTotal,
    actionsUsed: 0,
    turnCompleted: false,
    ...extra,
  };
}

function makeEntryPrompt(
  id: string,
  combatantRefId: string,
  pokemonName: string,
  side: PendingEntryAbilityPrompt['side'],
): PendingEntryAbilityPrompt {
  return {
    id,
    combatantRefId,
    pokemonId: combatantRefId,
    pokemonName,
    side,
    abilityId: 'intimidate',
    abilityNameIt: 'Prepotenza',
    effectKind: 'intimidate',
    summaryIt: `${pokemonName} attiva Prepotenza.`,
  };
}

describe('handleRemoveSlotFromSide', () => {
  beforeEach(() => {
    hookState.reset();
    vi.clearAllMocks();
  });

  it('removes an inactive foe slot from the active tracker and drops only its pending entry prompt', () => {
    const allyPrompt = makeEntryPrompt('prompt-ally-1', 'ally-1', 'Sparky', 'player');
    const foePrompt = makeEntryPrompt('prompt-foe-2', 'foe-2', 'Pidgey 2', 'foe');
    const buildHpByRefId = vi.fn(() => ({
      'ally-1': 6,
      'ally-2': 6,
      'foe-1': 6,
      'foe-2': 6,
    }));

    const { controller, mocks } = createFieldAndSessionHarness({
      isLive: true,
      isRoomMaster: true,
      attackerRefId: 'ally-1',
      defenderRefId: 'foe-1',
      activeTurnTracker: {
        active: true,
        round: 1,
        freeplayPaused: false,
        activeTurnRefId: 'ally-1',
        entries: [
          makeTurnEntry('ally-1', 'Sparky', 'players', 8),
          makeTurnEntry('foe-1', 'Rattata 1', 'foes', 6),
          makeTurnEntry('foe-2', 'Pidgey 2', 'foes', 4),
        ],
      },
      pendingEntryAbilities: [allyPrompt, foePrompt],
      buildHpByRefId,
    });

    controller.handleRemoveSlotFromSide('foe', 'foe-2');

    expect(buildHpByRefId).toHaveBeenCalledTimes(1);
    expect(mocks.setRoomBattleFormation).toHaveBeenCalledTimes(1);
    const payload = mocks.setRoomBattleFormation.mock.calls[0]?.[0] as BattleFormationPayload;
    expect(payload.allySideIds).toEqual(['ally-1', 'ally-2']);
    expect(payload.foeSideIds).toEqual(['foe-1']);
    expect(payload.attackerId).toBe('ally-1');
    expect(payload.defenderId).toBe('foe-1');
    expect(payload.turnTracker?.activeTurnRefId).toBe('ally-1');
    expect(payload.turnTracker?.entries.map((entry) => entry.refId)).toEqual([
      'ally-1',
      'foe-1',
    ]);
    expect(payload.pendingEntryAbilities).toEqual([allyPrompt]);
  });

  it('advances activeTurnRefId skipping KO combatants in Trick Room order and preserves trainer entries', () => {
    const buildHpByRefId = vi.fn(() => ({
      'ally-1': 6,
      'foe-1': 0,
      'trainer:local': 1,
      'ally-2': 6,
    }));

    const { controller, mocks } = createFieldAndSessionHarness({
      isLive: false,
      attackerRefId: 'ally-1',
      defenderRefId: 'foe-1',
      trickRoomActive: true,
      activeTurnTracker: {
        active: true,
        round: 2,
        freeplayPaused: false,
        activeTurnRefId: 'ally-1',
        entries: [
          makeTurnEntry('ally-2', 'Vee', 'players', 8),
          makeTurnEntry('trainer:local', 'Allenatore', 'players', 6, {
            entityKind: 'trainer',
            trainerId: 'local',
          }),
          makeTurnEntry('foe-1', 'Rattata 1', 'foes', 4),
          makeTurnEntry('ally-1', 'Sparky', 'players', 2),
        ],
      },
      buildHpByRefId,
    });

    controller.handleRemoveSlotFromSide('ally', 'ally-1');

    expect(buildHpByRefId).toHaveBeenCalledTimes(1);
    expect(mocks.setArenaBattleFormation).toHaveBeenCalledTimes(1);
    const payload = mocks.setArenaBattleFormation.mock.calls[0]?.[0] as BattleFormationPayload;
    expect(payload.allySideIds).toEqual(['ally-2']);
    expect(payload.attackerId).toBe('ally-2');
    expect(payload.turnTracker?.entries.map((entry) => entry.refId)).toEqual([
      'foe-1',
      'trainer:local',
      'ally-2',
    ]);
    expect(payload.turnTracker?.activeTurnRefId).toBe('trainer:local');
    expect(payload).not.toHaveProperty('pendingEntryAbilities');
  });

  it('passes pendingEntryAbilities: [] when the removed combatant owns the only pending prompt', () => {
    const onlyPrompt = makeEntryPrompt('prompt-foe-2', 'foe-2', 'Pidgey 2', 'foe');

    const { controller, mocks } = createFieldAndSessionHarness({
      isLive: false,
      attackerRefId: 'ally-1',
      defenderRefId: 'foe-1',
      activeTurnTracker: {
        active: false,
        round: 1,
        freeplayPaused: false,
        activeTurnRefId: null,
        entries: [],
      },
      pendingEntryAbilities: [onlyPrompt],
    });

    controller.handleRemoveSlotFromSide('foe', 'foe-2');

    expect(mocks.setArenaBattleFormation).toHaveBeenCalledTimes(1);
    const payload = mocks.setArenaBattleFormation.mock.calls[0]?.[0] as BattleFormationPayload;
    expect(payload).not.toHaveProperty('turnTracker');
    expect(payload).toHaveProperty('pendingEntryAbilities');
    expect(payload.pendingEntryAbilities).toEqual([]);
  });

  it('omits turnTracker and pendingEntryAbilities when tracker is inactive or refId is absent and no prompts match', () => {
    const unrelatedPrompt = makeEntryPrompt('prompt-ally-1', 'ally-1', 'Sparky', 'player');
    const buildHpByRefId = vi.fn(() => ({ 'ally-1': 6, 'foe-2': 6 }));

    // Case 1: tracker is inactive even though refId is listed in entries
    const inactiveHarness = createFieldAndSessionHarness({
      isLive: false,
      activeTurnTracker: {
        active: false,
        round: 1,
        freeplayPaused: false,
        activeTurnRefId: 'ally-1',
        entries: [
          makeTurnEntry('ally-1', 'Sparky', 'players', 8),
          makeTurnEntry('foe-2', 'Pidgey 2', 'foes', 4),
        ],
      },
      pendingEntryAbilities: [unrelatedPrompt],
      buildHpByRefId,
    });

    inactiveHarness.controller.handleRemoveSlotFromSide('foe', 'foe-2');

    expect(buildHpByRefId).not.toHaveBeenCalled();
    const inactivePayload =
      inactiveHarness.mocks.setArenaBattleFormation.mock.calls[0]?.[0] as BattleFormationPayload;
    expect(inactivePayload).not.toHaveProperty('turnTracker');
    expect(inactivePayload).not.toHaveProperty('pendingEntryAbilities');

    // Case 2: tracker is active, but removed refId is not in tracker.entries
    hookState.reset();
    const absentHarness = createFieldAndSessionHarness({
      isLive: false,
      activeTurnTracker: {
        active: true,
        round: 1,
        freeplayPaused: false,
        activeTurnRefId: 'ally-1',
        entries: [makeTurnEntry('ally-1', 'Sparky', 'players', 8)],
      },
      pendingEntryAbilities: [unrelatedPrompt],
      buildHpByRefId,
    });

    absentHarness.controller.handleRemoveSlotFromSide('foe', 'foe-2');

    expect(buildHpByRefId).not.toHaveBeenCalled();
    const absentPayload =
      absentHarness.mocks.setArenaBattleFormation.mock.calls[0]?.[0] as BattleFormationPayload;
    expect(absentPayload).not.toHaveProperty('turnTracker');
    expect(absentPayload).not.toHaveProperty('pendingEntryAbilities');
  });
});
