import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { calculateDerivedStats } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import type {
  ArenaState,
  BattlefieldState,
  CombatLogEntry,
  PokemonInstance,
  PokemonSpecies,
  StatModifiers,
  TypeChart,
} from '../../types';
import { AdvancedOptionsDisclosure } from '../playerArena/ActionsMenuPanel';
import type { PlayerArenaViewProps } from '../playerArena/types';
import type { PlayerArenaCtx } from '../playerArena/usePlayerArenaController';
import { ArenaBattleHud } from './ArenaBattleHud';
import { CombatantCard } from './CombatantCard';
import type { MasterUiCtx } from './masterUiTypes';

function makeSpecies(
  id: string,
  nameIt: string,
  types: PokemonSpecies['types'],
): PokemonSpecies {
  return {
    id,
    dexNumber: id === 'pikachu' ? 25 : 1,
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

const mockGameData: GameData = {
  pokedex: [pikachuSpecies, bulbasaurSpecies],
  speciesMap: {
    pikachu: pikachuSpecies,
    bulbasaur: bulbasaurSpecies,
  },
  moves: [],
  movesMap: {},
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
  typeChart: {} as TypeChart,
} as unknown as GameData;

function makeBaseBattlefield(): BattlefieldState {
  return {
    terrain: 'none',
    attackerHazards: [],
    defenderHazards: [],
    attackerScreens: [],
    defenderScreens: [],
    battleFormat: '1v1',
    allySideIds: ['atk-1'],
    foeSideIds: ['def-1'],
  };
}

function makeBaseArena(combatLog: CombatLogEntry[] = []): ArenaState {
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
    combatLog,
    battlefield: makeBaseBattlefield(),
  };
}

function makeMasterCtx(combatLog: CombatLogEntry[] = []): MasterUiCtx {
  const atk = makePokemon('atk-1', 'pikachu', 'Pikachu');
  const def = makePokemon('def-1', 'bulbasaur', 'Bulbasaur', { isWild: true });
  const activeArena = makeBaseArena(combatLog);
  const attackerDerived = calculateDerivedStats(atk, pikachuSpecies, 'tabletop');
  const defenderDerived = calculateDerivedStats(def, bulbasaurSpecies, 'tabletop');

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
    activeBattlefield: activeArena.battlefield!,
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
    showCombatLogDrawer: false,
    setShowCombatLogDrawer: vi.fn(),
    combatantsById: new Map([
      ['atk-1', atk],
      ['def-1', def],
    ]),
    battleSides: {
      allySideIds: ['atk-1'],
      foeSideIds: ['def-1'],
    },
    activeRedirections: [],
    resolvedMoveTargets: [],
    attackerDerived,
    defenderDerived,
    inflictTargetSide: { attacker: 'burn1', defender: 'burn1' },
    setInflictTargetSide: vi.fn(),
    resolveAbilityNameIt: () => 'Statico',
    mutateCombatantPokemon: vi.fn(),
    logCombatEvent: vi.fn(),
    patchLiveBattle: vi.fn(),
    applyHeldBerryCheck: (pokemon: PokemonInstance) => ({
      pokemon,
      consumed: false,
      logText: '',
    }),
    handleSwitchCombatant: vi.fn(),
    handleAdjustTrackerActions: vi.fn(),
    incrementCombatantActions: vi.fn(),
    handleRemoveSlotFromSide: vi.fn(),
    handleSelectSlotAsAttacker: vi.fn(),
    handleToggleManualTarget: vi.fn(),
  } as unknown as MasterUiCtx;
}

describe('Mobile Arena layout overflow regressions', () => {
  it('contains latest combat log inside min-w-0 flex-1 overflow-hidden with break-words in ArenaBattleHud', () => {
    const longToken = 'PikachuSuperLungissimoSoprannomeSenzaSpazi1234567890';
    const ctx = makeMasterCtx([
      {
        id: 'log-1',
        round: 2,
        timestamp: '14:32',
        kind: 'attack',
        text: `${longToken} usa Fulmine su Bulbasaur infliggendo 4 danni!`,
      },
    ]);

    const html = renderToStaticMarkup(createElement(ArenaBattleHud, { ctx }));

    expect(html).toContain('aria-label="Ultimo evento e cronologia lotta"');
    expect(html).toContain('class="min-w-0 flex-1 overflow-hidden"');
    expect(html).toContain('class="break-words text-[var(--pr-text)]"');
    expect(html).not.toContain('class="truncate text-[var(--pr-text)]"');
    expect(html).toContain(longToken);
    expect(html).toContain('class="flex shrink-0 items-center gap-1.5"');
    expect(html).toContain('Cronologia &amp; Dadi (1)');
  });

  it('preserves empty combat log fallback in ArenaBattleHud', () => {
    const ctx = makeMasterCtx([]);
    const html = renderToStaticMarkup(createElement(ArenaBattleHud, { ctx }));

    expect(html).toContain('class="min-w-0 flex-1 overflow-hidden"');
    expect(html).toContain('Pronto alla lotta: seleziona una mossa in');
    expect(html).toContain('Cronologia &amp; Dadi (0)');
  });

  it('renders responsive 2-to-3 column modifier grid with min-w-0 cells and preserves stepper bounds in ActionsMenuPanel', () => {
    const attackerModifiers: StatModifiers = {
      strength: -6,
      special: 6,
      dexterity: 0,
      defense: 1,
      spDefense: -1,
      accuracy: 0,
    };
    const p = {
      activeWeather: 'none',
      holdBackHalf: false,
      shieldActive: false,
      extraDice: 0,
      attackerRefId: 'atk-1',
      defenderRefId: 'def-1',
      arena: {
        ...makeBaseArena(),
        attackerModifiers,
        defenderModifiers: {},
      },
      onWeather: vi.fn(),
      onPatchBattle: vi.fn(),
      onResetModifiers: vi.fn(),
      onActionNumber: vi.fn(),
      onModifier: vi.fn(),
    } as unknown as PlayerArenaViewProps;

    const ctx = {
      isLiveNonMaster: false,
      isRefOwnedByLocalPlayer: () => true,
      attackerSlotLabel: 'Pikachu',
      defenderSlotLabel: 'Bulbasaur',
    } as unknown as PlayerArenaCtx;

    const html = renderToStaticMarkup(
      createElement(AdvancedOptionsDisclosure, { p, ctx }),
    );

    expect(html).toContain('class="grid grid-cols-2 gap-1.5 sm:grid-cols-3"');
    expect(html).toContain(
      'class="pr-panel-inset flex min-w-0 flex-col items-center py-1"',
    );
    expect(html).not.toContain('class="grid grid-cols-3 gap-1.5"');
    // Boundary steppers stay disabled at -6 (Forza) and +6 (Speciale)
    expect(html).toMatch(/disabled=""[^>]*aria-label="Riduci For di Pikachu"/);
    expect(html).toMatch(/disabled=""[^>]*aria-label="Aumenta Spe di Pikachu"/);
  });

  it('renders responsive 2/3/6 column modifier grid with min-w-0 cells in CombatantCard', () => {
    const ctx = makeMasterCtx([]);
    const pkmn = ctx.attacker!;
    const derived = ctx.attackerDerived!;

    const html = renderToStaticMarkup(
      createElement(CombatantCard, {
        side: 'attacker',
        pkmn,
        combatantRefId: 'atk-1',
        ownerLabel: 'Ash',
        derived,
        initRoll: null,
        actionNumber: 1,
        modifiers: { strength: 2, defense: -1 },
        modifierChannels: {},
        ctx,
      }),
    );

    expect(html).toContain(
      'class="grid grid-cols-2 gap-1.5 sm:grid-cols-3 md:grid-cols-6"',
    );
    expect(html).toContain(
      'class="flex min-w-0 flex-col items-center rounded-lg border border-[var(--pr-border)] bg-[var(--pr-surface-inset)] px-1.5 py-1"',
    );
    expect(html).not.toContain('class="grid grid-cols-3 gap-1.5 sm:grid-cols-6"');
  });
});
