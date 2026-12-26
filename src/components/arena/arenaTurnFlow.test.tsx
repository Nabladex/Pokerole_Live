import {
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameData } from '../../hooks/useGameData';
import type {
  ArenaState,
  BattlefieldState,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TurnTrackerState,
  TypeChart,
} from '../../types';
import { TeamMenuPanel } from '../playerArena/BagCaptureTeamPanels';
import { FightMenuPanel } from '../playerArena/FightMenuPanel';
import {
  ReactionAndTurnAlertsSection,
  TurnBannerTopSection,
} from '../playerArena/TurnBannerAndAlerts';
import type { PlayerArenaViewProps } from '../playerArena/types';
import type { PlayerArenaCtx } from '../playerArena/usePlayerArenaController';
import { ArenaIdleScreen } from './ArenaIdleScreen';
import { MasterControlsTab } from './MasterControlsTab';
import masterArenaShellSource from './MasterArenaShell.tsx?raw';
import masterControlsTabSource from './MasterControlsTab.tsx?raw';
import type { MasterUiCtx } from './masterUiTypes';

const AUTO_ROLL_INITIATIVE_KEY = Symbol.for(
  'pokerole.pendingAutoRollInitiative',
);

interface ButtonElementProps {
  type?: string;
  role?: string;
  disabled?: boolean;
  'aria-label'?: string;
  'aria-checked'?: boolean;
  onClick?: () => void;
  children?: ReactNode;
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') {
    return String(node);
  }
  if (Array.isArray(node)) {
    return node.map(extractText).join('');
  }
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

function collectButtons(
  node: ReactNode,
): Array<ReactElement<ButtonElementProps>> {
  const buttons: Array<ReactElement<ButtonElementProps>> = [];
  const visit = (current: ReactNode) => {
    if (!current || typeof current === 'boolean') return;
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    if (!isValidElement<{ children?: ReactNode }>(current)) return;
    if (current.type === 'button') {
      buttons.push(current as ReactElement<ButtonElementProps>);
    }
    visit(current.props.children);
  };
  visit(node);
  return buttons;
}

function makeSpecies(id: string, nameIt: string): PokemonSpecies {
  return {
    id,
    dexNumber: id === 'pikachu' ? 25 : 4,
    name: nameIt,
    nameIt,
    types: id === 'pikachu' ? ['Electric'] : ['Fire'],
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

function makeMove(id: string, nameIt: string): MoveData {
  return {
    id,
    name: nameIt,
    nameIt,
    type: 'Electric',
    category: 'Special',
    power: 2,
    accuracyAttribute: 'dexterity',
    accuracySkill: 'channel',
    damageAttribute: 'special',
    target: 'Foe',
    priority: 0,
    effectIt: '',
    tags: [],
  } as unknown as MoveData;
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
    moves: ['thunder-shock'],
    statuses: [],
    heldItem: undefined,
    isWild: false,
    ...overrides,
  } as unknown as PokemonInstance;
}

const pikachuSpecies = makeSpecies('pikachu', 'Pikachu');
const charmanderSpecies = makeSpecies('charmander', 'Charmander');
const thunderShock = makeMove('thunder-shock', 'Tuonoshock');

const mockData: GameData = {
  pokedex: [pikachuSpecies, charmanderSpecies],
  speciesMap: {
    pikachu: pikachuSpecies,
    charmander: charmanderSpecies,
  },
  moves: [thunderShock],
  movesMap: { 'thunder-shock': thunderShock },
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
  };
}

function makeBaseArena(turnTracker?: TurnTrackerState): ArenaState {
  return {
    battleStatus: 'active',
    round: 1,
    attackerId: 'pk-1',
    defenderId: 'pk-foe',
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
    turnTracker,
  };
}

function makePlayerProps(
  overrides: Partial<PlayerArenaViewProps> = {},
): PlayerArenaViewProps {
  const attacker = makePokemon('pk-1', 'pikachu', 'Pikachu');
  const ally = makePokemon('pk-2', 'charmander', 'Charmander');
  const foe = makePokemon('pk-foe', 'charmander', 'Foe', { isWild: true });
  return {
    data: mockData,
    isLive: false,
    isRoomMaster: false,
    roomCode: null,
    arena: makeBaseArena(),
    battlefield: makeBaseBattlefield(),
    weather: 'none',
    weatherRoundsLeft: 0,
    defenseMode: 'dodge',
    masterBattleOptions: {},
    attacker,
    defender: foe,
    attackerRefId: 'pk-1',
    defenderRefId: 'pk-foe',
    attackerOwnerLabel: 'Tua Squadra',
    defenderOwnerLabel: 'Selvatico',
    attackerSpecies: pikachuSpecies,
    defenderSpecies: charmanderSpecies,
    attackerDerived: null,
    defenderDerived: null,
    attackerActionNumber: 1,
    attackerInit: null,
    defenderInit: null,
    activeMoveId: 'thunder-shock',
    selectedMove: thunderShock,
    accuracyResult: null,
    reactionResult: null,
    damageResult: null,
    damageApplied: false,
    effectsApplied: false,
    hitResolved: false,
    hitChecklist: {
      applyDamage: true,
      applyStatus: true,
      applyStatChanges: true,
      applyRecoilOrDrain: true,
      applyWeatherOrField: true,
    },
    lastMultiHitSummary: null,
    combatLog: [],
    groups: [
      {
        key: 'own',
        label: 'Tua Squadra',
        items: [
          { refId: 'pk-1', pokemon: attacker },
          { refId: 'pk-2', pokemon: ally },
        ],
      },
    ],
    ownTeam: [
      { refId: 'pk-1', pokemon: attacker },
      { refId: 'pk-2', pokemon: ally },
    ],
    trainerName: 'Ash',
    trainerBag: [],
    trainerRank: 'starter',
    trainerPokeballs: 5,
    captureBallId: 'pokeball',
    captureThrowResult: null,
    captureResult: null,
    captureAddedMsg: null,
    captureParams: null,
    isNight: false,
    inCave: false,
    inWater: false,
    holdBackHalf: false,
    shieldActive: false,
    extraDice: 0,
    teraSelect: 'Fire',
    useZMoveNext: false,
    onSelectMove: vi.fn(),
    onUseMove: vi.fn(),
    onUseMultiHit: vi.fn(),
    onResolveHitOneTap: vi.fn(),
    onToggleHitChecklist: vi.fn(),
    onApplyDamage: vi.fn(),
    onApplyEffects: vi.fn(),
    onResetHitResolution: vi.fn(),
    onReaction: vi.fn(),
    onSelectCombatant: vi.fn(),
    onSetDefenseMode: vi.fn(),
    onToggleHoldBack: vi.fn(),
    onToggleShield: vi.fn(),
    onSetExtraDice: vi.fn(),
    onToggleTera: vi.fn(),
    onSelectTeraType: vi.fn(),
    onToggleMega: vi.fn(),
    onToggleDynamax: vi.fn(),
    onToggleZMove: vi.fn(),
    onSelectBall: vi.fn(),
    onRollThrow: vi.fn(),
    onAttemptCapture: vi.fn(),
    onAddCaught: vi.fn(),
    onUseBagItem: vi.fn(),
    onConsumeBerry: vi.fn(),
    onToggleIgnorePain: vi.fn(),
    onRollInitiative: vi.fn(),
    onRollCombatDisobedience: vi.fn(),
    onEndRound: vi.fn(),
    onCompleteTurn: vi.fn(),
    onConsumeBlockingStatusAndAdvance: vi.fn(),
    onStartBattleTurnTracker: vi.fn(),
    onCompletePivotSwitch: vi.fn(),
    onSkipPivotSwitch: vi.fn(),
    onCompleteEmergencyPivot: vi.fn(),
    onSkipEmergencyPivot: vi.fn(),
    onDeployMultiKoReplacements: vi.fn(),
    onSelectManualTargets: vi.fn(),
    onUseDefenderReactionMove: vi.fn(),
    onRespondPendingReaction: vi.fn(),
    ...overrides,
  } as unknown as PlayerArenaViewProps;
}

function makePlayerCtx(
  overrides: Partial<PlayerArenaCtx> = {},
): PlayerArenaCtx {
  return {
    panel: 'fight',
    setPanel: vi.fn(),
    teamSide: 'attacker',
    setTeamSide: vi.fn(),
    setBagTargetRefId: vi.fn(),
    setBagFeedbackState: vi.fn(),
    multiHitSelection: null,
    setMultiHitSelection: vi.fn(),
    setRolledMoveMeta: vi.fn(),
    allSpecies: [pikachuSpecies, charmanderSpecies],
    isLiveNonMaster: false,
    controlsAttacker: true,
    isEnemyDetailsHiddenForRef: () => false,
    hideCombatBreakdownDetails: false,
    isAttackerKo: false,
    isSelectedMoveNeverMiss: false,
    selectedMoveMaxHits: 1,
    multiHitKey: 'pk-1:thunder-shock',
    multiHitCount: 1,
    attackerTransform: null,
    isAttackerDynamax: false,
    isAttackerGigamax: false,
    moves: [thunderShock],
    availTransforms: null,
    selectedMoveWarnings: [],
    hasPivot: false,
    hasEmergencyPivot: false,
    isForcedAttackerSwitch: false,
    attackerShortName: 'Pikachu',
    defenderShortName: 'Foe',
    attackerSlotLabel: null,
    defenderSlotLabel: null,
    masterReq: null,
    masterReqLabel: null,
    turnTracker: undefined,
    trickRoomActive: false,
    combatantByRefId: new Map(),
    hpByRefId: new Map(),
    sortedTurnEntries: [],
    activeTurnEntry: null,
    canAdvanceTurn: false,
    nextTurnPreview: null,
    nextTurnCombatantName: null,
    activeTurnBlockingLabel: null,
    showGlobalReactionButtons: false,
    turnBanner: {
      phase: 'active_turn',
      tone: 'action_you',
      actionRequiredByMe: true,
      masterCanOverride: false,
      headlineIt: 'È il turno di Pikachu (Round 1)',
      subtextIt: 'Azioni usate: 0/5',
      actorRefId: 'pk-1',
      actorName: 'Pikachu',
      ownerLabel: 'Tua Squadra',
      actionsUsed: 0,
      maxActions: 5,
      actionPenaltyDice: 0,
      nextActionRequiredSuccesses: 1,
      needsAttackerSync: false,
      isMyControlledActor: true,
      primaryReactionPromptId: null,
    },
    isSupportOrZeroPowerMove: false,
    isLocalTrainerTurn: false,
    pendingEntryAbilities: [],
    pendingDefenderReactionMoves: [],
    evaluatedPendingReactions: [],
    getDefenderReactionMovesForPrompt: () => [],
    attackerPendingTwoTurn: null,
    attackerIsOutOfRange: false,
    moveRequiresTarget: () => true,
    hasValidTarget: true,
    moveFormulaPreview: null,
    moveTargetResolution: null,
    isMultiBattle: false,
    activeTargetIds: ['pk-foe'],
    selectableFoeTargets: [],
    selectableAllyTargets: [],
    ownTeamRefIdSet: new Set(['pk-1', 'pk-2']),
    isRefOwnedByLocalPlayer: (refId: string | null | undefined) =>
      refId === 'pk-1' || refId === 'pk-2',
    ...overrides,
  } as unknown as PlayerArenaCtx;
}

afterEach(() => {
  (globalThis as Record<symbol, boolean | undefined>)[AUTO_ROLL_INITIATIVE_KEY] =
    false;
});

describe('Requirement 1: Master Reset 2-step confirmation guard', () => {
  it('separates Reset from Fine Round and requires confirmation in MasterArenaShell', () => {
    expect(masterArenaShellSource).toContain('data-reset-guard="master-header"');
    expect(masterArenaShellSource).toContain('border-l border-white/20');
    expect(masterArenaShellSource).toContain('Conferma Reset');
    expect(masterArenaShellSource).toContain('Annulla');
    expect(masterArenaShellSource).not.toMatch(
      /onClick=\{handleResetEncounterUnified\}/,
    );
  });

  it('guards Reset Arena with 2-step confirmation in MasterControlsTab without immediate reset', () => {
    expect(masterControlsTabSource).toContain('Conferma Reset');
    expect(masterControlsTabSource).toContain('Annulla');
    expect(masterControlsTabSource).not.toMatch(
      /onClick=\{handleResetEncounterUnified\}/,
    );

    const handleResetEncounterUnified = vi.fn();
    const html = renderToStaticMarkup(
      <MasterControlsTab
        ctx={
          {
            data: mockData,
            trainer: {
              name: 'Ash',
              rank: 'starter',
              money: 1500,
              badges: 0,
              inventory: {},
              megaCharges: 0,
            },
            applyArenaMoveStatChange: vi.fn(),
            applyRoomMoveStatChange: vi.fn(),
            isLive: false,
            groupedLocalCombatants: [],
            groupedRoomCombatants: [],
            activeDefenseMode: 'dodge',
            activeArena: makeBaseArena(),
            masterBattleOptions: {},
            activeBattlefield: makeBaseBattlefield(),
            patchBattlefield: vi.fn(),
            patchMasterOptionsUnified: vi.fn(),
            attackerCombatant: null,
            defenderCombatant: null,
            attacker: null,
            defender: null,
            attackerRefId: null,
            defenderRefId: null,
            attackerSpecies: null,
            defenderSpecies: null,
            effectiveAttackerActionNumber: 1,
            effectiveDefenderActionNumber: 1,
            effectiveAttackerInit: null,
            effectiveDefenderInit: null,
            terrainRoundsLeft: 0,
            screenRoundsLeft: { attacker: {}, defender: {} },
            attackerDerived: null,
            defenderDerived: null,
            mutateCombatantPokemon: vi.fn(),
            logCombatEvent: vi.fn(),
            applyHeldBerryCheck: vi.fn(),
            handleResetEncounterUnified,
          } as unknown as MasterUiCtx
        }
      />,
    );

    expect(html).toContain('Reset Arena');
    expect(html).not.toContain('Conferma Reset');
    expect(handleResetEncounterUnified).not.toHaveBeenCalled();
  });
});

describe('Requirement 2: Deduplicated ArenaIdleScreen cards & auto-initiative toggle', () => {
  it('removes Arena Libera / Sandbox and exposes the auto-initiative toggle switch', () => {
    const html = renderToStaticMarkup(
      <ArenaIdleScreen
        isLive={false}
        isMaster={true}
        onStartBattle={vi.fn()}
      />,
    );

    expect(html).toContain('Nuova Lotta 1v1');
    expect(html).toContain('Nuova Lotta 2v2 / Orda');
    expect(html).not.toContain('Arena Libera / Sandbox');
    expect(html).toContain('role="switch"');
    expect(html).toContain('Tira iniziativa automaticamente');
  });

  it('renders auto-initiative switch active when defaultAutoRollInitiative is enabled and wires MasterArenaShell consumption', () => {
    const html = renderToStaticMarkup(
      <ArenaIdleScreen
        isLive={false}
        isMaster={true}
        defaultAutoRollInitiative={true}
        onStartBattle={vi.fn()}
      />,
    );

    expect(html).toContain('aria-checked="true"');
    expect(html).toContain('Attivo');
    expect(masterArenaShellSource).toContain('consumePendingAutoRollInitiative');
    expect(masterArenaShellSource).toContain('handleStartBattleRollInitiatives()');
  });
});

describe('Requirement 3: FightMenuPanel stays open after move execution', () => {
  it('calls onUseMove without calling setPanel(null)', () => {
    const p = makePlayerProps();
    const ctx = makePlayerCtx({ panel: 'fight' });

    const tree = FightMenuPanel({ p, ctx });
    const buttons = collectButtons(tree);
    const useMoveBtn = buttons.find((b) =>
      extractText(b.props.children).includes('Usa Tuonoshock'),
    );

    expect(useMoveBtn).toBeDefined();
    useMoveBtn?.props.onClick?.();

    expect(p.onUseMove).toHaveBeenCalledTimes(1);
    expect(ctx.setPanel).not.toHaveBeenCalled();
  });

  it('calls onUseMultiHit without calling setPanel(null)', () => {
    const p = makePlayerProps();
    const ctx = makePlayerCtx({
      panel: 'fight',
      selectedMoveMaxHits: 5,
      multiHitCount: 3,
    });

    const tree = FightMenuPanel({ p, ctx });
    const buttons = collectButtons(tree);
    const useMoveBtn = buttons.find((b) =>
      extractText(b.props.children).includes('Usa Tuonoshock (×3 colpi)'),
    );

    expect(useMoveBtn).toBeDefined();
    useMoveBtn?.props.onClick?.();

    expect(p.onUseMultiHit).toHaveBeenCalledWith(3);
    expect(ctx.setPanel).not.toHaveBeenCalled();
  });
});

describe('Requirement 4: Deduplicated turn-advancement buttons on mobile', () => {
  const activeTracker: TurnTrackerState = {
    active: true,
    round: 1,
    activeTurnRefId: 'pk-1',
    freeplayPaused: false,
    entries: [
      {
        refId: 'pk-1',
        displayName: 'Pikachu',
        ownerId: 'local',
        side: 'players',
        entityKind: 'pokemon',
        baseInitiative: 5,
        initiativeDie: 3,
        initiativeTotal: 8,
        actionsUsed: 1,
        turnCompleted: false,
      },
      {
        refId: 'pk-foe',
        displayName: 'Charmander',
        ownerId: 'wild',
        side: 'foes',
        entityKind: 'pokemon',
        baseInitiative: 4,
        initiativeDie: 2,
        initiativeTotal: 6,
        actionsUsed: 0,
        turnCompleted: false,
      },
    ],
  };

  it('renders only one turn-advance button across TurnBannerTopSection and ReactionAndTurnAlertsSection in active_turn', () => {
    const p = makePlayerProps({ arena: makeBaseArena(activeTracker) });
    const ctx = makePlayerCtx({
      turnTracker: activeTracker,
      sortedTurnEntries: activeTracker.entries,
      activeTurnEntry: activeTracker.entries[0],
      canAdvanceTurn: true,
      nextTurnPreview: {
        nextActiveRefId: 'pk-foe',
        shouldEndRound: false,
      } as PlayerArenaCtx['nextTurnPreview'],
      nextTurnCombatantName: 'Charmander',
      turnBanner: {
        ...makePlayerCtx().turnBanner,
        phase: 'active_turn',
        actionRequiredByMe: true,
      },
    });

    const topHtml = renderToStaticMarkup(
      <TurnBannerTopSection p={p} ctx={ctx} />,
    );
    const alertsHtml = renderToStaticMarkup(
      <ReactionAndTurnAlertsSection p={p} ctx={ctx} />,
    );

    expect(topHtml).toContain('Passa a Charmander');
    expect(alertsHtml).not.toContain('Concludi Turno');
    expect(alertsHtml).not.toContain('Chiudi Round');
  });

  it('renders only one blocking-status button across both sections in blocking_status phase', () => {
    const p = makePlayerProps({ arena: makeBaseArena(activeTracker) });
    const ctx = makePlayerCtx({
      turnTracker: activeTracker,
      sortedTurnEntries: activeTracker.entries,
      activeTurnEntry: activeTracker.entries[0],
      canAdvanceTurn: true,
      activeTurnBlockingLabel: 'Tentennato',
      turnBanner: {
        ...makePlayerCtx().turnBanner,
        phase: 'blocking_status',
        tone: 'warning',
        actionRequiredByMe: true,
      },
    });

    const topHtml = renderToStaticMarkup(
      <TurnBannerTopSection p={p} ctx={ctx} />,
    );
    const alertsHtml = renderToStaticMarkup(
      <ReactionAndTurnAlertsSection p={p} ctx={ctx} />,
    );

    expect(topHtml).toContain('Consuma stato e passa turno');
    expect(alertsHtml).not.toContain('Consuma stato e passa turno');
    expect(alertsHtml).not.toContain('Concludi Turno');
  });
});

describe('Requirement 5: Voluntary attacker switch closes SQUADRA drawer', () => {
  it('closes the SQUADRA panel after a voluntary attacker switch when isAttackerKo is false', () => {
    const p = makePlayerProps();
    const ctx = makePlayerCtx({
      panel: 'team',
      teamSide: 'attacker',
      isAttackerKo: false,
    });

    const tree = TeamMenuPanel({ p, ctx });
    const buttons = collectButtons(tree);
    const charmanderBtn = buttons.find((b) =>
      extractText(b.props.children).includes('Charmander'),
    );

    expect(charmanderBtn).toBeDefined();
    charmanderBtn?.props.onClick?.();

    expect(p.onSelectCombatant).toHaveBeenCalledWith('attacker', 'pk-2');
    expect(ctx.setPanel).toHaveBeenCalledWith(null);
  });

  it('does not close the SQUADRA panel when choosing a defender target', () => {
    const p = makePlayerProps();
    const ctx = makePlayerCtx({
      panel: 'team',
      teamSide: 'defender',
      isAttackerKo: false,
    });

    const tree = TeamMenuPanel({ p, ctx });
    const buttons = collectButtons(tree);
    const charmanderBtn = buttons.find((b) =>
      extractText(b.props.children).includes('Charmander'),
    );

    expect(charmanderBtn).toBeDefined();
    charmanderBtn?.props.onClick?.();

    expect(p.onSelectCombatant).toHaveBeenCalledWith('defender', 'pk-2');
    expect(ctx.setPanel).not.toHaveBeenCalled();
  });
});
