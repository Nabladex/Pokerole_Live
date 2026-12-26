import { beforeEach, describe, expect, it, vi } from 'vitest';
import movesData from '../../../public/data/moves.json';
import typeChartData from '../../../public/data/typeChart.json';
import { createEmptyBattlefield } from '../../engine';
import { createEmptyArenaState } from '../../services/roomHelpers';
import type {
  ArenaState,
  MoveData,
  PendingReactionPrompt,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';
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
    useMemo<T>(factory: () => T): T {
      return factory();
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
  };
});

vi.mock('react', () => ({
  useMemo: hookState.useMemo,
  useState: hookState.useState,
  useRef: hookState.useRef,
}));

import { useArenaReactionsAndSwitch } from './useArenaReactionsAndSwitch';

const runArenaReactionsAndSwitch = useArenaReactionsAndSwitch;

const MOVES_MAP: Record<string, MoveData> = Object.fromEntries(
  (movesData as unknown as MoveData[]).map((m) => [m.id, m]),
);
const TYPE_CHART = typeChartData as unknown as TypeChart;

function makeSpecies(id: string, name: string): PokemonSpecies {
  return {
    id,
    dexNumber: 25,
    name,
    types: ['Normal'],
    baseHp: 4,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 0.4,
    weightKg: 6,
    attributes: {
      strength: { min: 1, max: 5 },
      dexterity: { min: 1, max: 5 },
      vitality: { min: 1, max: 5 },
      special: { min: 1, max: 5 },
      insight: { min: 1, max: 5 },
    },
    abilities: [],
    descriptionIt: '',
    learnset: [],
  };
}

function makePokemon(
  instanceId: string,
  nickname: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'testmon',
    nickname,
    rank: 'starter',
    nature: 'hardy',
    abilityId: 'static',
    attributes: {
      strength: 2,
      dexterity: 4,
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
    trainingPoints: 0,
    skills: {
      evasion: 3,
      clash: 2,
      alert: 2,
    },
    currentHp: 8,
    currentWill: 3,
    statuses: [],
    knownMoveIds: ['tackle', 'protect'],
    happiness: 2,
    loyalty: 2,
    notes: '',
    ...overrides,
  };
}

function makePrompt(
  overrides: Partial<PendingReactionPrompt> = {},
): PendingReactionPrompt {
  return {
    id: 'prompt-1',
    batchId: 'batch-1',
    attackerRefId: 'atk-1',
    attackerName: 'Attaccante',
    defenderRefId: 'def-1',
    defenderName: 'Difensore',
    moveId: 'tackle',
    moveName: 'Azione',
    accuracySuccesses: 1,
    status: 'pending',
    createdAt: 1,
    ...overrides,
  };
}

function buildHarness(options: {
  activePendingReactions?: PendingReactionPrompt[];
  defenderMoves?: string[];
  isLive?: boolean;
} = {}) {
  const species = makeSpecies('testmon', 'Testmon');
  const attacker = makePokemon('atk-1', 'Attaccante');
  const defender = makePokemon('def-1', 'Difensore', {
    knownMoveIds: options.defenderMoves ?? ['tackle', 'protect'],
  });
  const activePendingReactions = options.activePendingReactions ?? [
    makePrompt(),
  ];

  const spies = {
    resolveArenaPendingReactionById: vi.fn(),
    resolveRoomPendingReactionById: vi.fn(),
    patchLiveBattle: vi.fn(),
    logCombatEvent: vi.fn(),
    mutateCombatantPokemon: vi.fn(),
    resolveActivePendingReaction: vi.fn(),
    clearActivePendingReaction: vi.fn(),
    incrementCombatantActions: vi.fn(),
  };

  const activeArena: ArenaState = {
    ...createEmptyArenaState(),
    attackerId: 'atk-1',
    defenderId: 'def-1',
    attackerModifiers: {},
    defenderModifiers: {},
    modifiersByRefId: {},
    battlefield: createEmptyBattlefield(),
    combatLog: [],
    pendingReactions: activePendingReactions,
  };

  const combatantsById: Record<string, PokemonInstance | undefined> = {
    'atk-1': attacker,
    'def-1': defender,
  };

  const derived = {
    data: {
      speciesMap: { testmon: species },
      movesMap: MOVES_MAP,
      typeChart: TYPE_CHART,
      itemsMap: {},
    },
    team: [attacker],
    wildRoster: [defender],
    resolveArenaPendingReactionById: spies.resolveArenaPendingReactionById,
    resolveRoomPendingReactionById: spies.resolveRoomPendingReactionById,
    isLive: options.isLive ?? false,
    roomRole: 'master',
    activeDefenseMode: 'standard',
    activeWeather: 'none',
    activeArena,
    activeBattlefield: activeArena.battlefield,
    activeNpcRoster: [],
    roomCombatants: [],
    attacker,
    defender,
    attackerRefId: 'atk-1',
    defenderRefId: 'def-1',
    attackerSpecies: species,
    defenderSpecies: species,
    trickRoomActive: false,
    activeTurnTracker: undefined,
    effectiveDefenderActionNumber: 1,
    effectiveSceneIgnoredPain: {},
    effectiveAccuracyResult: null,
    effectiveReactionResult: null,
    defenderIgnoredPain: 0,
    selectedMove: MOVES_MAP.tackle,
    clashMove: undefined,
    combatantsById,
    combatantOwnerById: { 'atk-1': 'player', 'def-1': 'wild' },
    battleSides: {
      format: '1v1',
      allySideIds: ['atk-1'],
      foeSideIds: ['def-1'],
      allActiveIds: ['atk-1', 'def-1'],
    },
    clashAppliedRef: { current: false },
    activePendingReactions,
    multiKoQueue: [],
    attackerDerived: { maxHp: 8 },
    defenderDerived: { maxHp: 8 },
    mutateCombatantPokemon: spies.mutateCombatantPokemon,
    logCombatEvent: spies.logCombatEvent,
    patchLiveBattle: spies.patchLiveBattle,
    applyHeldBerryCheck: (mon: PokemonInstance) => ({ pokemon: mon, logText: null }),
    resolveCombatantByRef: (refId: string) => combatantsById[refId],
    clearActivePendingReaction: spies.clearActivePendingReaction,
    resolveActivePendingReaction: spies.resolveActivePendingReaction,
  } as unknown as ArenaDerivedState;

  hookState.beginRender();
  const controller = runArenaReactionsAndSwitch({
    derived,
    setSwitchLimitWarning: vi.fn(),
    buildTurnCombatantInput: vi.fn(),
    syncTurnTrackerUpdate: vi.fn(),
    incrementCombatantActions: spies.incrementCombatantActions,
    enqueueDetectedEntryAbilities: vi.fn(),
    enableMasterPreviews: false,
  });

  return { controller, spies, prompt: activePendingReactions[0] };
}

describe('useArenaReactionsAndSwitch shield reactions (Corebook v3.0)', () => {
  beforeEach(() => {
    hookState.reset();
    vi.restoreAllMocks();
  });

  it('resolves protect in 1v1 as a 3-damage shield with shieldActive: true, reactionNegatedHit: false, and soft additional-effects note', () => {
    const { controller, spies, prompt } = buildHarness();
    const protectMove = MOVES_MAP.protect;
    expect(protectMove).toBeDefined();

    controller.handlePlayerResolvePendingReactionById(
      prompt,
      'reaction_move',
      protectMove,
    );

    expect(spies.patchLiveBattle).toHaveBeenCalledTimes(1);
    expect(spies.patchLiveBattle).toHaveBeenCalledWith({ shieldActive: true });

    expect(spies.resolveArenaPendingReactionById).toHaveBeenCalledTimes(1);
    const payload = spies.resolveArenaPendingReactionById.mock.calls[0][0];
    expect(payload.choice).toBe('shield');
    expect(payload.reactionNegatedHit).toBe(false);
    expect(payload.reactionDamageReduction).toBe(3);
    expect(payload.summary).toBe('Protezione (−3 danni)');
    expect(payload.logEntry?.text).toContain('Protezione (−3 danni)');
    expect(payload.logEntry?.text).toContain('effetti aggiuntivi');
  });

  it('resolves protect in multi-target combat as a 3-damage shield without reactionNegatedHit: true or 1v1 patchLiveBattle', () => {
    const prompt1 = makePrompt({ id: 'prompt-1', defenderRefId: 'def-1' });
    const prompt2 = makePrompt({ id: 'prompt-2', defenderRefId: 'def-2' });
    const { controller, spies } = buildHarness({
      activePendingReactions: [prompt1, prompt2],
    });

    controller.handlePlayerResolvePendingReactionById(
      prompt1,
      'reaction_move',
      MOVES_MAP.protect,
    );

    expect(spies.patchLiveBattle).not.toHaveBeenCalled();
    expect(spies.resolveArenaPendingReactionById).toHaveBeenCalledTimes(1);
    const payload = spies.resolveArenaPendingReactionById.mock.calls[0][0];
    expect(payload.choice).toBe('shield');
    expect(payload.reactionNegatedHit).toBe(false);
    expect(payload.reactionDamageReduction).toBe(3);
    expect(payload.logEntry?.text).toContain('effetti aggiuntivi');
  });

  it('resolves individua as a 3-damage shield without hit negation and logs the soft additional-effects reminder', () => {
    const { controller, spies, prompt } = buildHarness({
      defenderMoves: ['azione', 'individua'],
    });
    const individuaMove = MOVES_MAP.individua;
    expect(individuaMove).toBeDefined();

    controller.handlePlayerResolvePendingReactionById(
      prompt,
      'reaction_move',
      individuaMove,
    );

    expect(spies.patchLiveBattle).toHaveBeenCalledWith({ shieldActive: true });
    const payload = spies.resolveArenaPendingReactionById.mock.calls[0][0];
    expect(payload.choice).toBe('shield');
    expect(payload.reactionNegatedHit).toBe(false);
    expect(payload.reactionDamageReduction).toBe(3);
    expect(payload.summary).toBe('Individua (−3 danni)');
    expect(payload.logEntry?.text).toContain('effetti aggiuntivi');
  });

  it('resolves scudo-reale and telatrappola from moves.json as 3-damage shields without reactionNegatedHit: true', () => {
    for (const moveId of ['scudo-reale', 'telatrappola'] as const) {
      hookState.reset();
      const { controller, spies, prompt } = buildHarness({
        defenderMoves: ['azione', moveId],
      });
      const move = MOVES_MAP[moveId];
      expect(move).toBeDefined();
      expect(move.isShield).toBe(true);
      expect(move.shieldReduction).toBeUndefined();

      controller.handlePlayerResolvePendingReactionById(
        prompt,
        'reaction_move',
        move,
      );

      expect(spies.patchLiveBattle).toHaveBeenCalledWith({ shieldActive: true });
      const payload = spies.resolveArenaPendingReactionById.mock.calls[0][0];
      expect(payload.choice).toBe('shield');
      expect(payload.reactionNegatedHit).toBe(false);
      expect(payload.reactionDamageReduction).toBe(3);
      expect(payload.summary).toBe(`${move.nameIt} (−3 danni)`);
      expect(payload.logEntry?.text).not.toContain('effetti aggiuntivi');
    }
  });

  it('preserves custom shieldReduction of 1 for urtodimensionale without reactionNegatedHit: true', () => {
    const { controller, spies, prompt } = buildHarness({
      defenderMoves: ['azione', 'urtodimensionale'],
    });
    const move = MOVES_MAP.urtodimensionale;
    expect(move?.shieldReduction).toBe(1);

    controller.handlePlayerResolvePendingReactionById(
      prompt,
      'reaction_move',
      move,
    );

    expect(spies.patchLiveBattle).toHaveBeenCalledWith({ shieldActive: true });
    const payload = spies.resolveArenaPendingReactionById.mock.calls[0][0];
    expect(payload.choice).toBe('shield');
    expect(payload.reactionNegatedHit).toBe(false);
    expect(payload.reactionDamageReduction).toBe(1);
  });

  it('keeps reactionNegatedHit: true for successful dodge reactions', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.99);
    const { controller, spies, prompt } = buildHarness();

    controller.handlePlayerResolvePendingReactionById(prompt, 'dodge');

    expect(spies.resolveArenaPendingReactionById).toHaveBeenCalledTimes(1);
    const payload = spies.resolveArenaPendingReactionById.mock.calls[0][0];
    expect(payload.choice).toBe('dodge');
    expect(payload.reactionNegatedHit).toBe(true);
    expect(payload.reactionDamageReduction).toBe(0);
  });

  it('logs the soft additional-effects reminder in handleUseDefenderReactionMove for protect and individua only', () => {
    const { controller, spies } = buildHarness();

    const protectText = controller.handleUseDefenderReactionMove(MOVES_MAP.protect);
    expect(spies.patchLiveBattle).toHaveBeenCalledWith({ shieldActive: true });
    expect(protectText).toContain('Scudo −3 danni attivo!');
    expect(protectText).toContain('effetti aggiuntivi');

    const individuaText = controller.handleUseDefenderReactionMove(
      MOVES_MAP.individua,
    );
    expect(individuaText).toContain('Scudo −3 danni attivo!');
    expect(individuaText).toContain('effetti aggiuntivi');

    const kingShieldText = controller.handleUseDefenderReactionMove(
      MOVES_MAP['scudo-reale'],
    );
    expect(kingShieldText).toContain('Scudo −3 danni attivo!');
    expect(kingShieldText).not.toContain('effetti aggiuntivi');
  });
});
