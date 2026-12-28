import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  STATUS_LABELS_IT,
  calculateDerivedStats,
  inflictStatus,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import type {
  ArenaState,
  BattlefieldState,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';

const updateRoomFieldsTransactionMock = vi.fn<
  (roomCode: string, fields: Record<string, unknown>) => Promise<void>
>(async () => undefined);

vi.mock('../../services/roomService', () => ({
  updateRoomFieldsTransaction: (
    roomCode: string,
    fields: Record<string, unknown>,
  ) => updateRoomFieldsTransactionMock(roomCode, fields),
}));

import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import { ArenaBattleHud } from './ArenaBattleHud';
import { CombatantCard } from './CombatantCard';
import { CombatantQuickEditSheet } from './CombatantQuickEditSheet';
import { quickEditHelpers } from './combatantQuickEditHelpers';
import type { MasterUiCtx } from './masterUiTypes';

function makeSpecies(
  id: string,
  nameIt: string,
  types: PokemonSpecies['types'],
): PokemonSpecies {
  return {
    id,
    dexNumber: id === 'pikachu' ? 25 : id === 'charmander' ? 4 : 1,
    name: nameIt,
    nameIt,
    types,
    baseHp: 4,
    attributes: {
      strength: { min: 2, max: 5 },
      dexterity: { min: 3, max: 6 },
      vitality: { min: 2, max: 5 },
      special: { min: 2, max: 5 },
      insight: { min: 2, max: 5 },
    },
    abilities: ['static'],
    hiddenAbility: null,
    recommendedRank: 'starter',
    heightMeters: 0.6,
    weightKg: 8.5,
    evolutions: [],
    learnset: [],
  } as unknown as PokemonSpecies;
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
      nature: 1,
      stealth: 1,
    },
    social: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    currentHp: 6,
    currentWill: 4,
    happiness: 2,
    loyalty: 2,
    battlesWon: 0,
    abilityId: 'static',
    nature: 'Modesta',
    moves: [],
    statuses: [],
    heldItem: undefined,
    isWild: false,
    ...overrides,
  } as unknown as PokemonInstance;
}

const pikachuSpecies = makeSpecies('pikachu', 'Pikachu', ['Electric']);
const bulbasaurSpecies = makeSpecies('bulbasaur', 'Bulbasaur', ['Grass']);
const charmanderSpecies = makeSpecies('charmander', 'Charmander', ['Fire']);
const zubatSpecies = makeSpecies('zubat', 'Zubat', ['Poison', 'Flying']);

const mockGameData: GameData = {
  pokedex: [pikachuSpecies, bulbasaurSpecies, charmanderSpecies, zubatSpecies],
  speciesMap: {
    pikachu: pikachuSpecies,
    bulbasaur: bulbasaurSpecies,
    charmander: charmanderSpecies,
    zubat: zubatSpecies,
  },
  moves: [],
  movesMap: {},
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
  typeChart: {} as TypeChart,
} as unknown as GameData;

function makeBaseBattlefield(
  overrides: Partial<BattlefieldState> = {},
): BattlefieldState {
  return {
    terrain: 'none',
    attackerHazards: [],
    defenderHazards: [],
    attackerScreens: [],
    defenderScreens: [],
    battleFormat: '1v1',
    allySideIds: ['atk-1'],
    foeSideIds: ['def-1'],
    ...overrides,
  };
}

function makeBaseArena(overrides: Partial<ArenaState> = {}): ArenaState {
  return {
    battleStatus: 'active',
    round: 1,
    attackerId: 'atk-1',
    defenderId: 'def-1',
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: {},
    defenderModifiers: {},
    attackerModifierChannels: {},
    defenderModifierChannels: {},
    modifiersByRefId: {},
    modifierChannelsByRefId: {},
    combatLog: [],
    battlefield: makeBaseBattlefield(),
    ...overrides,
  };
}

function makeMockCtx(overrides: Partial<MasterUiCtx> = {}): MasterUiCtx {
  const atk = makePokemon('atk-1', 'pikachu', 'Pikachu');
  const def = makePokemon('def-1', 'bulbasaur', 'Bulbasaur', { isWild: true });
  const activeArena = overrides.activeArena ?? makeBaseArena();
  const activeBattlefield =
    overrides.activeBattlefield ??
    activeArena.battlefield ??
    makeBaseBattlefield();

  return {
    data: mockGameData,
    trainer: {
      name: 'Ash',
      rank: 'starter',
      money: 1500,
      badges: 0,
      inventory: {},
      megaCharges: 0,
    },
    swapArenaCombatants: vi.fn(),
    setArenaActionNumber: vi.fn(),
    setArenaModifier: vi.fn(),
    applyArenaMoveStatChange: vi.fn(),
    resetArenaModifiers: vi.fn(),
    clearCombatLog: vi.fn(),
    updateTrainer: vi.fn(),
    addCaughtOrObtainedPokemon: vi.fn(),
    removeWildPokemon: vi.fn(),
    roomPlayerId: null,
    swapRoomCombatants: vi.fn(),
    setRoomActionNumber: vi.fn(),
    setRoomModifier: vi.fn(async () => undefined),
    applyRoomMoveStatChange: vi.fn(),
    resetRoomModifiers: vi.fn(async () => undefined),
    clearRoomLog: vi.fn(),
    addRoomCaughtPokemon: vi.fn(),
    removeRoomWild: vi.fn(),
    isLive: false,
    activeDefenseMode: 'tabletop',
    activeWeather: 'none',
    activeSceneClock: { day: 1, phase: 'morning' },
    activeArena,
    masterBattleOptions: {
      allowFreeTransformations: false,
      dynamaxSpotActive: false,
      hideMoveEffectiveness: false,
      freePokeballs: false,
    },
    activeBattlefield,
    patchBattlefield: vi.fn(),
    patchMasterOptionsUnified: vi.fn(),
    masterArenaTab: 'fight',
    setMasterArenaTab: vi.fn(),
    activeNpcRoster: [],
    roomCombatants: [],
    groupedRoomCombatants: [],
    allLocalCombatants: [atk, def],
    groupedLocalCombatants: [],
    attackerCombatant: null,
    defenderCombatant: null,
    attacker: atk,
    defender: def,
    attackerRefId: 'atk-1',
    defenderRefId: 'def-1',
    attackerSpecies: pikachuSpecies,
    defenderSpecies: bulbasaurSpecies,
    activeTurnTracker: {
      active: false,
      round: 1,
      entries: [],
      activeTurnRefId: null,
      trickRoom: false,
    },
    isTrackerAutoCounting: false,
    sortedTurnEntries: [],
    activeTurnEntry: null,
    attackerTurnEntry: null,
    pendingEntryAbilities: [],
    victoryFormOverrides: null,
    setVictoryFormOverrides: vi.fn(),
    setLastCapturedWildInfo: vi.fn(),
    activeNpcTrainer: null,
    koNpcPrompt: null,
    roomPlayersList: [],
    defaultVictoryPlayerIds: [],
    victoryCandidate: null,
    dismissedVictoryKey: null,
    setDismissedVictoryKey: vi.fn(),
    combatDisobedienceInfo: null,
    effectiveAttackerActionNumber: 1,
    effectiveDefenderActionNumber: 1,
    canAdvanceCurrentTurn: false,
    showCombatLogDrawer: false,
    setShowCombatLogDrawer: vi.fn(),
    combatantsById: { 'atk-1': atk, 'def-1': def },
    battleSides: {
      format: '1v1',
      allySideIds: ['atk-1'],
      foeSideIds: ['def-1'],
      allActiveIds: ['atk-1', 'def-1'],
    },
    activeRedirections: [],
    resolvedMoveTargets: null,
    attackerDerived: calculateDerivedStats(atk, pikachuSpecies, 'tabletop'),
    defenderDerived: calculateDerivedStats(def, bulbasaurSpecies, 'tabletop'),
    mutateCombatantPokemon: vi.fn(),
    logCombatEvent: vi.fn(),
    patchLiveBattle: vi.fn(),
    applyHeldBerryCheck: vi.fn((pokemon) => ({ pokemon, logText: null })),
    handleRemoveSlotFromSide: vi.fn(),
    handleSelectSlotAsAttacker: vi.fn(),
    handleToggleManualTarget: vi.fn(),
    handleSwitchCombatant: vi.fn(),
    handleAdjustTrackerActions: vi.fn(),
    incrementCombatantActions: vi.fn(),
    inflictTargetSide: { attacker: 'burn1', defender: 'burn1' },
    setInflictTargetSide: vi.fn(),
    resolveAbilityNameIt: (id: string) => id,
    ...overrides,
  } as unknown as MasterUiCtx;
}

describe('CombatantQuickEditSheet and ArenaBattleHud quick-edit integration', () => {
  beforeEach(() => {
    updateRoomFieldsTransactionMock.mockClear();
    useGameStore.getState().resetLocalSession();
    useRoomStore.setState({
      roomCode: null,
      role: 'master',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders quick-edit trigger buttons and active non-zero stat-stage chips on 1v1 HUD cards with zero open dialog clutter', () => {
    const arena = makeBaseArena({
      attackerModifiers: { strength: 2, defense: 0, accuracy: -1 },
      defenderModifiers: { spDefense: -2 },
    });
    const ctx = makeMockCtx({ activeArena: arena });

    const html = renderToStaticMarkup(<ArenaBattleHud ctx={ctx} />);

    expect(html).toContain('aria-label="Modifica rapida Pikachu"');
    expect(html).toContain('aria-label="Modifica rapida Bulbasaur"');
    expect(html).toContain('FOR +2');
    expect(html).toContain('PREC -1');
    expect(html).toContain('DIF.S -2');
    expect(html).not.toContain('DIF 0');
    expect(html).not.toContain('role="dialog"');
  });

  it('renders quick-edit triggers and stat-stage chips on every 2v2 and Horde combatant card', () => {
    const atk1 = makePokemon('atk-1', 'pikachu', 'Pikachu');
    const atk2 = makePokemon('atk-2', 'charmander', 'Charmander');
    const foe1 = makePokemon('def-1', 'bulbasaur', 'Bulbasaur', {
      isWild: true,
    });
    const foe2 = makePokemon('def-2', 'zubat', 'Zubat Alpha', { isWild: true });
    const foe3 = makePokemon('def-3', 'zubat', 'Zubat Beta', { isWild: true });

    const battlefield = makeBaseBattlefield({
      battleFormat: 'horde',
      allySideIds: ['atk-1', 'atk-2'],
      foeSideIds: ['def-1', 'def-2', 'def-3'],
    });
    const arena = makeBaseArena({
      battlefield,
      attackerModifiers: { special: 1 },
      modifiersByRefId: {
        'atk-2': { dexterity: 2 },
        'def-2': { defense: -2 },
      },
    });

    const ctx = makeMockCtx({
      activeArena: arena,
      activeBattlefield: battlefield,
      combatantsById: {
        'atk-1': atk1,
        'atk-2': atk2,
        'def-1': foe1,
        'def-2': foe2,
        'def-3': foe3,
      },
      battleSides: {
        format: 'horde',
        allySideIds: ['atk-1', 'atk-2'],
        foeSideIds: ['def-1', 'def-2', 'def-3'],
        allActiveIds: ['atk-1', 'atk-2', 'def-1', 'def-2', 'def-3'],
      },
    });

    const html = renderToStaticMarkup(<ArenaBattleHud ctx={ctx} />);

    expect(html).toContain('aria-label="Modifica rapida Pikachu"');
    expect(html).toContain('aria-label="Modifica rapida Charmander"');
    expect(html).toContain('aria-label="Modifica rapida Bulbasaur"');
    expect(html).toContain('aria-label="Modifica rapida Zubat Alpha"');
    expect(html).toContain('aria-label="Modifica rapida Zubat Beta"');
    expect(html).toContain('SPE +1');
    expect(html).toContain('DES +2');
    expect(html).toContain('DIF -2');
  });

  it('renders nothing when CombatantQuickEditSheet is closed and renders full controls when open', () => {
    const burnedMon = makePokemon('def-2', 'bulbasaur', 'Bulbasaur Extra', {
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
      flinched: true,
    });
    const arena = makeBaseArena({
      modifiersByRefId: {
        'def-2': { defense: -1, strength: 2 },
      },
    });
    const ctx = makeMockCtx({
      activeArena: arena,
      combatantsById: {
        'atk-1': makePokemon('atk-1', 'pikachu', 'Pikachu'),
        'def-1': makePokemon('def-1', 'bulbasaur', 'Bulbasaur'),
        'def-2': burnedMon,
      },
    });

    const closedHtml = renderToStaticMarkup(
      <CombatantQuickEditSheet refId={null} onClose={vi.fn()} ctx={ctx} />,
    );
    expect(closedHtml).toBe('');

    const openHtml = renderToStaticMarkup(
      <CombatantQuickEditSheet refId="def-2" onClose={vi.fn()} ctx={ctx} />,
    );
    expect(openHtml).toContain('role="dialog"');
    expect(openHtml).toContain('Bulbasaur Extra');
    expect(openHtml).toContain('−5');
    expect(openHtml).toContain('−3');
    expect(openHtml).toContain('−1');
    expect(openHtml).toContain('+1');
    expect(openHtml).toContain('+3');
    expect(openHtml).toContain('+5');
    expect(openHtml).toContain('type="number"');
    expect(openHtml).toContain('Cura');
    expect(openHtml).toContain('KO');
    expect(openHtml).toContain('Riduci PV di 1');
    expect(openHtml).toContain('Aumenta PV di 1');
    expect(openHtml).toContain('Tira');
    for (const statusId of [
      'burn1',
      'burn2',
      'burn3',
      'paralysis',
      'poison',
      'badlyPoisoned',
      'sleep',
      'frozen',
      'confusion',
      'infatuation',
    ] as const) {
      expect(openHtml).toContain(STATUS_LABELS_IT[statusId]);
    }
    expect(openHtml).toContain('Tentennamento');
    expect(openHtml).toContain('FOR');
    expect(openHtml).toContain('DIF');
    expect(openHtml).toContain('SPE');
    expect(openHtml).toContain('DIF.S');
    expect(openHtml).toContain('DES');
    expect(openHtml).toContain('PREC');
    expect(openHtml).toContain('Azzera');
  });

  it('updates secondary combatant modifiersByRefId without altering attackerRefId, defenderRefId, or primary slot modifiers', () => {
    useGameStore.setState((state) => ({
      arena: {
        ...state.arena,
        attackerId: 'atk-1',
        defenderId: 'def-1',
        attackerModifiers: { strength: 1 },
        defenderModifiers: { defense: -1 },
        modifiersByRefId: {
          'atk-1': { strength: 1 },
          'def-1': { defense: -1 },
        },
        modifierChannelsByRefId: {},
      },
    }));

    const ctx = makeMockCtx({
      activeArena: useGameStore.getState().arena,
      attackerRefId: 'atk-1',
      defenderRefId: 'def-1',
    });

    const { clamped } = quickEditHelpers.updateCombatantStatStage({
      refId: 'foe-secondary',
      key: 'defense',
      nextValue: -5, // should clamp to -3
      ctx,
    });

    expect(clamped).toBe(-3);
    const updatedArena = useGameStore.getState().arena;
    expect(updatedArena.attackerId).toBe('atk-1');
    expect(updatedArena.defenderId).toBe('def-1');
    expect(updatedArena.attackerModifiers).toEqual({ strength: 1 });
    expect(updatedArena.defenderModifiers).toEqual({ defense: -1 });
    expect(updatedArena.modifiersByRefId?.['foe-secondary']).toEqual({
      defense: -3,
    });
    expect(updatedArena.modifierChannelsByRefId?.['foe-secondary']?.defense).toEqual({
      buff: 0,
      debuff: 3,
    });
    expect(ctx.setArenaModifier).not.toHaveBeenCalled();

    quickEditHelpers.resetCombatantStatStages({
      refId: 'foe-secondary',
      ctx: makeMockCtx({ activeArena: updatedArena }),
    });
    expect(useGameStore.getState().arena.modifiersByRefId?.['foe-secondary']).toEqual({});
    expect(useGameStore.getState().arena.attackerModifiers).toEqual({ strength: 1 });
  });

  it('synchronizes primary attacker and defender modifiers in both offline store and live Firestore rooms', async () => {
    // Offline mode: primary attacker
    useGameStore.setState((state) => ({
      arena: {
        ...state.arena,
        attackerId: 'atk-1',
        defenderId: 'def-1',
        attackerModifiers: {},
        defenderModifiers: {},
        modifiersByRefId: {},
        modifierChannelsByRefId: {},
      },
    }));

    const offlineCtx = makeMockCtx({
      isLive: false,
      activeArena: useGameStore.getState().arena,
      attackerRefId: 'atk-1',
      defenderRefId: 'def-1',
    });

    quickEditHelpers.updateCombatantStatStage({
      refId: 'atk-1',
      key: 'special',
      nextValue: 2,
      ctx: offlineCtx,
    });

    expect(offlineCtx.setArenaModifier).toHaveBeenCalledWith(
      'attacker',
      'special',
      2,
    );
    const afterOffline = useGameStore.getState().arena;
    expect(afterOffline.attackerModifiers).toEqual({ special: 2 });
    expect(afterOffline.modifiersByRefId?.['atk-1']).toEqual({ special: 2 });
    expect(afterOffline.modifierChannelsByRefId?.['atk-1']?.special).toEqual({
      buff: 2,
      debuff: 0,
    });

    // Live Firestore room mode: primary defender
    useRoomStore.setState({
      roomCode: 'ROOM42',
      role: 'master',
    });
    const liveCtx = makeMockCtx({
      isLive: true,
      activeArena: makeBaseArena({
        attackerId: 'atk-1',
        defenderId: 'def-1',
        modifiersByRefId: { 'atk-1': { special: 2 } },
      }),
      attackerRefId: 'atk-1',
      defenderRefId: 'def-1',
    });

    quickEditHelpers.updateCombatantStatStage({
      refId: 'def-1',
      key: 'defense',
      nextValue: -2,
      ctx: liveCtx,
    });

    expect(liveCtx.setRoomModifier).toHaveBeenCalledWith(
      'defender',
      'defense',
      -2,
    );
    await vi.waitFor(() => {
      expect(updateRoomFieldsTransactionMock).toHaveBeenCalledWith(
        'ROOM42',
        expect.objectContaining({
          'arena.modifiersByRefId': expect.objectContaining({
            'def-1': { defense: -2 },
          }),
          'arena.modifierChannelsByRefId': expect.objectContaining({
            'def-1': { defense: { buff: 0, debuff: 2 } },
          }),
        }),
      );
    });
  });

  it('respects Corebook v3.0 ITA status immunities by default and allows one-tap Master force override', () => {
    const charmander = makePokemon('fire-1', 'charmander', 'Charmander');
    const blocked = inflictStatus(charmander, charmanderSpecies, 'burn1');
    expect(blocked.applied).toBe(false);
    expect(blocked.blockedReason).toBeTruthy();

    const forced = inflictStatus(charmander, charmanderSpecies, 'burn1', {
      masterOverride: true,
    });
    expect(forced.applied).toBe(true);
    expect(forced.appliedId).toBe('burn1');
    expect(forced.updatedPokemon.statuses.some((s) => s.id === 'burn1')).toBe(
      true,
    );
  });

  it('renders multi-step HP controls, numeric PS input, KO, and PV steppers inside CombatantCard on Tab 4', () => {
    const atk = makePokemon('atk-1', 'pikachu', 'Pikachu');
    const ctx = makeMockCtx();
    const html = renderToStaticMarkup(
      <CombatantCard
        side="attacker"
        pkmn={atk}
        combatantRefId="atk-1"
        ownerLabel="Tua Squadra"
        derived={calculateDerivedStats(atk, pikachuSpecies, 'tabletop')}
        initRoll={null}
        actionNumber={1}
        modifiers={{}}
        modifierChannels={{}}
        ctx={ctx}
      />,
    );

    expect(html).toContain('−5');
    expect(html).toContain('−3');
    expect(html).toContain('−1');
    expect(html).toContain('+1');
    expect(html).toContain('+3');
    expect(html).toContain('+5');
    expect(html).toContain('id="card-hp-input-attacker"');
    expect(html).toContain('Cura');
    expect(html).toContain('KO');
    expect(html).toContain('Riduci PV di 1');
    expect(html).toContain('Aumenta PV di 1');
  });
});
