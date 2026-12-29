import { createElement, isValidElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  calculateDerivedStats,
  createEmptyBattlefield,
} from '../../engine';
import {
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setLanguage,
} from '../../i18n';
import type {
  ArenaState,
  MoveData,
  PendingReactionPrompt,
  PokemonInstance,
  PokemonSpecies,
} from '../../types';
import type { ArenaReactionsAndPivotCtx } from './masterUiTypes';
import type { ArenaDerivedState } from './useArenaDerivedState';

const firestoreMocks = vi.hoisted(() => ({
  runTransaction: vi.fn(),
  updateDoc: vi.fn(),
  setDoc: vi.fn(async (..._args: unknown[]) => undefined),
  onSnapshot: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  authInstance: {
    currentUser: { uid: 'test-anon-uid' } as { uid: string } | null,
  },
  signInAnonymously: vi.fn(async () => {
    authMocks.authInstance.currentUser = { uid: 'test-anon-uid' };
    return { user: { uid: 'test-anon-uid' } };
  }),
}));

vi.mock('firebase/firestore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/firestore')>();
  return {
    ...actual,
    runTransaction: firestoreMocks.runTransaction,
    updateDoc: firestoreMocks.updateDoc,
    setDoc: firestoreMocks.setDoc,
    onSnapshot: firestoreMocks.onSnapshot,
  };
});

vi.mock('firebase/auth', async (importOriginal) => {
  const actual = await importOriginal<typeof import('firebase/auth')>();
  return {
    ...actual,
    initializeAuth: () => authMocks.authInstance,
    signInAnonymously: (...args: unknown[]) =>
      authMocks.signInAnonymously(...(args as [])),
  };
});

import { ArenaReactionsAndPivot } from './ArenaReactionsAndPivot';
import { useArenaReactionsAndSwitch } from './useArenaReactionsAndSwitch';

function makeSpecies(
  id: string,
  name: string,
  types: PokemonSpecies['types'],
): PokemonSpecies {
  return {
    id,
    dexNumber: 1,
    name,
    types,
    baseHp: 6,
    attributes: {
      strength: { min: 2, max: 5 },
      dexterity: { min: 2, max: 5 },
      vitality: { min: 2, max: 5 },
      special: { min: 2, max: 5 },
      insight: { min: 2, max: 5 },
    },
    abilities: [],
    learnset: [],
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: '',
    heightM: 1,
    weightKg: 10,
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
      strength: 3,
      dexterity: 4,
      vitality: 3,
      special: 3,
      insight: 3,
    },
    skills: {
      brawl: 2,
      channel: 2,
      clash: 3,
      evasion: 3,
      alert: 2,
      athletic: 2,
      nature: 1,
      stealth: 1,
      etiquette: 1,
      intimidate: 1,
      perform: 1,
    },
    currentHp: 10,
    currentWill: 5,
    statuses: [],
    knownMoveIds: ['tackle'],
    abilityId: '',
    heldItem: '',
    loyalty: 3,
    happiness: 3,
    ...overrides,
  } as unknown as PokemonInstance;
}

const heatWaveMove: MoveData = {
  id: 'ondacalda',
  name: 'Heat Wave',
  nameIt: 'Ondacalda',
  type: 'Fire',
  category: 'Special',
  power: 4,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['channel'],
  target: 'allFoes',
  effectIt: 'Colpisce tutti gli avversari.',
  flavorIt: '',
};

const tackleMove: MoveData = {
  id: 'tackle',
  name: 'Tackle',
  nameIt: 'Azione',
  type: 'Normal',
  category: 'Physical',
  power: 2,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['brawl'],
  target: 'single',
  effectIt: '',
  flavorIt: '',
};

const quickAttackMove: MoveData = {
  id: 'attacco-rapido',
  name: 'Quick Attack',
  nameIt: 'Attacco Rapido',
  type: 'Normal',
  category: 'Physical',
  power: 2,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['brawl'],
  target: 'single',
  reaction: 1,
  effectIt: 'Reazione 1.',
  flavorIt: '',
};

const protectMove: MoveData = {
  id: 'protezione',
  name: 'Protect',
  nameIt: 'Protezione',
  type: 'Normal',
  category: 'Support',
  power: 0,
  accuracyAttributes: ['will'],
  accuracySkills: ['alert'],
  target: 'self',
  reaction: 4,
  isShield: true,
  shieldReduction: 3,
  effectIt: 'Scudo.',
  flavorIt: '',
};

const thunderWaveMove: MoveData = {
  id: 'tuononda',
  name: 'Thunder Wave',
  nameIt: 'Tuononda',
  type: 'Electric',
  category: 'Support',
  power: 0,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['channel'],
  target: 'single',
  effectIt: 'Paralizza il bersaglio.',
  flavorIt: '',
};

const gustMove: MoveData = {
  id: 'raffica',
  name: 'Gust',
  nameIt: 'Raffica',
  type: 'Flying',
  category: 'Special',
  power: 2,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['channel'],
  target: 'single',
  effectIt: '',
  flavorIt: '',
};

const willReactionMove: MoveData = {
  id: 'extrarapido',
  name: 'Extreme Speed',
  nameIt: 'Extrarapido',
  type: 'Normal',
  category: 'Physical',
  power: 3,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['brawl'],
  target: 'single',
  reaction: 2,
  costsWillPoint: true,
  effectIt: 'Costa 1 Volontà.',
  flavorIt: '',
};

const charizardSpecies = makeSpecies('charizard', 'Charizard', ['Fire', 'Flying']);
const scytherSpecies = makeSpecies('scyther', 'Scyther', ['Bug', 'Flying']);
const sableyeSpecies = makeSpecies('sableye', 'Sableye', ['Dark', 'Ghost']);
const fletchlingSpecies = makeSpecies('fletchling', 'Fletchling', ['Normal', 'Flying']);
const rattataSpecies = makeSpecies('rattata', 'Rattata', ['Normal']);

function collectElements(
  node: ReactNode,
  predicate: (el: { type: unknown; props: Record<string, unknown> }) => boolean,
  acc: Array<{ type: unknown; props: Record<string, unknown> }> = [],
): Array<{ type: unknown; props: Record<string, unknown> }> {
  if (!node || typeof node !== 'object') return acc;
  if (Array.isArray(node)) {
    for (const child of node) {
      collectElements(child, predicate, acc);
    }
    return acc;
  }
  if (isValidElement(node)) {
    const props = (node.props ?? {}) as Record<string, unknown>;
    const candidate = { type: node.type, props };
    if (predicate(candidate)) acc.push(candidate);
    collectElements(props.children as ReactNode, predicate, acc);
  }
  return acc;
}

function getElementText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (!node || typeof node !== 'object') return '';
  if (Array.isArray(node)) return node.map(getElementText).join('');
  if (isValidElement(node)) {
    const props = (node.props ?? {}) as Record<string, unknown>;
    return getElementText(props.children as ReactNode);
  }
  return '';
}

function renderComponentTree(ctx: ArenaReactionsAndPivotCtx): ReactNode {
  const innerComponent = (
    ArenaReactionsAndPivot as unknown as {
      type: (props: { ctx: ArenaReactionsAndPivotCtx }) => ReactNode;
    }
  ).type;
  let capturedTree: ReactNode = null;
  const Capture = () => {
    capturedTree = innerComponent({ ctx });
    return null;
  };
  renderToStaticMarkup(createElement(Capture));
  return capturedTree;
}

function makeParallelReactionsCtx(
  overrides: Partial<ArenaReactionsAndPivotCtx> = {},
): ArenaReactionsAndPivotCtx {
  const charizard = makePokemon('atk-charizard', 'charizard', 'Charizard', {
    knownMoveIds: ['ondacalda'],
  });
  const scyther = makePokemon('foe-scyther', 'scyther', 'Scyther', {
    knownMoveIds: ['tackle', 'attacco-rapido', 'protezione'],
  });
  const sableye = makePokemon('plr-sableye', 'sableye', 'Sableye', {
    abilityId: 'burla',
    flinched: true,
    knownMoveIds: ['tackle', 'tuononda'],
  });
  const rattata = makePokemon('foe-rattata', 'rattata', 'Rattata', {
    knownMoveIds: ['tackle'],
  });
  const fletchling = makePokemon('foe-fletchling', 'fletchling', 'Fletchling', {
    abilityId: 'aliraffica',
    knownMoveIds: ['raffica'],
  });

  const rosterById: Record<string, PokemonInstance> = {
    'atk-charizard': charizard,
    'foe-scyther': scyther,
    'plr-sableye': sableye,
    'foe-rattata': rattata,
    'foe-fletchling': fletchling,
  };

  const prompts: PendingReactionPrompt[] = [
    {
      id: 'pr-scyther',
      batchId: 'batch-1',
      attackerRefId: 'atk-charizard',
      attackerName: 'Charizard',
      defenderRefId: 'foe-scyther',
      defenderName: 'Scyther',
      moveId: 'ondacalda',
      moveName: 'Ondacalda',
      accuracySuccesses: 3,
      status: 'pending',
      createdAt: 1,
    },
    {
      id: 'pr-sableye',
      batchId: 'batch-1',
      attackerRefId: 'atk-charizard',
      attackerName: 'Charizard',
      defenderRefId: 'plr-sableye',
      defenderName: 'Sableye',
      defenderOwnerId: 'player-marco',
      moveId: 'ondacalda',
      moveName: 'Ondacalda',
      accuracySuccesses: 3,
      status: 'pending',
      createdAt: 2,
    },
    {
      id: 'pr-ivysaur',
      batchId: 'batch-1',
      attackerRefId: 'atk-charizard',
      attackerName: 'Charizard',
      defenderRefId: 'foe-ivysaur',
      defenderName: 'Ivysaur',
      moveId: 'ondacalda',
      moveName: 'Ondacalda',
      accuracySuccesses: 3,
      status: 'resolved',
      reactionChoice: 'clash',
      reactionNegatedHit: true,
      reactionSummary: 'Contrastato (3 succ. · Charizard -2 PS)',
      createdAt: 3,
    },
  ];

  const movesMap: Record<string, MoveData> = {
    ondacalda: heatWaveMove,
    tackle: tackleMove,
    'attacco-rapido': quickAttackMove,
    protezione: protectMove,
    tuononda: thunderWaveMove,
    raffica: gustMove,
    extrarapido: willReactionMove,
  };

  const speciesMap: Record<string, PokemonSpecies> = {
    charizard: charizardSpecies,
    scyther: scytherSpecies,
    sableye: sableyeSpecies,
    rattata: rattataSpecies,
    fletchling: fletchlingSpecies,
  };

  return {
    data: {
      species: Object.values(speciesMap),
      moves: Object.values(movesMap),
      abilities: [],
      items: [],
      speciesMap,
      movesMap,
      abilitiesMap: {},
      itemsMap: {},
      typeChart: {},
    },
    roomPlayerId: 'master-1',
    isLive: true,
    activeArena: {
      attackerId: 'atk-charizard',
      defenderId: 'foe-scyther',
      selectedMoveId: 'ondacalda',
      attackerModifiers: {},
      defenderModifiers: {},
      modifiersByRefId: {},
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      weather: 'none',
      battlefield: createEmptyBattlefield(),
      combatLog: [],
      pendingReaction: null,
      pendingReactions: prompts,
    } as unknown as ArenaState,
    activeBattlefield: createEmptyBattlefield(),
    groupedRoomCombatants: [],
    groupedLocalCombatants: [],
    attacker: charizard,
    defender: scyther,
    attackerSpecies: charizardSpecies,
    combatDisobedienceInfo: null,
    effectiveReactionResult: null,
    selectedMove: heatWaveMove,
    pendingPivotSwitch: null,
    setPendingPivotSwitch: vi.fn(),
    pendingEmergencyPivot: null,
    setPendingEmergencyPivot: vi.fn(),
    resolveHitBusy: false,
    battleSides: {
      format: '2v2',
      allySideIds: ['atk-charizard', 'plr-sableye'],
      foeSideIds: ['foe-scyther', 'foe-ivysaur'],
      allActiveIds: ['atk-charizard', 'plr-sableye', 'foe-scyther', 'foe-ivysaur'],
    },
    activePendingReactions: prompts,
    defenderDerived: calculateDerivedStats(scyther, scytherSpecies, 'tabletop'),
    emergencyPivotCandidates: [],
    resolveCombatantByRef: (refId: string | null) =>
      refId ? (rosterById[refId] ?? null) : null,
    resolveActivePendingReaction: vi.fn(),
    handleQuickResolveParallelReaction: vi.fn(),
    handlePlayerResolvePendingReactionById: vi.fn(),
    handleClearParallelReactions: vi.fn(),
    handleSwitchCombatant: vi.fn(),
    handleCompleteEmergencyPivot: vi.fn(),
    handleReaction: vi.fn(),
    handleUseDefenderReactionMove: vi.fn(),
    handleRollCombatDisobedience: vi.fn(),
    isMasterViewAdmin: true,
    isMasterPromptDefenderNpcOrWild: (prompt: PendingReactionPrompt) =>
      prompt.defenderRefId !== 'plr-sableye',
    resolveMasterOwnerLabel: (ownerId?: string) =>
      ownerId === 'player-marco' ? 'Marco' : 'Selvatico',
    ...overrides,
  } as unknown as ArenaReactionsAndPivotCtx;
}

describe('Master parallel reaction panel UI', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setLanguage('it');
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
  });

  it('renders inline Dodge, Clash, eligible priority/shield reaction moves, and Take Hit on primary Master rows and Master override disclosures', () => {
    const handleResolveById = vi.fn();
    const handleQuickResolve = vi.fn();
    const ctx = makeParallelReactionsCtx({
      handlePlayerResolvePendingReactionById: handleResolveById,
      handleQuickResolveParallelReaction: handleQuickResolve,
    });

    const html = renderToStaticMarkup(
      createElement(ArenaReactionsAndPivot, { ctx }),
    );

    // Primary NPC row (Scyther): Dodge, Clash, Attacco Rapido, Protezione, Incassa (no duplicate generic Scudo)
    expect(html).toContain('Scyther');
    expect(html).toContain('Schiva');
    expect(html).toContain('Contrasta');
    expect(html).toContain('Attacco Rapido');
    expect(html).toContain('Protezione');
    expect(html).toContain('Incassa');

    // Player override row (Sableye, Flinched + Burla): soft Flinch badge + Override Master disclosure with Tuononda [Burla] + Procedi senza reazione
    expect(html).toContain('Marco');
    expect(html).toContain('Sableye');
    expect(html).toContain('Tentennato');
    expect(html).toContain('Tuononda [Burla]');
    expect(html).toContain('Procedi senza reazione');

    // Resolved row preserves renderReactionOutcome badge
    expect(html).toContain('Ivysaur');
    expect(html).toContain('Contrastato (3 succ. · Charizard -2 PS)');

    // Inspect interactive buttons and click handlers
    const tree = renderComponentTree(ctx);
    const buttons = collectElements(tree, (el) => el.type === 'button');
    const byText = (label: string) =>
      buttons.filter((b) => getElementText(b.props.children as ReactNode).trim() === label);

    // Click Clash on Scyther row
    const clashButtons = byText('Contrasta');
    expect(clashButtons.length).toBe(2);
    expect(clashButtons[0].props.disabled).toBe(false);
    (clashButtons[0].props.onClick as () => void)();
    expect(handleResolveById).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'pr-scyther' }),
      'clash',
      undefined,
      { masterOverride: true },
    );

    // Click priority reaction move Attacco Rapido on Scyther row
    const quickAttackBtn = byText('Attacco Rapido')[0];
    expect(quickAttackBtn).toBeDefined();
    expect(quickAttackBtn.props.disabled).toBe(false);
    (quickAttackBtn.props.onClick as () => void)();
    expect(handleResolveById).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'pr-scyther' }),
      'reaction_move',
      quickAttackMove,
      { masterOverride: true },
    );

    // Click Prankster move on Flinched Sableye inside Master override disclosure (must NOT be disabled!)
    const thunderWaveBtn = byText('Tuononda [Burla]')[0];
    expect(thunderWaveBtn).toBeDefined();
    expect(thunderWaveBtn.props.disabled).toBe(false);
    (thunderWaveBtn.props.onClick as () => void)();
    expect(handleResolveById).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'pr-sableye' }),
      'reaction_move',
      thunderWaveMove,
      { masterOverride: true },
    );

    // Sableye has no known shield move, so fallback generic Scudo is available and calls handleQuickResolveParallelReaction with masterOverride: true
    const genericShieldButtons = byText('Scudo');
    expect(genericShieldButtons.length).toBe(1);
    (genericShieldButtons[0].props.onClick as () => void)();
    expect(handleQuickResolve).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'pr-sableye' }),
      'shield',
      { masterOverride: true },
    );
  });

  it('renders single-target 2v2 prompts with Gale Wings priority tag and fallback generic Shield when no shield move is known', () => {
    const singlePrompt: PendingReactionPrompt = {
      id: 'pr-fletchling',
      batchId: 'batch-single',
      attackerRefId: 'atk-charizard',
      attackerName: 'Charizard',
      defenderRefId: 'foe-fletchling',
      defenderName: 'Fletchling',
      moveId: 'ondacalda',
      moveName: 'Ondacalda',
      accuracySuccesses: 2,
      status: 'pending',
      createdAt: 10,
    };
    const ctx = makeParallelReactionsCtx({
      activePendingReactions: [singlePrompt],
    });
    const html = renderToStaticMarkup(
      createElement(ArenaReactionsAndPivot, { ctx }),
    );
    expect(html).toContain('Reazioni in Parallelo (0/1 risolte)');
    expect(html).toContain('Contrasta');
    expect(html).toContain('Raffica [Aliraffica]');
    expect(html).toContain('Scudo');
    expect(html).toContain('Incassa');
  });
});

describe('Unified per-prompt parallel reaction resolver (useArenaReactionsAndSwitch)', () => {
  function runHook(derived: ArenaDerivedState) {
    let result!: ReturnType<typeof useArenaReactionsAndSwitch>;
    const Harness = () => {
      result = useArenaReactionsAndSwitch({
        derived,
        setSwitchLimitWarning: vi.fn(),
        buildTurnCombatantInput: () => ({
          refId: 'foe-scyther',
          displayName: 'Scyther',
          side: 'foes',
          baseInitiative: 4,
        }),
        syncTurnTrackerUpdate: vi.fn(),
        incrementCombatantActions: vi.fn(),
        enqueueDetectedEntryAbilities: vi.fn(),
      });
      return null;
    };
    renderToStaticMarkup(createElement(Harness));
    return result;
  }

  function makeDerived(
    roster: Record<string, PokemonInstance>,
    prompts: PendingReactionPrompt[],
  ) {
    const replaceCombatantPokemon = vi.fn(
      (refId: string, updated: PokemonInstance) => {
        roster[refId] = updated;
      },
    );
    const resolveArenaPendingReactionById = vi.fn();
    const logCombatEvent = vi.fn();
    const patchLiveBattle = vi.fn();

    const movesMap: Record<string, MoveData> = {
      ondacalda: heatWaveMove,
      tackle: tackleMove,
      'attacco-rapido': quickAttackMove,
      protezione: protectMove,
      tuononda: thunderWaveMove,
      extrarapido: willReactionMove,
    };
    const speciesMap: Record<string, PokemonSpecies> = {
      charizard: charizardSpecies,
      scyther: scytherSpecies,
      sableye: sableyeSpecies,
      rattata: rattataSpecies,
    };

    const derived = {
      data: {
        species: Object.values(speciesMap),
        moves: Object.values(movesMap),
        abilities: [],
        items: [],
        speciesMap,
        movesMap,
        abilitiesMap: {},
        itemsMap: {},
        typeChart: {},
      },
      isLive: false,
      activeDefenseMode: 'tabletop',
      activeWeather: 'none',
      activeArena: {
        attackerId: 'atk-charizard',
        defenderId: 'foe-scyther',
        selectedMoveId: 'ondacalda',
        attackerModifiers: {},
        defenderModifiers: {},
        modifiersByRefId: {},
        attackerActionNumber: 1,
        defenderActionNumber: 1,
        weather: 'none',
        battlefield: createEmptyBattlefield(),
        combatLog: [],
        pendingReaction: null,
        pendingReactions: prompts,
      },
      activeBattlefield: createEmptyBattlefield(),
      activeNpcRoster: [],
      roomCombatants: [],
      team: [],
      wildRoster: [],
      attacker: roster['atk-charizard'],
      defender: roster['foe-scyther'],
      attackerRefId: 'atk-charizard',
      defenderRefId: 'foe-scyther',
      attackerSpecies: charizardSpecies,
      defenderSpecies: scytherSpecies,
      activeTurnTracker: { active: false, round: 1, entries: [] },
      trickRoomActive: false,
      selectedMove: heatWaveMove,
      clashMove: tackleMove,
      effectiveDefenderActionNumber: 1,
      effectiveAccuracyResult: null,
      effectiveReactionResult: null,
      defenderIgnoredPain: 0,
      effectiveSceneIgnoredPain: {},
      activeBattlefieldPokemon: Object.values(roster),
      combatantsById: roster,
      combatantOwnerById: {},
      battleSides: {
        format: '2v2',
        allySideIds: ['atk-charizard'],
        foeSideIds: ['foe-scyther', 'foe-rattata'],
        allActiveIds: ['atk-charizard', 'foe-scyther', 'foe-rattata'],
      },
      activePendingReactions: prompts,
      attackerDerived: calculateDerivedStats(
        roster['atk-charizard'],
        charizardSpecies,
        'tabletop',
      ),
      defenderDerived: calculateDerivedStats(
        roster['foe-scyther'],
        scytherSpecies,
        'tabletop',
      ),
      resolveCombatantByRef: (refId: string | null) =>
        refId ? (roster[refId] ?? null) : null,
      replaceCombatantPokemon,
      mutateCombatantPokemon: vi.fn(),
      logCombatEvent,
      patchLiveBattle,
      applyHeldBerryCheck: (pokemon: PokemonInstance) => ({
        pokemon,
        logText: null,
      }),
      resolveActivePendingReaction: vi.fn(),
      resolveArenaPendingReactionById,
      resolveRoomPendingReactionById: vi.fn(),
      clearArenaPendingReactions: vi.fn(),
      clearRoomPendingReactions: vi.fn(),
      deployMultiKoReplacements: vi.fn(),
      deployRoomMultiKoReplacements: vi.fn(),
      setArenaActionNumber: vi.fn(),
      setRoomActionNumber: vi.fn(),
      setArenaModifier: vi.fn(),
      setRoomModifier: vi.fn(),
      applyArenaMoveStatChange: vi.fn(),
      applyRoomMoveStatChange: vi.fn(),
      setPendingPivotSwitch: vi.fn(),
      pendingEmergencyPivot: null,
      setPendingEmergencyPivot: vi.fn(),
      setMultiKoSelections: vi.fn(),
      setManualTargetIds: vi.fn(),
      clashAppliedRef: { current: false },
      setClashDamageApplied: vi.fn(),
      enableMasterPreviews: true,
    } as unknown as ArenaDerivedState;

    return {
      derived,
      replaceCombatantPokemon,
      resolveArenaPendingReactionById,
      logCombatEvent,
    };
  }

  it('resolves parallel Clash with defender/attacker damage and enforces multi-clash attacker damage capping', () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.95);
    try {
      const charizard = makePokemon('atk-charizard', 'charizard', 'Charizard', {
        currentHp: 10,
      });
      const scyther = makePokemon('foe-scyther', 'scyther', 'Scyther', {
        currentHp: 10,
        knownMoveIds: ['tackle'],
      });
      const rattata = makePokemon('foe-rattata', 'rattata', 'Rattata', {
        currentHp: 10,
        knownMoveIds: ['tackle'],
      });
      const roster: Record<string, PokemonInstance> = {
        'atk-charizard': charizard,
        'foe-scyther': scyther,
        'foe-rattata': rattata,
      };
      const prompt1: PendingReactionPrompt = {
        id: 'p-1',
        batchId: 'batch-clash',
        attackerRefId: 'atk-charizard',
        attackerName: 'Charizard',
        defenderRefId: 'foe-scyther',
        defenderName: 'Scyther',
        moveId: 'ondacalda',
        moveName: 'Ondacalda',
        accuracySuccesses: 2,
        status: 'pending',
        createdAt: 1,
      };
      const prompt2: PendingReactionPrompt = {
        id: 'p-2',
        batchId: 'batch-clash',
        attackerRefId: 'atk-charizard',
        attackerName: 'Charizard',
        defenderRefId: 'foe-rattata',
        defenderName: 'Rattata',
        moveId: 'ondacalda',
        moveName: 'Ondacalda',
        accuracySuccesses: 2,
        status: 'pending',
        createdAt: 2,
      };

      const { derived, resolveArenaPendingReactionById } = makeDerived(roster, [
        prompt1,
        prompt2,
      ]);
      const { handlePlayerResolvePendingReactionById } = runHook(derived);

      // First Clash resolves and deals clash damage to both defender and attacker
      handlePlayerResolvePendingReactionById(prompt1, 'clash', undefined, {
        masterOverride: true,
      });
      expect(resolveArenaPendingReactionById).toHaveBeenCalledTimes(1);
      const firstPayload = resolveArenaPendingReactionById.mock.calls[0][0];
      expect(firstPayload.choice).toBe('clash');
      expect(firstPayload.reactionNegatedHit).toBe(true);
      expect(firstPayload.clashDamageToAttacker).toBeGreaterThan(0);
      const attackerHpAfterFirstClash = roster['atk-charizard'].currentHp;
      expect(attackerHpAfterFirstClash).toBeLessThan(10);

      // Mark prompt1 as resolved with its clashDamageToAttacker and resolve prompt2 Clash
      prompt1.status = 'resolved';
      prompt1.reactionChoice = 'clash';
      prompt1.reactionNegatedHit = true;
      prompt1.clashDamageToAttacker = firstPayload.clashDamageToAttacker;

      handlePlayerResolvePendingReactionById(prompt2, 'clash', undefined, {
        masterOverride: true,
      });
      expect(resolveArenaPendingReactionById).toHaveBeenCalledTimes(2);
      const secondPayload = resolveArenaPendingReactionById.mock.calls[1][0];
      expect(secondPayload.choice).toBe('clash');
      expect(secondPayload.reactionNegatedHit).toBe(true);
      // Attacker takes 0 additional clash damage because equal clash damage is already capped
      expect(roster['atk-charizard'].currentHp).toBe(attackerHpAfterFirstClash);
      expect(secondPayload.summary).toContain('cap Contrasto');
    } finally {
      randomSpy.mockRestore();
    }
  });

  it('allows Master override on Flinched defenders for priority reaction moves and spends Will points, while non-override still blocks', () => {
    const randomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.95);
    try {
      const charizard = makePokemon('atk-charizard', 'charizard', 'Charizard');
      const scyther = makePokemon('foe-scyther', 'scyther', 'Scyther', {
        flinched: true,
        flinchedThisRound: true,
        currentWill: 4,
        knownMoveIds: ['extrarapido', 'protezione'],
      });
      const roster: Record<string, PokemonInstance> = {
        'atk-charizard': charizard,
        'foe-scyther': scyther,
      };
      const prompt: PendingReactionPrompt = {
        id: 'p-flinch',
        batchId: 'batch-flinch',
        attackerRefId: 'atk-charizard',
        attackerName: 'Charizard',
        defenderRefId: 'foe-scyther',
        defenderName: 'Scyther',
        moveId: 'ondacalda',
        moveName: 'Ondacalda',
        accuracySuccesses: 2,
        status: 'pending',
        createdAt: 1,
      };

      const { derived, resolveArenaPendingReactionById, logCombatEvent } =
        makeDerived(roster, [prompt]);
      const {
        handlePlayerResolvePendingReactionById,
        handleQuickResolveParallelReaction,
      } = runHook(derived);

      // Without masterOverride: Flinched defender is blocked
      handlePlayerResolvePendingReactionById(
        prompt,
        'reaction_move',
        willReactionMove,
      );
      expect(resolveArenaPendingReactionById).not.toHaveBeenCalled();
      expect(logCombatEvent).toHaveBeenCalledWith(
        'reaction',
        expect.stringContaining('[p. 89, p. 91]'),
      );

      // With masterOverride: Flinched defender resolves the reaction move, spends 1 Will, and logs soft warning
      handlePlayerResolvePendingReactionById(
        prompt,
        'reaction_move',
        willReactionMove,
        { masterOverride: true },
      );
      expect(resolveArenaPendingReactionById).toHaveBeenCalledTimes(1);
      const payload = resolveArenaPendingReactionById.mock.calls[0][0];
      expect(payload.choice).toBe('reaction_move');
      expect(payload.logEntry?.text).toContain('Override Master [p. 89, p. 91]');
      expect(roster['foe-scyther'].currentWill).toBe(3);

      // Fallback generic Shield with masterOverride also succeeds on Flinched defender
      handleQuickResolveParallelReaction(prompt, 'shield', {
        masterOverride: true,
      });
      expect(resolveArenaPendingReactionById).toHaveBeenCalledTimes(2);
      const shieldPayload = resolveArenaPendingReactionById.mock.calls[1][0];
      expect(shieldPayload.choice).toBe('shield');
      expect(shieldPayload.reactionDamageReduction).toBeGreaterThan(0);
    } finally {
      randomSpy.mockRestore();
    }
  });
});
