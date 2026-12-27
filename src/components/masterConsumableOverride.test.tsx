import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useGameStore')>();
  const bound = Object.assign(
    <T,>(
      selector?: (state: ReturnType<typeof actual.useGameStore.getState>) => T,
    ) => {
      const state = actual.useGameStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useGameStore,
  );
  return { ...actual, useGameStore: bound };
});

import {
  calculateDerivedStats,
  createEmptyBattlefield,
  normalizeTrainer,
} from '../engine';
import type { GameData } from '../hooks/useGameData';
import { makeTestPokemon } from '../services/firestoreTestHarness';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  ItemData,
  MasterItemOrRestRequest,
  PokemonInstance,
  PokemonSpecies,
} from '../types';
import { CombatantCard } from './arena/CombatantCard';
import { MasterActionsTab } from './arena/MasterActionsTab';
import type {
  CombatantCardCtx,
  MasterActionsTabCtx,
} from './arena/masterUiTypes';
import { MasterItemRestDialog } from './MasterItemRestDialog';
import { ShopBagDialog } from './ShopBagDialog';

const SPECIES_CHARIZARD: PokemonSpecies = {
  id: 'charizard',
  dexNumber: 6,
  name: 'Charizard',
  types: ['Fire', 'Flying'],
  baseHp: 6,
  attributes: {
    strength: { min: 2, max: 5 },
    dexterity: { min: 2, max: 5 },
    vitality: { min: 2, max: 5 },
    special: { min: 2, max: 5 },
    insight: { min: 2, max: 5 },
  },
  abilities: ['blaze'],
  suggestedRank: 'standard',
  evolutiveStage: 'Final',
  descriptionIt: 'Pokémon Fiamma.',
  heightM: 1.7,
  weightKg: 90.5,
  evolutionInfoIt: 'Stadio finale.',
  learnset: [],
};

const ITEMS: ItemData[] = [
  {
    id: 'superpozione',
    nameIt: 'Superpozione',
    category: 'healing',
    price: 700,
    effectIt: 'Cura fino a 4 PS.',
    healHp: 4,
    inBattleUsable: true,
  },
  {
    id: 'acqua-fresca',
    nameIt: 'Acqua Fresca',
    category: 'drink',
    price: 200,
    effectIt: 'Bevanda energetica, +1 PS.',
    healHp: 1,
    inBattleUsable: true,
  },
];

const MOCK_DATA = {
  pokedex: [SPECIES_CHARIZARD],
  speciesMap: { charizard: SPECIES_CHARIZARD },
  moves: [],
  movesMap: {},
  abilities: [{ id: 'blaze', nameIt: 'Aiutofuoco', effectIt: 'Potenzia Fuoco.' }],
  abilitiesMap: {
    blaze: { id: 'blaze', nameIt: 'Aiutofuoco', effectIt: 'Potenzia Fuoco.' },
  },
  items: ITEMS,
  itemsMap: Object.fromEntries(ITEMS.map((i) => [i.id, i])),
  natures: [],
  naturesMap: {},
} as unknown as GameData;

function makePokemon(overrides?: Partial<PokemonInstance>): PokemonInstance {
  return makeTestPokemon('pk-charizard', 'Charizard', {
    speciesId: 'charizard',
    rank: 'standard',
    nature: 'Audace',
    abilityId: 'blaze',
    happiness: 3,
    loyalty: 3,
    currentHp: 4,
    currentWill: 5,
    statuses: [],
    attributes: {
      strength: 3,
      dexterity: 3,
      vitality: 3,
      special: 3,
      insight: 3,
    },
    ...overrides,
  });
}

const ITEM_REQUEST: MasterItemOrRestRequest = {
  id: 'req-1',
  kind: 'item_or_rest',
  targetPlayerIds: ['plr_local'],
  subject: 'pokemon',
  action: 'heal',
  itemId: 'superpozione',
  reason: 'Cura di emergenza',
  createdAt: 1700000000000,
  completedBy: [],
};

describe('Master consumable override UI toggles', () => {
  beforeEach(() => {
    useGameStore.setState({
      uiRole: 'master',
      trainer: normalizeTrainer({
        name: 'Red',
        inventory: { superpozione: 3, 'acqua-fresca': 2 },
      }),
      team: [makePokemon({ healLockedUntilNextDay: true })],
      selectedTeamId: 'pk-charizard',
      defenseMode: 'videogame',
    });
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      roomDoc: null,
      playerId: 'plr_local',
    });
  });

  it('renders generalized consumable override checkbox in ShopBagDialog only for Masters and unchecked by default', () => {
    const masterHtml = renderToStaticMarkup(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'bag',
      }),
    );
    expect(masterHtml).toContain('Override Master (ignora limiti consumabili)');
    expect(masterHtml).not.toContain('Override Master (ignora limite Vitamine)');
    expect(masterHtml).not.toMatch(/type="checkbox"[^>]*checked=""/);

    useGameStore.setState({ uiRole: 'player' });
    const playerHtml = renderToStaticMarkup(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'bag',
      }),
    );
    expect(playerHtml).not.toContain(
      'Override Master (ignora limiti consumabili)',
    );
  });

  it('renders override checkbox in MasterItemRestDialog for Masters and hides it for non-Masters', () => {
    const offlineMasterHtml = renderToStaticMarkup(
      createElement(MasterItemRestDialog, {
        open: true,
        request: ITEM_REQUEST,
        data: MOCK_DATA,
        isLive: false,
        isRoomMaster: false,
        activeDefenseMode: 'videogame',
        onClose: () => {},
        onComplete: () => {},
      }),
    );
    expect(offlineMasterHtml).toContain(
      'Override Master (ignora limiti consumabili)',
    );

    const liveMasterHtml = renderToStaticMarkup(
      createElement(MasterItemRestDialog, {
        open: true,
        request: ITEM_REQUEST,
        data: MOCK_DATA,
        isLive: true,
        isRoomMaster: true,
        activeDefenseMode: 'videogame',
        onClose: () => {},
        onComplete: () => {},
      }),
    );
    expect(liveMasterHtml).toContain(
      'Override Master (ignora limiti consumabili)',
    );

    useGameStore.setState({ uiRole: 'player' });
    const offlinePlayerHtml = renderToStaticMarkup(
      createElement(MasterItemRestDialog, {
        open: true,
        request: ITEM_REQUEST,
        data: MOCK_DATA,
        isLive: false,
        isRoomMaster: false,
        activeDefenseMode: 'videogame',
        onClose: () => {},
        onComplete: () => {},
      }),
    );
    expect(offlinePlayerHtml).not.toContain(
      'Override Master (ignora limiti consumabili)',
    );

    const livePlayerHtml = renderToStaticMarkup(
      createElement(MasterItemRestDialog, {
        open: true,
        request: ITEM_REQUEST,
        data: MOCK_DATA,
        isLive: true,
        isRoomMaster: false,
        activeDefenseMode: 'videogame',
        onClose: () => {},
        onComplete: () => {},
      }),
    );
    expect(livePlayerHtml).not.toContain(
      'Override Master (ignora limiti consumabili)',
    );
  });

  it('renders compact battle bag Master override toggle in MasterActionsTab and CombatantCard', () => {
    const pkmn = makePokemon({ battleHpHealedThisRound: 2 });
    const derived = calculateDerivedStats(pkmn, SPECIES_CHARIZARD, 'videogame');
    const trainer = normalizeTrainer({
      name: 'Red',
      inventory: { superpozione: 2 },
    });

    const cardCtx = {
      data: MOCK_DATA,
      trainer,
      normalizedTrainer: trainer,
      setArenaActionNumber: () => {},
      setArenaModifier: () => {},
      resetArenaModifiers: () => {},
      setRoomActionNumber: () => {},
      setRoomModifier: () => {},
      resetRoomModifiers: () => {},
      isLive: false,
      activeDefenseMode: 'core',
      activeArena: {
        round: 1,
        attackerRefId: 'pk-charizard',
        defenderRefId: null,
        attackerActionNumber: 1,
        defenderActionNumber: 1,
        attackerModifiers: {},
        defenderModifiers: {},
        attackerModifierChannels: {},
        defenderModifierChannels: {},
        attackerInit: null,
        defenderInit: null,
        selectedMoveId: null,
        combatLog: [],
        battlefield: createEmptyBattlefield(),
      },
      activeBattlefield: createEmptyBattlefield(),
      activeNpcRoster: [],
      npcByPokemonId: new Map(),
      roomCombatants: [],
      roomCombatantByRefId: new Map(),
      groupedRoomCombatants: [],
      groupedLocalCombatants: [],
      attackerRefId: 'pk-charizard',
      defenderRefId: null,
      activeTurnTracker: {
        activeTurnRefId: 'pk-charizard',
        actionsUsedByRefId: {},
        autoCount: false,
        manualOrder: [],
      },
      isTrackerAutoCounting: false,
      inflictTargetSide: { attacker: 'burn', defender: 'burn' },
      setInflictTargetSide: () => {},
      resolveAbilityNameIt: (id: string) => id,
      mutateCombatantPokemon: () => {},
      logCombatEvent: () => {},
      patchLiveBattle: () => {},
      applyHeldBerryCheck: (p: PokemonInstance) => ({
        pokemon: p,
        logText: null,
      }),
      handleSwitchCombatant: () => {},
      handleAdjustTrackerActions: () => {},
      incrementCombatantActions: () => {},
    } as unknown as CombatantCardCtx;

    const cardHtml = renderToStaticMarkup(
      createElement(CombatantCard, {
        side: 'attacker',
        pkmn,
        combatantRefId: 'pk-charizard',
        ownerLabel: 'Red',
        derived,
        initRoll: null,
        actionNumber: 1,
        modifiers: {},
        modifierChannels: {},
        ctx: cardCtx,
      }),
    );
    expect(cardHtml).toContain('Override Master');
    expect(cardHtml).toContain('Superpozione');

    const actionsCtx = {
      ...cardCtx,
      addCaughtOrObtainedPokemon: () => {},
      removeWildPokemon: () => {},
      addRoomCaughtPokemon: () => {},
      removeRoomWild: () => {},
      activeSceneClock: { day: 1, timeOfDay: 'morning', environment: 'plains' },
      masterBattleOptions: {
        allowFreeTransformations: false,
        allowMultiBattle: false,
      },
      attacker: pkmn,
      defender: null,
      attackerSpecies: SPECIES_CHARIZARD,
      defenderSpecies: null,
      attackerDerived: derived,
      defenderDerived: null,
      setLastCapturedWildInfo: () => {},
      effectiveAccuracyResult: null,
      lastAccuracyResult: null,
      lastDamageResult: null,
      selectedMove: null,
      useZMoveNext: false,
      setUseZMoveNext: () => {},
      customDicePool: 3,
      setCustomDicePool: () => {},
      customDiceLabel: '',
      setCustomDiceLabel: () => {},
      customDiceRoll: null,
      setCustomDiceRoll: () => {},
      selectedManeuver: 'grapple',
      setSelectedManeuver: () => {},
      maneuverUseMasterOverride: false,
      setManeuverUseMasterOverride: () => {},
      selectedBall: 'pokeball',
      setSelectedBall: () => {},
      ballBonusDice: 0,
      setBallBonusDice: () => {},
      selectedEnvChallenge: 'quicksand',
      setSelectedEnvChallenge: () => {},
      selectedCover: 'half',
      setSelectedCover: () => {},
      handleExecuteMultiHit: () => {},
      handleResolveTwoTurnCharge: () => {},
      handleClearTwoTurnCharge: () => {},
      handleSpendWillOnCombatant: () => {},
      handleSetTerrain: () => {},
      handleSetWeather: () => {},
      handleToggleScreen: () => {},
      handleAddHazard: () => {},
      handleClearHazards: () => {},
      handleSetTailwind: () => {},
      handleToggleTrickRoom: () => {},
      handleSetSceneEnvironment: () => {},
      handleSetTimeOfDay: () => {},
      handleReactionRoll: () => {},
      handleFleeRoll: () => {},
      handleFriendshipRecruit: () => {},
      handleWildCaptureAttempt: () => {},
    } as unknown as MasterActionsTabCtx;

    const actionsHtml = renderToStaticMarkup(
      createElement(MasterActionsTab, { ctx: actionsCtx }),
    );
    expect(actionsHtml).toContain('Borsa in Lotta');
    expect(actionsHtml).toContain('Override Master');
    expect(actionsHtml).toContain('Superpozione');
  });
});
