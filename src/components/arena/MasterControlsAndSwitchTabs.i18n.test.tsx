import { createElement, isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useSyncExternalStore: <T,>(
      subscribe: (onStoreChange: () => void) => () => void,
      getSnapshot: () => T,
    ) => actual.useSyncExternalStore(subscribe, getSnapshot, getSnapshot),
  };
});

import { calculateDerivedStats, createEmptyBattlefield } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import type {
  ArenaState,
  NpcTrainer,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';
import { MasterControlsTab } from './MasterControlsTab';
import { MasterSwitchTab } from './MasterSwitchTab';
import type { MasterControlsTabCtx, MasterSwitchTabCtx } from './masterUiTypes';

function makeSpecies(
  id: string,
  name: string,
  nameIt: string,
  types: PokemonSpecies['types'],
): PokemonSpecies {
  return {
    id,
    dexNumber: id === 'pikachu' ? 25 : id === 'bulbasaur' ? 1 : 4,
    name,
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
    rank: 'advanced',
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
    knownMoveIds: [],
    statuses: [],
    heldItem: undefined,
    isWild: false,
    ...overrides,
  } as unknown as PokemonInstance;
}

const pikachuSpecies = makeSpecies('pikachu', 'Pikachu', 'Pikachu', [
  'Electric',
]);
const bulbasaurSpecies = makeSpecies('bulbasaur', 'Bulbasaur', 'Bulbasaur', [
  'Grass',
]);
const charmanderSpecies = makeSpecies('charmander', 'Charmander', 'Charmander', [
  'Fire',
]);

const mockGameData: GameData = {
  pokedex: [pikachuSpecies, bulbasaurSpecies, charmanderSpecies],
  speciesMap: {
    pikachu: pikachuSpecies,
    bulbasaur: bulbasaurSpecies,
    charmander: charmanderSpecies,
  },
  moves: [],
  movesMap: {},
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
  typeChart: {} as TypeChart,
} as unknown as GameData;

function collectElements(
  node: ReactNode,
  predicate: (el: React.ReactElement<Record<string, unknown>>) => boolean,
  acc: Array<React.ReactElement<Record<string, unknown>>> = [],
): Array<React.ReactElement<Record<string, unknown>>> {
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, predicate, acc);
    return acc;
  }
  if (!isValidElement(node)) return acc;
  const el = node as React.ReactElement<Record<string, unknown>>;
  if (predicate(el)) acc.push(el);
  if (el.props && 'children' in el.props) {
    collectElements(el.props.children as ReactNode, predicate, acc);
  }
  return acc;
}

function makeControlsCtx(
  overrides: Partial<MasterControlsTabCtx> = {},
): MasterControlsTabCtx {
  const attacker = makePokemon('atk-1', 'pikachu', 'Pikachu');
  const defender = makePokemon('def-1', 'bulbasaur', 'Bulbasaur', {
    isWild: true,
  });
  const battlefield = {
    ...createEmptyBattlefield(),
    terrain: 'electric' as const,
    attackerTailwindRounds: 3,
    defenderTailwindRounds: 2,
    attackerScreens: ['reflect' as const],
    defenderScreens: ['light-screen' as const],
    attackerHazards: ['stealth-rock' as const],
    defenderHazards: ['spikes' as const],
    extraDefenderIds: ['def-2'],
    defenderCover: 'half' as const,
    envChallenge: 'fog-darkness' as const,
  };
  const arena: ArenaState = {
    battleStatus: 'active',
    round: 2,
    attackerId: 'atk-1',
    defenderId: 'def-1',
    attackerModifiers: {},
    defenderModifiers: {},
    attackerModifierChannels: {},
    defenderModifierChannels: {},
    modifiersByRefId: {},
    modifierChannelsByRefId: {},
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    combatLog: [],
    battlefield,
  };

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
    setArenaActionNumber: vi.fn(),
    setArenaModifier: vi.fn(),
    applyArenaMoveStatChange: vi.fn(),
    resetArenaModifiers: vi.fn(),
    setRoomActionNumber: vi.fn(),
    setRoomModifier: vi.fn(),
    applyRoomMoveStatChange: vi.fn(),
    resetRoomModifiers: vi.fn(),
    isLive: true,
    activeDefenseMode: 'tabletop',
    activeArena: arena,
    activeNpcRoster: [],
    roomCombatants: [],
    groupedLocalCombatants: [],
    groupedRoomCombatants: [],
    masterBattleOptions: {
      allowFreeTransformations: true,
      dynamaxSpotActive: false,
      hideMoveEffectiveness: false,
      freePokeballs: false,
    },
    activeBattlefield: battlefield,
    patchBattlefield: vi.fn(),
    patchMasterOptionsUnified: vi.fn(),
    attackerCombatant: {
      refId: 'atk-1',
      ownerId: 'p1',
      ownerName: 'Brock',
      isLocalOwner: false,
      pokemon: attacker,
    },
    defenderCombatant: {
      refId: 'def-1',
      ownerId: 'wild',
      ownerName: 'Wild',
      isLocalOwner: false,
      pokemon: defender,
    },
    attacker,
    defender,
    attackerRefId: 'atk-1',
    defenderRefId: 'def-1',
    attackerSpecies: pikachuSpecies,
    defenderSpecies: bulbasaurSpecies,
    effectiveAttackerActionNumber: 1,
    effectiveDefenderActionNumber: 1,
    effectiveAttackerInit: null,
    effectiveDefenderInit: null,
    terrainRoundsLeft: 4,
    screenRoundsLeft: {
      attacker: { reflect: 3 },
      defender: { 'light-screen': 2 },
    },
    attackerDerived: calculateDerivedStats(attacker, pikachuSpecies, 'tabletop'),
    defenderDerived: calculateDerivedStats(
      defender,
      bulbasaurSpecies,
      'tabletop',
    ),
    inflictTargetSide: { attacker: 'paralysis', defender: 'poison' },
    setInflictTargetSide: vi.fn(),
    logCombatEvent: vi.fn(),
    applyHeldBerryCheck: vi.fn((pokemon: PokemonInstance) => ({
      pokemon,
      logText: null,
    })),
    handleRollInit: vi.fn(),
    handleResetEncounterUnified: vi.fn(),
    ...overrides,
  } as unknown as MasterControlsTabCtx;
}

function makeSwitchCtx(
  overrides: Partial<MasterSwitchTabCtx> = {},
): MasterSwitchTabCtx {
  const npcMonAlive = makePokemon('npc-mon-1', 'charmander', 'Charmander', {
    rank: 'expert',
    currentHp: 5,
    statuses: [
      { id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 },
      { id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 },
      { id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 },
    ],
  });
  const npcMonKo = makePokemon('npc-mon-2', 'bulbasaur', 'Bulbasaur', {
    rank: 'rookie',
    currentHp: 0,
    statuses: [],
  });
  const wildMon = makePokemon('wild-1', 'pikachu', 'Pikachu', {
    rank: 'starter',
    currentHp: 7,
    isWild: true,
    statuses: [{ id: 'sleep', roundsElapsed: 0, treatmentSuccesses: 0 }],
  });
  const npc: NpcTrainer = {
    id: 'npc-1',
    name: 'Misty',
    rank: 'expert',
    team: [npcMonAlive, npcMonKo],
  } as unknown as NpcTrainer;

  return {
    swapArenaCombatants: vi.fn(),
    swapRoomCombatants: vi.fn(),
    isLive: false,
    activeNpcRoster: [npc],
    groupedRoomCombatants: [],
    groupedLocalCombatants: [
      {
        key: 'wild',
        label: 'Selvatici',
        items: [wildMon],
      },
    ],
    attackerRefId: 'atk-1',
    defenderRefId: 'def-1',
    setHitResolved: vi.fn(),
    setWillSpentForRoll: vi.fn(),
    setOverrideOutOfRange: vi.fn(),
    combatantsById: {
      'npc-mon-1': npcMonAlive,
      'npc-mon-2': npcMonKo,
      'wild-1': wildMon,
    },
    battleSides: {
      format: '2v2',
      allySideIds: ['atk-1'],
      foeSideIds: ['def-1'],
    },
    handleDeployNpcReplacement: vi.fn(),
    handleAddSlotToSide: vi.fn(),
    handleSwitchCombatant: vi.fn(),
    ...overrides,
  } as unknown as MasterSwitchTabCtx;
}

describe('MasterControlsTab and MasterSwitchTab i18n', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
  });

  describe('MasterControlsTab', () => {
    it('renders Italian copy, cover, and environmental challenge labels/effects when language is it', () => {
      setLanguage('it');
      const html = renderToStaticMarkup(
        createElement(MasterControlsTab, { ctx: makeControlsCtx() }),
      );

      expect(html).toContain('Override Rapidi Master');
      expect(html).toContain('Reset Arena');
      expect(html).toContain('Trasformazioni libere');
      expect(html).toContain('Campo, Barriere &amp; Trappole');
      expect(html).toContain('Ventoincoda Att. (3 Rnd)');
      expect(html).toContain('Ventoincoda Dif. (2 Rnd)');
      expect(html).toContain('Barriere sul Difensore');
      expect(html).toContain("Trappole d&#x27;Ingresso (Lato Attaccante)");
      expect(html).toContain('Riparo (Cover) &amp; Sfide Ambientali');
      expect(html).toContain('+1 bersagli');
      expect(html).toContain('Riparo Difensore');
      expect(html).toContain('Riparo 1/2 (+2 Dif)');
      expect(html).toContain('Sfida Ambientale (p. 95)');
      expect(html).toContain('Nebbia / Oscurità');
      expect(html).toContain(
        'Visibilità ridotta: tutte le Mosse hanno Bassa Precisione 1 (override Master disponibile).',
      );
    });

    it('renders English copy, cover, and environmental challenge labels/effects when language is en', () => {
      setLanguage('en');
      const html = renderToStaticMarkup(
        createElement(MasterControlsTab, { ctx: makeControlsCtx() }),
      );

      expect(html).toContain('Master Quick Overrides');
      expect(html).toContain('Reset Arena');
      expect(html).toContain('Free transformations');
      expect(html).toContain('Dynamax Spot active');
      expect(html).toContain('Hide move effectiveness');
      expect(html).toContain('Unlimited Poké Balls');
      expect(html).toContain('Terrain, Screens &amp; Hazards');
      expect(html).toContain('Atk Tailwind (3 Rnd)');
      expect(html).toContain('Def Tailwind (2 Rnd)');
      expect(html).toContain('Active Terrain');
      expect(html).toContain('Tailwind (+2 Dexterity)');
      expect(html).toContain('Screens on Defender');
      expect(html).toContain('Screens on Attacker');
      expect(html).toContain('Entry Hazards (Attacker Side)');
      expect(html).toContain('Apply Entry Hazards to Attacker');
      expect(html).toContain('Entry Hazards (Defender Side)');
      expect(html).toContain('Apply Entry Hazards to Defender');
      expect(html).toContain('Cover &amp; Environmental Challenges');
      expect(html).toContain('+1 targets');
      expect(html).toContain('Defender Cover');
      expect(html).toContain('1/2 Cover (+2 Def)');
      expect(html).toContain('Environmental Challenge (p. 95)');
      expect(html).toContain('Fog / Darkness');
      expect(html).toContain(
        'Reduced visibility: all Moves have Low Accuracy 1 (GM override available).',
      );

      // Zero unlocalized Italian strings from MasterControlsTab
      expect(html).not.toContain('Override Rapidi Master');
      expect(html).not.toContain('Riparo Difensore');
      expect(html).not.toContain('Riparo 1/2 (+2 Dif)');
      expect(html).not.toContain('Sfida Ambientale');
      expect(html).not.toContain('Nebbia / Oscurità');
      expect(html).not.toContain('Visibilità ridotta:');
      expect(html).not.toContain('Ventoincoda');
      expect(html).not.toContain('Barriere sul Difensore');
    });

    it('writes canonical CoverLevel and EnvChallengeId payloads to patchBattlefield and passes localized ownerLabel in EN mode', () => {
      setLanguage('en');
      const patchBattlefield = vi.fn();
      const ctx = makeControlsCtx({ patchBattlefield });
      let tree: ReactNode = null;
      const Inner = (
        MasterControlsTab as unknown as {
          type: (props: { ctx: MasterControlsTabCtx }) => ReactNode;
        }
      ).type;
      function CaptureControls() {
        tree = Inner({ ctx });
        return tree;
      }
      renderToStaticMarkup(createElement(CaptureControls));

      const cards = collectElements(
        tree,
        (el) => typeof el.props.ownerLabel === 'string',
      );
      expect(cards.map((c) => c.props.ownerLabel)).toEqual([
        "Brock's",
        'Wild',
      ]);

      const selects = collectElements(tree, (el) => el.type === 'select');

      const coverSelect = selects.find((el) => el.props.value === 'half');
      const envSelect = selects.find((el) => el.props.value === 'fog-darkness');
      expect(coverSelect).toBeDefined();
      expect(envSelect).toBeDefined();

      const onCoverChange = coverSelect!.props.onChange as (e: {
        target: { value: string };
      }) => void;
      onCoverChange({ target: { value: 'threeQuarters' } });
      expect(patchBattlefield).toHaveBeenCalledWith({
        defenderCover: 'threeQuarters',
      });

      const onEnvChange = envSelect!.props.onChange as (e: {
        target: { value: string };
      }) => void;
      onEnvChange({ target: { value: 'minefield' } });
      expect(patchBattlefield).toHaveBeenCalledWith({
        envChallenge: 'minefield',
      });
    });
  });

  describe('MasterSwitchTab', () => {
    it('renders Italian bench, rank, status, and 2v2/horde controls when language is it', () => {
      setLanguage('it');
      const html = renderToStaticMarkup(
        createElement(MasterSwitchTab, { ctx: makeSwitchCtx() }),
      );

      expect(html).toContain('Cambio Rapido &amp; Squadre Schierabili');
      expect(html).toContain('Scambia In azione ↔ Bersaglio');
      expect(html).toContain('🎭 Squadre Allenatori PNG (Subentro 1-clic)');
      expect(html).toContain('1/2 vivi');
      expect(html).toContain('5 PS');
      expect(html).toContain('Esperto');
      expect(html).toContain('Paralisi');
      expect(html).toContain('Bruciatura 1°');
      expect(html).toContain('Schiera (KO)');
      expect(html).toContain('+ Alleato');
      expect(html).toContain('+ Avversario');
      expect(html).toContain('🌿 Selvatici');
      expect(html).toContain('Sonno');
    });

    it('renders English bench, rank, status, and 2v2/horde controls when language is en', () => {
      setLanguage('en');
      const html = renderToStaticMarkup(
        createElement(MasterSwitchTab, { ctx: makeSwitchCtx() }),
      );

      expect(html).toContain('Quick Switch &amp; Deployable Teams');
      expect(html).toContain('Swap Acting ↔ Target');
      expect(html).toContain('🎭 NPC Trainer Teams (1-click Switch-in)');
      expect(html).toContain('1/2 alive');
      expect(html).toContain('5 HP');
      expect(html).toContain('Expert');
      expect(html).toContain('Rookie');
      expect(html).toContain('Paralysis');
      expect(html).toContain('Burn 1');
      expect(html).toContain('title="Paralysis, Burn 1, Poison"');
      expect(html).toContain('🎯 Acting');
      expect(html).toContain('Deploy (KO)');
      expect(html).toContain('⊕ Target');
      expect(html).toContain('+ Ally');
      expect(html).toContain('+ Foe');
      expect(html).toContain('aria-label="Add Charmander as Ally"');
      expect(html).toContain('aria-label="Add Charmander as Foe"');
      expect(html).toContain('🌿 Wild Pokémon');
      expect(html).toContain('7 HP');
      expect(html).toContain('Sleep');

      // Zero unlocalized Italian strings from MasterSwitchTab
      expect(html).not.toContain('Cambio Rapido');
      expect(html).not.toContain('Squadre Allenatori PNG');
      expect(html).not.toContain('1/2 vivi');
      expect(html).not.toContain('5 PS');
      expect(html).not.toContain('7 PS');
      expect(html).not.toContain('Esperto');
      expect(html).not.toContain('Paralisi');
      expect(html).not.toContain('Schiera (KO)');
      expect(html).not.toContain('+ Alleato');
      expect(html).not.toContain('+ Avversario');
      expect(html).not.toContain('🌿 Selvatici');
    });

    it('invokes canonical side and refId payloads in EN mode', () => {
      setLanguage('en');
      const handleAddSlotToSide = vi.fn();
      const handleSwitchCombatant = vi.fn();
      const ctx = makeSwitchCtx({
        handleAddSlotToSide,
        handleSwitchCombatant,
      });
      let tree: ReactNode = null;
      const Inner = (
        MasterSwitchTab as unknown as {
          type: (props: { ctx: MasterSwitchTabCtx }) => ReactNode;
        }
      ).type;
      function CaptureSwitch() {
        tree = Inner({ ctx });
        return tree;
      }
      renderToStaticMarkup(createElement(CaptureSwitch));
      const buttons = collectElements(tree, (el) => el.type === 'button');

      const addAllyBtn = buttons.find(
        (el) => el.props['aria-label'] === 'Add Pikachu as Ally',
      );
      const addFoeBtn = buttons.find(
        (el) => el.props['aria-label'] === 'Add Pikachu as Foe',
      );
      expect(addAllyBtn).toBeDefined();
      expect(addFoeBtn).toBeDefined();

      (addAllyBtn!.props.onClick as () => void)();
      expect(handleAddSlotToSide).toHaveBeenCalledWith('ally', 'wild-1');

      (addFoeBtn!.props.onClick as () => void)();
      expect(handleAddSlotToSide).toHaveBeenCalledWith('foe', 'wild-1');
    });
  });
});
