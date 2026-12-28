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
import { ArenaTurnTrackerBar } from './ArenaTurnTrackerBar';
import { MasterActionsTab } from './MasterActionsTab';
import { MasterControlsTab } from './MasterControlsTab';
import arenaBattleHudSource from './ArenaBattleHud.tsx?raw';
import masterArenaShellSource from './MasterArenaShell.tsx?raw';
import masterControlsTabSource from './MasterControlsTab.tsx?raw';
import masterSwitchTabSource from './MasterSwitchTab.tsx?raw';
import type {
  ArenaTurnTrackerBarCtx,
  MasterActionsTabCtx,
  MasterUiCtx,
} from './masterUiTypes';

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
  it('removes duplicated Swap, End Round, and Reset controls from MasterArenaShell top header', () => {
    expect(masterArenaShellSource).not.toContain(
      'data-reset-guard="master-header"',
    );
    expect(masterArenaShellSource).not.toContain("t('masterArena.swap')");
    expect(masterArenaShellSource).not.toContain("t('masterArena.endRound')");
    expect(masterArenaShellSource).not.toContain("t('masterArena.reset')");
    expect(masterArenaShellSource).not.toContain(
      "t('masterArena.confirmReset')",
    );
    expect(masterArenaShellSource).not.toMatch(
      /onClick=\{handleResetEncounterUnified\}/,
    );
  });

  it('guards Reset Arena with 2-step confirmation in MasterControlsTab without immediate reset', () => {
    expect(masterControlsTabSource).toContain("t('masterArena.confirmReset')");
    expect(masterControlsTabSource).toContain("t('common.cancel')");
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

describe('Compact mobile chrome with desktop-only stadium and single-home controls', () => {
  it('hides stitch-stadium-pitch below lg breakpoint in ArenaBattleHud while keeping it on desktop', () => {
    const stadiumIdx = arenaBattleHudSource.indexOf(
      'key="stitch-stadium-pitch"',
    );
    expect(stadiumIdx).toBeGreaterThan(-1);
    const stadiumBlock = arenaBattleHudSource.slice(stadiumIdx, stadiumIdx + 220);
    expect(stadiumBlock).toContain('hidden lg:flex');
  });

  it('tightens mobile stack spacing and places ArenaCombatLogSection below the active tab panel in MasterArenaShell', () => {
    expect(masterArenaShellSource).toContain(
      'space-y-3 rounded-2xl p-1 sm:space-y-5 sm:p-2',
    );
    const panelIdx = masterArenaShellSource.indexOf(
      'masterTablist.getPanelProps(masterArenaTab)',
    );
    const logIdx = masterArenaShellSource.indexOf(
      '<ArenaCombatLogSection ctx={combatLogCtx} />',
    );
    expect(panelIdx).toBeGreaterThan(-1);
    expect(logIdx).toBeGreaterThan(panelIdx);
  });

  it('keeps Scambia in MasterSwitchTab and removes duplicated Chiudi Round from MasterActionsTab', () => {
    expect(masterSwitchTabSource).toContain("t('masterArena.switch.swapButton')");

    const actionsHtml = renderToStaticMarkup(
      <MasterActionsTab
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
            normalizedTrainer: null,
            combatantsById: {},
            groupedRoomCombatants: [],
            groupedLocalCombatants: [],
            addCaughtOrObtainedPokemon: vi.fn(),
            removeWildPokemon: vi.fn(),
            addRoomCaughtPokemon: vi.fn(),
            removeRoomWild: vi.fn(),
            isLive: false,
            activeDefenseMode: 'dodge',
            activeSceneClock: null,
            activeTurnTracker: {
              active: false,
              round: 1,
              entries: [],
              activeTurnRefId: null,
              freeplayPaused: false,
            },
            isTrackerAutoCounting: false,
            activeArena: makeBaseArena(),
            masterBattleOptions: {},
            activeBattlefield: makeBaseBattlefield(),
            attacker: null,
            defender: null,
            attackerRefId: null,
            defenderRefId: null,
            attackerSpecies: null,
            defenderSpecies: null,
            setLastCapturedWildInfo: vi.fn(),
            effectiveAccuracyResult: null,
            effectiveReactionResult: null,
            effectiveBallId: 'pokeball',
            effectiveThrowRollResult: null,
            effectiveCaptureResult: null,
            attackerIgnoredPain: 0,
            selectedMove: null,
            terrainRoundsLeft: 0,
            resolveHitBusy: false,
            recruitBusy: false,
            setRecruitBusy: vi.fn(),
            recruitInFlightRef: { current: false },
            attackerDerived: null,
            defenderDerived: null,
            mutateCombatantPokemon: vi.fn(),
            logCombatEvent: vi.fn(),
            patchLiveBattle: vi.fn(),
            handleCompleteBattleWithRewards: vi.fn(),
            handleReaction: vi.fn(),
            handleUseDefenderReactionMove: vi.fn(),
            incrementCombatantActions: vi.fn(),
            handleEndRound: vi.fn(),
            isNight: false,
            inCave: false,
            inWater: false,
            hasCaptureEnvOverride: false,
            setIsNightOverride: vi.fn(),
            setInCaveOverride: vi.fn(),
            setInWaterOverride: vi.fn(),
            consumeBallFromBag: true,
            setConsumeBallFromBag: vi.fn(),
            addedCaughtMsg: null,
            setAddedCaughtMsg: vi.fn(),
            addCaughtBusy: false,
            ballFetchMsg: null,
            captureParams: null,
            escapeMasterOverride: false,
            setEscapeMasterOverride: vi.fn(),
            lastWildEscapeResult: null,
            handleRollTrainerThrow: vi.fn(),
            handleAttemptCapture: vi.fn(),
            handleAddCaughtToTeam: vi.fn(),
            handleAttemptWildEscape: vi.fn(),
            effectiveSceneIgnoredPain: {},
          } as unknown as MasterActionsTabCtx
        }
      />,
    );

    expect(actionsHtml).not.toContain('Chiudi Round / Fine Round');
    expect(actionsHtml).not.toContain('Chiudi Round');
  });

  it('exposes manual Chiudi Round inside Strumenti turno for inactive and paused tracker states and compacts secondary chips on mobile', () => {
    const makeTurnTrackerCtx = (
      overrides: Partial<ArenaTurnTrackerBarCtx> = {},
    ): ArenaTurnTrackerBarCtx =>
      ({
        data: mockData,
        trainer: {
          name: 'Ash',
          rank: 'starter',
          money: 1500,
          badges: 0,
          inventory: {},
          megaCharges: 0,
        },
        normalizedTrainer: null,
        roomPlayerId: null,
        isLive: false,
        activeDefenseMode: 'dodge',
        activeArena: { ...makeBaseArena(), round: 2 },
        activeBattlefield: makeBaseBattlefield(),
        activeNpcRoster: [],
        roomCombatants: [],
        allLocalCombatants: [],
        attacker: null,
        defender: null,
        attackerRefId: null,
        defenderRefId: null,
        attackerSpecies: null,
        defenderSpecies: null,
        activeTurnTracker: {
          active: false,
          round: 2,
          entries: [],
          activeTurnRefId: null,
          freeplayPaused: false,
        },
        isTrackerAutoCounting: false,
        sortedTurnEntries: [],
        activeTurnEntry: null,
        attackerTurnEntry: null,
        activeNpcTrainer: null,
        roomPlayersList: [],
        canAdvanceCurrentTurn: false,
        scheduleBannerScroll: vi.fn(),
        resolveTrainerEntryHp: vi.fn(() => null),
        resolveCombatantByRef: vi.fn(() => null),
        handleStartBattleRollInitiatives: vi.fn(),
        addCombatantRefId: '',
        setAddCombatantRefId: vi.fn(),
        switchLimitWarning: null,
        setSwitchLimitWarning: vi.fn(),
        hpByRefId: {},
        nextTurnPreview: null,
        handleToggleTrickRoom: vi.fn(),
        handleToggleFreeplayPause: vi.fn(),
        handleAddCombatantToTracker: vi.fn(),
        handleRemoveCombatantFromTracker: vi.fn(),
        handleAdjustTrackerActions: vi.fn(),
        handleDelayActiveTurn: vi.fn(),
        handleJumpToTurn: vi.fn(),
        handleCompleteTurn: vi.fn(),
        handleConsumeBlockingStatusAndAdvance: vi.fn(),
        handleEndRound: vi.fn(),
        handleResolveHitOneTap: vi.fn(),
        handleSelectSlotAsAttacker: vi.fn(),
        setMasterArenaTab: vi.fn(),
        resolveMasterOwnerLabel: vi.fn(() => null),
        selectedMove: null,
        resolveHitBusy: false,
        masterTurnBanner: {
          phase: 'initiative_needed',
          tone: 'info',
          actionRequiredByMe: false,
          masterCanOverride: true,
          headlineIt: 'Iniziativa non ancora tirata',
          subtextIt: 'Avvia il tracker per ordinare i turni.',
          actorRefId: null,
          actorName: null,
          ownerLabel: 'Tua Squadra',
          actionsUsed: 0,
          maxActions: 5,
          actionPenaltyDice: 0,
          nextActionRequiredSuccesses: 1,
          needsAttackerSync: false,
          isMyControlledActor: false,
          primaryReactionPromptId: null,
        },
        masterBannerTone: {
          container: '',
          dot: '',
          badge: '',
        },
        trickRoomActive: false,
        ...overrides,
      }) as unknown as ArenaTurnTrackerBarCtx;

    const inactiveHtml = renderToStaticMarkup(
      <ArenaTurnTrackerBar ctx={makeTurnTrackerCtx()} />,
    );
    expect(inactiveHtml).toContain('Strumenti turno');
    expect(inactiveHtml).toContain('Chiudi Round (R2)');
    expect(inactiveHtml).toContain('Tira Iniziativa e Avvia');

    const pausedHtml = renderToStaticMarkup(
      <ArenaTurnTrackerBar
        ctx={makeTurnTrackerCtx({
          activeTurnTracker: {
            active: true,
            round: 2,
            entries: [],
            activeTurnRefId: 'pk-1',
            freeplayPaused: true,
          },
          masterTurnBanner: {
            phase: 'paused',
            tone: 'warning',
            actionRequiredByMe: false,
            masterCanOverride: true,
            headlineIt: 'Tracker in pausa — Pikachu',
            subtextIt: 'Modalità libera attiva',
            actorRefId: 'pk-1',
            actorName: 'Pikachu',
            ownerLabel: 'Tua Squadra',
            actionsUsed: 2,
            maxActions: 5,
            actionPenaltyDice: 1,
            nextActionRequiredSuccesses: 2,
            needsAttackerSync: false,
            isMyControlledActor: true,
            primaryReactionPromptId: null,
          },
        })}
      />,
    );
    expect(pausedHtml).toContain('Riprendi Turni');
    expect(pausedHtml).toContain('Chiudi Round (R2)');
    expect(pausedHtml).toContain('Azioni 2/5');
    expect(pausedHtml).toContain('Dopo:');
    expect(pausedHtml).toContain('hidden rounded-md border px-2 py-0.5 font-bold sm:inline-flex');
    expect(pausedHtml).toContain('hidden sm:inline');
  });
});
