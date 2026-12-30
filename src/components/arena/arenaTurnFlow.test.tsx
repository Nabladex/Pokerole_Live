import {
  act,
  createElement,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { GameData } from '../../hooks/useGameData';
import {
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnDataOverlayForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import { resolveBattleSides } from '../../engine/multiBattle';
import { useArenaCaptureAndEscape } from './useArenaCaptureAndEscape';
import { useArenaTurnTracker } from './useArenaTurnTracker';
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
import {
  usePlayerArenaController,
  type PlayerArenaCtx,
} from '../playerArena/usePlayerArenaController';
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

describe('Inline attack feedback and auto-open fight panel', () => {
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
        actionsUsed: 0,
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

  it('tightens the mobile move list height and requests inline outcome scroll on attack', () => {
    const requestInlineOutcomeScroll = vi.fn();
    const p = makePlayerProps();
    const ctx = makePlayerCtx({
      panel: 'fight',
      requestInlineOutcomeScroll,
    });

    const html = renderToStaticMarkup(<FightMenuPanel p={p} ctx={ctx} />);
    expect(html).toContain('max-h-[15rem]');
    expect(html).toContain('sm:max-h-[26rem]');

    const tree = FightMenuPanel({ p, ctx });
    const buttons = collectButtons(tree);
    const useMoveBtn = buttons.find((b) =>
      extractText(b.props.children).includes('Usa Tuonoshock'),
    );
    expect(useMoveBtn).toBeDefined();
    useMoveBtn?.props.onClick?.();

    expect(p.onUseMove).toHaveBeenCalledTimes(1);
    expect(requestInlineOutcomeScroll).toHaveBeenCalledTimes(1);
    expect(ctx.setPanel).not.toHaveBeenCalled();
  });

  it('renders inline accuracy outcome, reaction buttons, resolve hit CTA, and exceptions checklist below the attack button', () => {
    const onChangeHitChecklist = vi.fn();
    const setHitExceptionsOpenScope = vi.fn();
    const p = makePlayerProps({
      accuracyResult: {
        hit: true,
        isCriticalHit: false,
        netSuccesses: 3,
        summaryText: '3 successi (Colpito!)',
        diceRoll: { dice: [6, 5, 4, 2], successes: 3 },
      } as unknown as PlayerArenaViewProps['accuracyResult'],
      hasClashMove: true,
      hitResolved: false,
      hitChecklist: {
        applyDamageAndRecoil: true,
        applyMoveEffectsAndChance: true,
        applyFieldDrainAndPivot: true,
        spendWillPoint: true,
        applyContactAndBerries: true,
      },
      onChangeHitChecklist,
    });
    const ctx = makePlayerCtx({
      panel: 'fight',
      hit: true,
      message: 'Pikachu usa Tuonoshock — 3 successi (Colpito!).',
      showGlobalReactionButtons: true,
      showHitExceptions: true,
      hitExceptionsScopeKey: '1:pk-1:thunder-shock:6,5,4,2:3',
      setHitExceptionsOpenScope,
      turnBanner: {
        ...makePlayerCtx().turnBanner,
        phase: 'resolve_hit',
      },
    });

    const html = renderToStaticMarkup(<FightMenuPanel p={p} ctx={ctx} />);
    const useBtnIdx = html.indexOf('Usa Tuonoshock');
    const outcomeIdx = html.indexOf('data-testid="fight-inline-outcome"');
    expect(useBtnIdx).toBeGreaterThan(-1);
    expect(outcomeIdx).toBeGreaterThan(useBtnIdx);
    expect(html).toContain('Pikachu usa Tuonoshock — 3 successi (Colpito!).');
    expect(html).toContain('⚡ Risolvi Colpo');
    expect(html).toContain('⚙️ Eccezioni');
    expect(html).toContain('Schiva');
    expect(html).toContain('Contrasta');
    expect(html).toContain('type="checkbox"');

    const tree = FightMenuPanel({ p, ctx });
    const buttons = collectButtons(tree);
    buttons
      .find((b) => extractText(b.props.children).includes('Risolvi Colpo'))
      ?.props.onClick?.();
    expect(p.onResolveHitOneTap).toHaveBeenCalledTimes(1);

    buttons
      .find((b) => extractText(b.props.children).includes('Eccezioni'))
      ?.props.onClick?.();
    expect(setHitExceptionsOpenScope).toHaveBeenCalledTimes(1);

    buttons
      .find((b) => extractText(b.props.children).includes('Schiva'))
      ?.props.onClick?.();
    expect(p.onReaction).toHaveBeenCalledWith('evasion');
  });

  it('renders resolved badge and turn handoff CTA inline after resolving the hit', () => {
    const p = makePlayerProps({
      arena: makeBaseArena(activeTracker),
      accuracyResult: {
        hit: true,
        isCriticalHit: false,
        netSuccesses: 2,
        summaryText: '2 successi',
        diceRoll: { dice: [6, 4], successes: 2 },
      } as unknown as PlayerArenaViewProps['accuracyResult'],
      hitResolved: true,
    });
    const ctx = makePlayerCtx({
      panel: 'fight',
      hit: true,
      message: 'Pikachu usa Tuonoshock — 2 successi!',
      turnTracker: activeTracker,
      canAdvanceTurn: true,
      nextTurnCombatantName: 'Charmander',
      nextTurnPreview: {
        nextActiveRefId: 'pk-foe',
        shouldEndRound: false,
      } as PlayerArenaCtx['nextTurnPreview'],
      turnBanner: {
        ...makePlayerCtx().turnBanner,
        phase: 'active_turn',
        needsAttackerSync: false,
      },
    });

    const html = renderToStaticMarkup(<FightMenuPanel p={p} ctx={ctx} />);
    expect(html).toContain('✅ Colpo risolto');
    expect(html).toContain('Passa a Charmander →');

    const tree = FightMenuPanel({ p, ctx });
    const buttons = collectButtons(tree);
    buttons
      .find((b) => extractText(b.props.children).includes('Passa a Charmander'))
      ?.props.onClick?.();
    expect(p.onCompleteTurn).toHaveBeenCalledTimes(1);
  });

  it('renders Chiudi Round inline when turnBanner phase is end_round', () => {
    const p = makePlayerProps({
      arena: makeBaseArena(activeTracker),
      accuracyResult: {
        hit: true,
        isCriticalHit: false,
        netSuccesses: 2,
        summaryText: '2 successi',
        diceRoll: { dice: [6, 4], successes: 2 },
      } as unknown as PlayerArenaViewProps['accuracyResult'],
      hitResolved: true,
    });
    const ctx = makePlayerCtx({
      panel: 'fight',
      hit: true,
      message: 'Pikachu usa Tuonoshock — 2 successi!',
      turnTracker: activeTracker,
      canAdvanceTurn: true,
      turnBanner: {
        ...makePlayerCtx().turnBanner,
        phase: 'end_round',
      },
    });

    const html = renderToStaticMarkup(<FightMenuPanel p={p} ctx={ctx} />);
    expect(html).toContain('🏁 Chiudi Round → Round 2');

    const tree = FightMenuPanel({ p, ctx });
    const buttons = collectButtons(tree);
    buttons
      .find((b) => extractText(b.props.children).includes('Chiudi Round'))
      ?.props.onClick?.();
    expect(p.onEndRound).toHaveBeenCalledTimes(1);
  });

  describe('usePlayerArenaController turn-start auto-open and scrollIntoView', () => {
    let prevWindow: unknown;
    let prevDocument: unknown;
    let prevNode: unknown;
    let prevElement: unknown;
    let prevHTMLElement: unknown;
    let prevIFrame: unknown;
    let prevSVG: unknown;
    let prevActFlag: unknown;

    class MiniNode {
      nodeType: number;
      nodeName: string;
      ownerDocument: MiniDocument;
      parentNode: MiniNode | null = null;
      childNodes: MiniNode[] = [];
      constructor(nodeType: number, nodeName: string, ownerDocument: MiniDocument) {
        this.nodeType = nodeType;
        this.nodeName = nodeName;
        this.ownerDocument = ownerDocument;
      }
      get firstChild(): MiniNode | null {
        return this.childNodes[0] ?? null;
      }
      appendChild<T extends MiniNode>(child: T): T {
        child.parentNode = this;
        this.childNodes.push(child);
        return child;
      }
      removeChild<T extends MiniNode>(child: T): T {
        const idx = this.childNodes.indexOf(child);
        if (idx >= 0) this.childNodes.splice(idx, 1);
        child.parentNode = null;
        return child;
      }
      insertBefore<T extends MiniNode>(child: T, ref: MiniNode | null): T {
        child.parentNode = this;
        const idx = ref ? this.childNodes.indexOf(ref) : -1;
        if (idx >= 0) this.childNodes.splice(idx, 0, child);
        else this.childNodes.push(child);
        return child;
      }
    }

    class MiniText extends MiniNode {
      nodeValue: string;
      constructor(text: string, ownerDocument: MiniDocument) {
        super(3, '#text', ownerDocument);
        this.nodeValue = text;
      }
    }

    class MiniElement extends MiniNode {
      tagName: string;
      style: Record<string, string> = {};
      attributes = new Map<string, string>();
      options: unknown[] = [];
      scrollIntoView = vi.fn();
      constructor(tagName: string, ownerDocument: MiniDocument) {
        super(1, tagName.toUpperCase(), ownerDocument);
        this.tagName = tagName.toUpperCase();
      }
      setAttribute(name: string, value: string): void {
        this.attributes.set(name, String(value));
      }
      removeAttribute(name: string): void {
        this.attributes.delete(name);
      }
      getAttribute(name: string): string | null {
        return this.attributes.get(name) ?? null;
      }
      addEventListener(): void {}
      removeEventListener(): void {}
      focus(): void {}
      blur(): void {}
    }

    class MiniIFrameElement extends MiniElement {}

    class MiniDocument extends MiniNode {
      documentElement: MiniElement;
      body: MiniElement;
      head: MiniElement;
      activeElement: MiniElement | null = null;
      defaultView: unknown = null;
      constructor() {
        super(9, '#document', null as unknown as MiniDocument);
        this.ownerDocument = this;
        this.documentElement = new MiniElement('html', this);
        this.head = new MiniElement('head', this);
        this.body = new MiniElement('body', this);
        this.documentElement.appendChild(this.head);
        this.documentElement.appendChild(this.body);
      }
      createElement(tagName: string): MiniElement {
        return new MiniElement(tagName, this);
      }
      createElementNS(_ns: string, tagName: string): MiniElement {
        return new MiniElement(tagName, this);
      }
      createTextNode(text: string): MiniText {
        return new MiniText(text, this);
      }
      addEventListener(): void {}
      removeEventListener(): void {}
    }

    beforeAll(() => {
      const g = globalThis as Record<string, unknown>;
      prevWindow = g.window;
      prevDocument = g.document;
      prevNode = g.Node;
      prevElement = g.Element;
      prevHTMLElement = g.HTMLElement;
      prevIFrame = g.HTMLIFrameElement;
      prevSVG = g.SVGElement;
      prevActFlag = g.IS_REACT_ACT_ENVIRONMENT;

      const doc = new MiniDocument();
      const win = {
        document: doc,
        Node: MiniNode,
        Element: MiniElement,
        HTMLElement: MiniElement,
        HTMLIFrameElement: MiniIFrameElement,
        SVGElement: MiniElement,
        addEventListener: () => {},
        removeEventListener: () => {},
      };
      doc.defaultView = win;

      g.window = win;
      g.document = doc;
      g.Node = MiniNode;
      g.Element = MiniElement;
      g.HTMLElement = MiniElement;
      g.HTMLIFrameElement = MiniIFrameElement;
      g.SVGElement = MiniElement;
      g.IS_REACT_ACT_ENVIRONMENT = true;
    });

    afterAll(() => {
      const g = globalThis as Record<string, unknown>;
      g.window = prevWindow;
      g.document = prevDocument;
      g.Node = prevNode;
      g.Element = prevElement;
      g.HTMLElement = prevHTMLElement;
      g.HTMLIFrameElement = prevIFrame;
      g.SVGElement = prevSVG;
      g.IS_REACT_ACT_ENVIRONMENT = prevActFlag;
    });

    function mountController(initialProps: PlayerArenaViewProps) {
      let latestCtx!: PlayerArenaCtx;
      function Harness({ props }: { props: PlayerArenaViewProps }) {
        latestCtx = usePlayerArenaController(props);
        return createElement('div');
      }
      const container = document.createElement('div');
      document.body.appendChild(container);
      const root: Root = createRoot(container);
      act(() => {
        root.render(createElement(Harness, { props: initialProps }));
      });
      return {
        get ctx() {
          return latestCtx;
        },
        rerender(nextProps: PlayerArenaViewProps) {
          act(() => {
            root.render(createElement(Harness, { props: nextProps }));
          });
        },
        unmount() {
          act(() => {
            root.unmount();
          });
        },
      };
    }

    function makeControllerProps(
      overrides: Partial<PlayerArenaViewProps> = {},
    ): PlayerArenaViewProps {
      const attacker = makePokemon('pk-1', 'pikachu', 'Pikachu', {
        knownMoveIds: ['thunder-shock'],
      });
      const ally = makePokemon('pk-2', 'charmander', 'Charmander', {
        knownMoveIds: ['thunder-shock'],
      });
      const foe = makePokemon('pk-foe', 'charmander', 'Foe', {
        isWild: true,
        knownMoveIds: ['thunder-shock'],
      });
      return makePlayerProps({
        arena: makeBaseArena(activeTracker),
        attacker,
        defender: foe,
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
        trainer: {
          name: 'Ash',
          rank: 'starter',
          money: 1500,
          badges: 0,
          inventory: {},
          megaCharges: 0,
        } as unknown as PlayerArenaViewProps['trainer'],
        activeWeather: 'none',
        ...overrides,
      });
    }

    it('auto-opens fight once per turn key and preserves manual tab switches across mid-turn phase changes', () => {
      const baseProps = makeControllerProps();
      const mounted = mountController(baseProps);

      try {
        expect(mounted.ctx.panel).toBe('fight');

        // Manually switch to BAG — stays BAG on re-render of the same turn
        act(() => {
          mounted.ctx.setPanel('bag');
        });
        expect(mounted.ctx.panel).toBe('bag');

        // Simulate mid-turn accuracy hit (resolve_hit) then hit resolved (back to active_turn)
        mounted.rerender({
          ...baseProps,
          accuracyResult: {
            hit: true,
            isCriticalHit: false,
            netSuccesses: 2,
            summaryText: '2 successi',
            diceRoll: { dice: [6, 5], successes: 2 },
          } as unknown as PlayerArenaViewProps['accuracyResult'],
          hitResolved: false,
        });
        expect(mounted.ctx.panel).toBe('bag');

        mounted.rerender({
          ...baseProps,
          accuracyResult: {
            hit: true,
            isCriticalHit: false,
            netSuccesses: 2,
            summaryText: '2 successi',
            diceRoll: { dice: [6, 5], successes: 2 },
          } as unknown as PlayerArenaViewProps['accuracyResult'],
          hitResolved: true,
        });
        expect(mounted.ctx.panel).toBe('bag');

        // Advance to Round 2 for pk-1 -> new turn key auto-opens fight again
        const round2Tracker: TurnTrackerState = {
          ...activeTracker,
          round: 2,
          activeTurnRefId: 'pk-1',
        };
        mounted.rerender({
          ...baseProps,
          arena: makeBaseArena(round2Tracker),
          accuracyResult: null,
          hitResolved: false,
        });
        expect(mounted.ctx.panel).toBe('fight');
      } finally {
        mounted.unmount();
      }
    });

    it('does not override pendingMasterRequest or forced KO switch and scrolls inline outcome into view on demand', () => {
      const baseProps = makeControllerProps({
        pendingMasterRequest: {
          id: 'req-1',
          kind: 'switch_pokemon',
          action: 'switch',
        } as unknown as PlayerArenaViewProps['pendingMasterRequest'],
        masterRequestFocusToken: 1,
      });

      const mounted = mountController(baseProps);
      try {
        expect(mounted.ctx.panel).toBe('team');

        // Smooth scroll into view when requestInlineOutcomeScroll is invoked
        const scrollSpy = vi.fn();
        mounted.ctx.inlineOutcomeRef.current = {
          scrollIntoView: scrollSpy,
        } as unknown as HTMLElement;
        act(() => {
          mounted.ctx.requestInlineOutcomeScroll();
        });
        expect(scrollSpy).toHaveBeenCalledWith({
          behavior: 'smooth',
          block: 'nearest',
        });
      } finally {
        mounted.unmount();
      }
    });

    describe('bilingual IT and EN localization for useArenaTurnTracker and useArenaCaptureAndEscape', () => {
      afterEach(() => {
        resetLanguageStoreForTests();
        resetEnMessagesForTests();
        resetEnDataOverlayForTests();
      });

      it('localizes trainer fallback, add/remove combatant logs, and Trick Room logs in useArenaTurnTracker', () => {
        for (const lang of ['it', 'en'] as const) {
          setLanguage(lang);
          setEnMessagesForTests(enMessages);

          const logCombatEvent = vi.fn();
          const appendCombatLog = vi.fn();
          const patchBattlefield = vi.fn();
          const pikachu = makePokemon('pk-1', 'pikachu', 'Pikachu');
        const activeTracker: TurnTrackerState = {
          active: true,
          freeplayPaused: false,
          round: 1,
          activeTurnRefId: 'pk-1',
          entries: [
            {
              refId: 'pk-1',
              displayName: 'Pikachu',
              side: 'players',
              baseInitiative: 4,
              initiativeDie: 3,
              initiativeTotal: 7,
              actionsUsed: 0,
              turnCompleted: false,
            },
          ],
        };

        let api!: ReturnType<typeof useArenaTurnTracker>;
        function Harness({ tracker }: { tracker: TurnTrackerState }) {
          api = useArenaTurnTracker({
            data: mockData,
            isLive: false,
            roomPlayerId: null,
            roomCombatants: [],
            groupedRoomCombatants: [],
            allLocalCombatants: [pikachu],
            team: [pikachu],
            wildRoster: [],
            trainer: {
              name: '   ',
              rank: 'starter',
              dexterity: 2,
              skills: { athletic: 1, alert: 1 },
            } as unknown as Parameters<typeof useArenaTurnTracker>[0]['trainer'],
            activeNpcRoster: [],
            activeNpcTrainer: null,
            activeArena: makeBaseArena(tracker),
            activeWeather: 'none',
            activeBattlefield: makeBaseBattlefield(),
            activeDefenseMode: 'videogame',
            activeTurnTracker: tracker,
            activeTurnEntry: tracker.entries[0] ?? null,
            isTrackerAutoCounting: true,
            attackerRefId: 'pk-1',
            defenderRefId: null,
            attackerCombatant: null,
            defenderCombatant: null,
            localAttacker: pikachu,
            localDefender: null,
            combatantsById: { 'pk-1': pikachu },
            battleSides: resolveBattleSides({
              attackerId: 'pk-1',
              defenderId: null,
              battlefield: makeBaseBattlefield(),
            }),
            trickRoomActive: false,
            patchBattlefield,
            resolveCombatantByRef: (id) => (id === 'pk-1' ? pikachu : null),
            patchLiveBattle: vi.fn(),
            logCombatEvent,
            onResetForNewBattle: vi.fn(),
            onResetForTurnJump: vi.fn(),
            setRoomTurnTracker: vi.fn(),
            applyTurnSelectionToArena: vi.fn(),
            appendCombatLog,
            adjustRoomCombatantActions: vi.fn(),
            setArenaTurnTracker: vi.fn(),
            setArenaActionNumber: vi.fn(),
            toggleArenaFreeplayPause: vi.fn(),
            enqueueRoomEntryAbilityPrompts: vi.fn(),
            enqueueEntryAbilityPrompts: vi.fn(),
          });
          return null;
        }

        const container = document.createElement('div');
        const root = createRoot(container);
        try {
          act(() => {
            root.render(createElement(Harness, { tracker: activeTracker }));
          });

          act(() => {
            api.handleAddCombatantToTracker('trainer:local');
          });
          expect(appendCombatLog).toHaveBeenLastCalledWith(
            'info',
            expect.stringContaining(
              lang === 'en'
                ? 'Trainer joins the turn order (Init.'
                : "Allenatore entra nell'ordine turni (Iniz.",
            ),
          );

          act(() => {
            api.handleRemoveCombatantFromTracker('pk-1');
          });
          expect(appendCombatLog).toHaveBeenLastCalledWith(
            'info',
            lang === 'en'
              ? '✖️ Pikachu removed from the turn bar.'
              : '✖️ Pikachu rimosso dalla barra turni.',
          );

          act(() => {
            api.handleToggleTrickRoom();
          });
          expect(appendCombatLog).toHaveBeenLastCalledWith(
            'info',
            lang === 'en'
              ? '🌀 Trick Room active: turn order reversed (slowest first)!'
              : '🌀 Distortozona attiva: ordine turni invertito (lenti prima)!',
          );

          act(() => {
            root.render(
              createElement(Harness, {
                tracker: { ...activeTracker, active: false, entries: [] },
              }),
            );
          });
          act(() => {
            api.handleToggleTrickRoom();
          });
          expect(logCombatEvent).toHaveBeenLastCalledWith(
            'info',
            lang === 'en'
              ? '🌀 Trick Room activated (initiative order reversed).'
              : '🌀 Distortozona attivata (ordine iniziativa invertito).',
          );
        } finally {
          act(() => {
            root.unmount();
          });
        }
      }
    });

    it('localizes empty-bag Poké Ball warning, PC Box transfer, and disobedience logs in useArenaCaptureAndEscape', async () => {
      setEnDataOverlayForTests({
        species: {},
        moves: {},
        abilities: {},
        items: { 'great-ball': { name: 'Great Ball' } },
      });

      for (const lang of ['it', 'en'] as const) {
        setLanguage(lang);
        setEnMessagesForTests(enMessages);

        const logCombatEvent = vi.fn();
        const attacker = makePokemon('pk-1', 'pikachu', 'Pikachu', {
          loyalty: 2,
          rank: 'starter',
        });
        const wildFoe = makePokemon('wild-1', 'charmander', 'WildCharmander', {
          isWild: true,
        });
        const caughtMon = makePokemon('caught-1', 'charmander', 'Charmander');
        const bf = makeBaseBattlefield();

        let api!: ReturnType<typeof useArenaCaptureAndEscape>;
        function Harness({
          captureResult,
        }: {
          captureResult: Parameters<
            typeof useArenaCaptureAndEscape
          >[0]['effectiveCaptureResult'];
        }) {
          api = useArenaCaptureAndEscape({
            isLive: false,
            uiRole: 'player',
            trainer: {
              name: 'Ash',
              rank: 'starter',
              inventory: [],
              pcBox: [],
            } as unknown as Parameters<
              typeof useArenaCaptureAndEscape
            >[0]['trainer'],
            team: [attacker],
            activeSceneClock: {
              timeOfDay: 'day',
              environment: 'open',
            } as unknown as Parameters<
              typeof useArenaCaptureAndEscape
            >[0]['activeSceneClock'],
            activeArena: makeBaseArena(),
            activeBattlefield: bf,
            activeDefenseMode: 'videogame',
            activeTurnTracker: {
              active: false,
              freeplayPaused: false,
              round: 1,
              activeTurnRefId: null,
              entries: [],
            },
            isTrackerAutoCounting: false,
            activeNpcTrainer: null,
            masterBattleOptions: { freePokeballs: false },
            attacker,
            defender: wildFoe,
            attackerRefId: 'pk-1',
            defenderRefId: 'wild-1',
            defenderSpecies: charmanderSpecies,
            speciesMap: mockData.speciesMap,
            attackerOwnerTrainer: {
              rank: 'starter',
              insight: 2,
              socialAttributes: {
                tough: 1,
                cool: 1,
                beauty: 1,
                cute: 1,
                clever: 1,
              },
            },
            combatantsById: { 'pk-1': attacker, 'wild-1': wildFoe },
            battleSides: resolveBattleSides({
              attackerId: 'pk-1',
              defenderId: 'wild-1',
              battlefield: bf,
            }),
            effectiveBallId: 'great-ball',
            effectiveCaptureResult: captureResult,
            setLastCapturedWildInfo: vi.fn(),
            updateTrainer: vi.fn(),
            incrementCombatantActions: vi.fn(),
            recordRoomBallFetch: vi.fn(),
            recordLocalBallFetch: vi.fn(),
            addRoomCaughtPokemon: vi.fn(async () => ({ ok: true })),
            removeRoomWild: vi.fn(),
            addCaughtOrObtainedPokemon: () => ({ destination: 'sent_to_pc' }),
            removeWildPokemon: vi.fn(),
            updateRoomBattlefield: vi.fn(),
            updateArenaBattlefield: vi.fn(),
            syncTurnTrackerUpdate: vi.fn(),
            patchLiveBattle: vi.fn(),
            logCombatEvent,
          });
          return null;
        }

        const container = document.createElement('div');
        const root = createRoot(container);
        try {
          act(() => {
            root.render(createElement(Harness, { captureResult: null }));
          });

          await act(async () => {
            await api.handleAttemptCapture();
          });
          expect(api.addedCaughtMsg).toContain(
            lang === 'en'
              ? 'No Great Ball left in your Bag!'
              : 'Nessuna Mega Ball disponibile nello Zaino!',
          );

          act(() => {
            api.handleRollCombatDisobedience();
          });
          expect(logCombatEvent).toHaveBeenLastCalledWith(
            'status',
            lang === 'en'
              ? 'Pikachu obeys normally (no check required).'
              : 'Pikachu obbedisce normalmente (nessun tiro richiesto).',
          );

          act(() => {
            root.render(
              createElement(Harness, {
                captureResult: {
                  outcome: 'caught',
                  caughtPokemon: caughtMon,
                  capturedWildInstanceId: 'wild-1',
                  capturedWildRefId: 'wild-1',
                } as unknown as Parameters<
                  typeof useArenaCaptureAndEscape
                >[0]['effectiveCaptureResult'],
              }),
            );
          });
          await act(async () => {
            await api.handleAddCaughtToTeam();
          });
          expect(api.addedCaughtMsg).toBe(
            lang === 'en'
              ? 'Team full (6/6): Charmander was sent to the PC Box!'
              : 'Squadra piena (6/6): Charmander è stato inviato al Box PC!',
          );
        } finally {
          act(() => {
            root.unmount();
          });
        }
      }
    });
    });

    describe('inline card initiative editor and promoted Delay Turn quick-action', () => {
      afterEach(() => {
        resetLanguageStoreForTests();
        resetEnMessagesForTests();
        resetEnDataOverlayForTests();
      });

      it('updates a single combatant initiative via 1d6 die pick or manual total override while preserving turn state and respecting Trick Room/delayed order', () => {
        for (const lang of ['it', 'en'] as const) {
          setLanguage(lang);
          setEnMessagesForTests(enMessages);

          const applyTurnSelectionToArena = vi.fn();
          const appendCombatLog = vi.fn();
          const setRoomTurnTracker = vi.fn();
          const pikachu = makePokemon('pk-1', 'pikachu', 'Pikachu');
          const charmander = makePokemon('pk-2', 'charmander', 'Charmander');
          const baseTracker: TurnTrackerState = {
            active: true,
            freeplayPaused: false,
            round: 1,
            activeTurnRefId: 'pk-2',
            entries: [
              {
                refId: 'pk-2',
                displayName: 'Charmander',
                side: 'foes',
                baseInitiative: 4,
                initiativeDie: 5,
                initiativeTotal: 9,
                actionsUsed: 2,
                turnCompleted: false,
                delayed: false,
              },
              {
                refId: 'pk-1',
                displayName: 'Pikachu',
                side: 'players',
                baseInitiative: 5,
                initiativeDie: 1,
                initiativeTotal: 6,
                actionsUsed: 1,
                turnCompleted: true,
                delayed: false,
              },
            ],
          };

          let api!: ReturnType<typeof useArenaTurnTracker>;
          function Harness({
            tracker,
            isLive = false,
            trickRoomActive = false,
          }: {
            tracker: TurnTrackerState;
            isLive?: boolean;
            trickRoomActive?: boolean;
          }) {
            api = useArenaTurnTracker({
              data: mockData,
              isLive,
              roomPlayerId: null,
              roomCombatants: [],
              groupedRoomCombatants: [],
              allLocalCombatants: [pikachu, charmander],
              team: [pikachu],
              wildRoster: [charmander],
              trainer: {
                name: 'Ash',
                rank: 'starter',
                dexterity: 2,
                skills: { athletic: 1, alert: 1 },
              } as unknown as Parameters<typeof useArenaTurnTracker>[0]['trainer'],
              activeNpcRoster: [],
              activeNpcTrainer: null,
              activeArena: makeBaseArena(tracker),
              activeWeather: 'none',
              activeBattlefield: {
                ...makeBaseBattlefield(),
                trickRoomActive,
              },
              activeDefenseMode: 'videogame',
              activeTurnTracker: tracker,
              activeTurnEntry: tracker.entries[0] ?? null,
              isTrackerAutoCounting: true,
              attackerRefId: 'pk-2',
              defenderRefId: 'pk-1',
              attackerCombatant: null,
              defenderCombatant: null,
              localAttacker: charmander,
              localDefender: pikachu,
              combatantsById: { 'pk-1': pikachu, 'pk-2': charmander },
              battleSides: resolveBattleSides({
                attackerId: 'pk-2',
                defenderId: 'pk-1',
                battlefield: makeBaseBattlefield(),
              }),
              trickRoomActive,
              patchBattlefield: vi.fn(),
              resolveCombatantByRef: (id) =>
                id === 'pk-1' ? pikachu : id === 'pk-2' ? charmander : null,
              patchLiveBattle: vi.fn(),
              logCombatEvent: vi.fn(),
              onResetForNewBattle: vi.fn(),
              onResetForTurnJump: vi.fn(),
              setRoomTurnTracker,
              applyTurnSelectionToArena,
              appendCombatLog,
              adjustRoomCombatantActions: vi.fn(),
              setArenaTurnTracker: vi.fn(),
              setArenaActionNumber: vi.fn(),
              toggleArenaFreeplayPause: vi.fn(),
              enqueueRoomEntryAbilityPrompts: vi.fn(),
              enqueueEntryAbilityPrompts: vi.fn(),
            });
            return null;
          }

          const container = document.createElement('div');
          const root = createRoot(container);
          try {
            act(() => {
              root.render(createElement(Harness, { tracker: baseTracker }));
            });

            // 1. Physical d6 roll (die = 6 => 5 + 6 = 11) re-sorts Pikachu ahead of Charmander
            act(() => {
              api.handleUpdateCombatantInitiative('pk-1', { initiativeDie: 6 });
            });
            expect(applyTurnSelectionToArena).toHaveBeenCalledTimes(1);
            const firstPayload = applyTurnSelectionToArena.mock.calls[0]?.[0] as {
              tracker: TurnTrackerState;
            };
            expect(firstPayload.tracker.entries.map((e) => e.refId)).toEqual([
              'pk-1',
              'pk-2',
            ]);
            expect(firstPayload.tracker.activeTurnRefId).toBe('pk-2');
            const updatedPika = firstPayload.tracker.entries[0];
            expect(updatedPika?.initiativeDie).toBe(6);
            expect(updatedPika?.initiativeTotal).toBe(11);
            expect(updatedPika?.actionsUsed).toBe(1);
            expect(updatedPika?.turnCompleted).toBe(true);
            expect(appendCombatLog).toHaveBeenLastCalledWith(
              'info',
              lang === 'en'
                ? "🎲 Pikachu's Initiative updated to 11 (5+6)."
                : '🎲 Iniziativa di Pikachu aggiornata a 11 (5+6).',
            );

            // 2. Non-finite values are ignored
            act(() => {
              api.handleUpdateCombatantInitiative('pk-1', {
                initiativeTotal: Number.NaN,
              });
            });
            expect(applyTurnSelectionToArena).toHaveBeenCalledTimes(1);

            // 3. Trick Room + delayed sorting + live Firestore sync via setRoomTurnTracker
            const delayedTracker: TurnTrackerState = {
              ...baseTracker,
              entries: [
                {
                  ...baseTracker.entries[0]!,
                  delayed: false,
                },
                {
                  ...baseTracker.entries[1]!,
                  turnCompleted: false,
                  delayed: true,
                },
              ],
            };
            act(() => {
              root.render(
                createElement(Harness, {
                  tracker: delayedTracker,
                  isLive: true,
                  trickRoomActive: true,
                }),
              );
            });
            act(() => {
              api.handleUpdateCombatantInitiative('pk-1', {
                initiativeTotal: -2,
              });
            });
            expect(setRoomTurnTracker).toHaveBeenCalledTimes(1);
            const livePayload = setRoomTurnTracker.mock.calls[0]?.[0] as {
              tracker: TurnTrackerState;
              logEntry?: { kind: string; text: string };
            };
            // Delayed Pikachu still sorts after non-delayed Charmander even under Trick Room
            expect(livePayload.tracker.entries.map((e) => e.refId)).toEqual([
              'pk-2',
              'pk-1',
            ]);
            expect(livePayload.tracker.entries[1]?.initiativeTotal).toBe(-2);
            expect(livePayload.tracker.entries[1]?.delayed).toBe(true);
            expect(livePayload.logEntry?.text).toBe(
              lang === 'en'
                ? "🎲 Pikachu's Initiative manually set to -2."
                : '🎲 Iniziativa di Pikachu impostata manualmente a -2.',
            );
          } finally {
            act(() => {
              root.unmount();
            });
          }
        }
      });

      it('promotes Delay Turn during active_turn and lets Masters edit initiative inline on one card at a time without triggering jump-to-turn', () => {
        setLanguage('it');
        const handleDelayActiveTurn = vi.fn();
        const handleJumpToTurn = vi.fn();
        const handleUpdateCombatantInitiative = vi.fn();

        const pikachu = makePokemon('pk-1', 'pikachu', 'Pikachu');
        const charmander = makePokemon('pk-2', 'charmander', 'Charmander');
        const entries: TurnTrackerState['entries'] = [
          {
            refId: 'pk-1',
            displayName: 'Pikachu',
            side: 'players',
            baseInitiative: 3,
            initiativeDie: 2,
            initiativeTotal: 5,
            actionsUsed: 0,
            turnCompleted: false,
            delayed: false,
          },
          {
            refId: 'pk-2',
            displayName: 'Charmander',
            side: 'foes',
            baseInitiative: 2,
            initiativeDie: 1,
            initiativeTotal: 3,
            actionsUsed: 0,
            turnCompleted: false,
            delayed: false,
          },
        ];
        const tracker: TurnTrackerState = {
          active: true,
          round: 1,
          entries,
          activeTurnRefId: 'pk-1',
          freeplayPaused: false,
        };

        const ctx = {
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
          activeArena: makeBaseArena(tracker),
          activeBattlefield: makeBaseBattlefield(),
          activeNpcRoster: [],
          roomCombatants: [],
          allLocalCombatants: [pikachu, charmander],
          attacker: pikachu,
          defender: charmander,
          attackerRefId: 'pk-1',
          defenderRefId: 'pk-2',
          attackerSpecies: pikachuSpecies,
          defenderSpecies: charmanderSpecies,
          activeTurnTracker: tracker,
          isTrackerAutoCounting: true,
          sortedTurnEntries: entries,
          activeTurnEntry: entries[0]!,
          attackerTurnEntry: entries[0]!,
          activeNpcTrainer: null,
          roomPlayersList: [],
          canAdvanceCurrentTurn: true,
          scheduleBannerScroll: vi.fn(),
          resolveTrainerEntryHp: vi.fn(() => null),
          resolveCombatantByRef: (id: string | null) =>
            id === 'pk-1' ? pikachu : id === 'pk-2' ? charmander : null,
          handleStartBattleRollInitiatives: vi.fn(),
          addCombatantRefId: '',
          setAddCombatantRefId: vi.fn(),
          switchLimitWarning: null,
          setSwitchLimitWarning: vi.fn(),
          hpByRefId: { 'pk-1': 6, 'pk-2': 6 },
          nextTurnPreview: {
            nextActiveRefId: 'pk-2',
            shouldEndRound: false,
          },
          handleToggleTrickRoom: vi.fn(),
          handleToggleFreeplayPause: vi.fn(),
          handleAddCombatantToTracker: vi.fn(),
          handleRemoveCombatantFromTracker: vi.fn(),
          handleAdjustTrackerActions: vi.fn(),
          handleUpdateCombatantInitiative,
          handleDelayActiveTurn,
          handleJumpToTurn,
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
            phase: 'active_turn',
            tone: 'active',
            actionRequiredByMe: true,
            masterCanOverride: true,
            headlineIt: 'È il turno di Pikachu (Round 1)',
            subtextIt: '',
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
          masterBannerTone: {
            container: '',
            dot: '',
            badge: '',
          },
          trickRoomActive: false,
        } as unknown as ArenaTurnTrackerBarCtx;

        const getNodeText = (node: Node): string => {
          if (node.nodeType === 3) {
            return (node as unknown as { nodeValue?: string }).nodeValue ?? '';
          }
          const ownText = (node as unknown as { textContent?: string })
            .textContent;
          if (typeof ownText === 'string' && ownText.length > 0) {
            return ownText;
          }
          return Array.from(node.childNodes).map(getNodeText).join('');
        };

        const getReactProps = (el: Element): Record<string, unknown> => {
          const key = Object.keys(el).find((k) =>
            k.startsWith('__reactProps$'),
          );
          return key
            ? ((el as unknown as Record<string, unknown>)[key] as Record<
                string,
                unknown
              >)
            : {};
        };

        const clickElement = (el: Element) => {
          const onClick = getReactProps(el).onClick as
            | ((ev: unknown) => void)
            | undefined;
          expect(typeof onClick).toBe('function');
          onClick?.({});
        };

        const findElements = (
          rootEl: Element,
          predicate: (el: Element) => boolean,
        ): Element[] => {
          const out: Element[] = [];
          const walk = (node: Node) => {
            if (node.nodeType === 1) {
              const el = node as Element;
              if (predicate(el)) out.push(el);
            }
            for (const child of Array.from(node.childNodes)) {
              walk(child);
            }
          };
          walk(rootEl);
          return out;
        };

        const container = document.createElement('div');
        const root = createRoot(container);
        try {
          act(() => {
            root.render(createElement(ArenaTurnTrackerBar, { ctx }));
          });

          // 1. Promoted Delay Turn button is outside <details> and fires handleDelayActiveTurn in 1 click
          const delayButtons = findElements(
            container,
            (el) =>
              el.tagName === 'BUTTON' &&
              getNodeText(el).includes('Ritarda Turno'),
          );
          expect(delayButtons).toHaveLength(1);
          const detailsEls = findElements(
            container,
            (el) => el.tagName === 'DETAILS',
          );
          expect(detailsEls).toHaveLength(1);
          const delayInDetails = findElements(
            detailsEls[0]!,
            (el) =>
              el.tagName === 'BUTTON' &&
              getNodeText(el).includes('Ritarda Turno'),
          );
          expect(delayInDetails).toHaveLength(0);

          act(() => {
            clickElement(delayButtons[0]!);
          });
          expect(handleDelayActiveTurn).toHaveBeenCalledTimes(1);

          // 2. Clicking Pikachu's Init pill opens inline editor without triggering handleJumpToTurn
          const initButtons = findElements(
            container,
            (el) =>
              el.tagName === 'BUTTON' && getNodeText(el).includes('Iniz.'),
          );
          expect(initButtons).toHaveLength(2);
          act(() => {
            clickElement(initButtons[0]!);
          });
          expect(handleJumpToTurn).not.toHaveBeenCalled();

          const getOpenEditors = () =>
            findElements(
              container,
              (el) =>
                el.tagName === 'SECTION' &&
                (el.getAttribute('aria-label') ?? '').includes(
                  'Editor iniziativa',
                ),
            );
          expect(getOpenEditors()).toHaveLength(1);

          // 3. Clicking die "6" updates initiativeDie = 6
          const die6Btn = findElements(
            getOpenEditors()[0]!,
            (el) => el.tagName === 'BUTTON' && getNodeText(el).trim() === '6',
          )[0];
          expect(die6Btn).toBeDefined();
          act(() => {
            clickElement(die6Btn!);
          });
          expect(handleUpdateCombatantInitiative).toHaveBeenLastCalledWith(
            'pk-1',
            { initiativeDie: 6 },
          );

          // 4. Clicking -1 and +1 steppers adjust initiativeTotal
          const decBtn = findElements(
            getOpenEditors()[0]!,
            (el) =>
              el.tagName === 'BUTTON' &&
              (el.getAttribute('aria-label') ?? '').includes('(-1)'),
          )[0];
          const incBtn = findElements(
            getOpenEditors()[0]!,
            (el) =>
              el.tagName === 'BUTTON' &&
              (el.getAttribute('aria-label') ?? '').includes('(+1)'),
          )[0];
          act(() => {
            clickElement(decBtn!);
          });
          expect(handleUpdateCombatantInitiative).toHaveBeenLastCalledWith(
            'pk-1',
            { initiativeTotal: 4 },
          );
          act(() => {
            clickElement(incBtn!);
          });
          expect(handleUpdateCombatantInitiative).toHaveBeenLastCalledWith(
            'pk-1',
            { initiativeTotal: 6 },
          );

          // 4b. Numeric input commits arbitrary Master total override on Enter
          const totalInput = findElements(
            getOpenEditors()[0]!,
            (el) => el.tagName === 'INPUT',
          )[0];
          expect(totalInput).toBeDefined();
          act(() => {
            const onKeyDown = getReactProps(totalInput!).onKeyDown as
              | ((ev: unknown) => void)
              | undefined;
            onKeyDown?.({ key: 'Enter', currentTarget: { value: '14' } });
          });
          expect(handleUpdateCombatantInitiative).toHaveBeenLastCalledWith(
            'pk-1',
            { initiativeTotal: 14 },
          );

          // 5. Opening Charmander's Init pill collapses Pikachu's editor (at most 1 expanded)
          act(() => {
            clickElement(initButtons[1]!);
          });
          const editorsAfterSwitch = getOpenEditors();
          expect(editorsAfterSwitch).toHaveLength(1);
          expect(editorsAfterSwitch[0]?.getAttribute('aria-label')).toContain(
            'Charmander',
          );

          // 6. Clicking Done ("Fatto") closes the editor
          const doneBtn = findElements(
            editorsAfterSwitch[0]!,
            (el) =>
              el.tagName === 'BUTTON' && getNodeText(el).includes('Fatto'),
          )[0];
          act(() => {
            clickElement(doneBtn!);
          });
          expect(getOpenEditors()).toHaveLength(0);

          // 7. Clicking Pikachu's name still triggers handleJumpToTurn
          const pikaJumpBtn = findElements(
            container,
            (el) =>
              el.tagName === 'BUTTON' &&
              getNodeText(el).includes('Pikachu') &&
              !getNodeText(el).includes('Iniz.'),
          )[0];
          expect(pikaJumpBtn).toBeDefined();
          act(() => {
            clickElement(pikaJumpBtn!);
          });
          expect(handleJumpToTurn).toHaveBeenCalledWith('pk-1');
        } finally {
          act(() => {
            root.unmount();
          });
        }
      });
    });
  });
});
