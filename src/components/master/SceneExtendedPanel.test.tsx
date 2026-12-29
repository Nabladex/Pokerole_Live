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

import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';

vi.mock('../../store/useRoomStore', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../store/useRoomStore')>();
  const orig = mod.useRoomStore;
  const wrapped = ((
    selector?: (s: ReturnType<typeof orig.getState>) => unknown,
  ) => {
    const state = orig.getState();
    return selector ? selector(state) : state;
  }) as typeof orig;
  Object.assign(wrapped, orig);
  return { ...mod, useRoomStore: wrapped };
});

vi.mock('../../store/useGameStore', async (importOriginal) => {
  const mod = await importOriginal<typeof import('../../store/useGameStore')>();
  const orig = mod.useGameStore;
  const wrapped = ((
    selector?: (s: ReturnType<typeof orig.getState>) => unknown,
  ) => {
    const state = orig.getState();
    return selector ? selector(state) : state;
  }) as typeof orig;
  Object.assign(wrapped, orig);
  return { ...mod, useGameStore: wrapped };
});
import {
  addExtendedCheckContribution,
  createExtendedCheck,
  MAX_EXTENDED_CHECK_DICE,
} from '../../engine/outOfCombat';
import type { GameData } from '../../hooks/useGameData';
import type { RoomDocument } from '../../services/roomHelpers';
import { applyExtendedCheckContributionInRoomDoc } from '../../services/roomHelpers/progression';
import { startLocalExtendedCheck } from '../../store/actions/progressionActions';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type { ExtendedCheckState } from '../../types';
import {
  SceneExtendedPanel,
  type SceneExtendedPanelProps,
} from './SceneExtendedPanel';
import {
  useMasterTabController,
  type MasterTabCtx,
} from './useMasterTabController';

const MINIMAL_GAME_DATA: GameData = {
  pokedex: [],
  speciesMap: {},
  moves: [],
  movesMap: {},
  typeChart: {} as GameData['typeChart'],
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
};

function makeActiveCheck(
  overrides: Partial<ExtendedCheckState> = {},
): ExtendedCheckState {
  return {
    id: 'ext-1',
    title: 'Attraversare la Bufera',
    suggestedAttribute: 'Intuito',
    suggestedSkill: 'Sopravvivenza',
    targetSuccesses: 6,
    currentSuccesses: 2,
    currentRound: 1,
    status: 'active',
    contributions: [
      {
        id: 'c-manual',
        playerId: 'local-master',
        playerName: 'Master',
        actorName: 'Guida Alpina (PNG)',
        successes: 2,
        diceRolled: 0,
        round: 1,
        note: 'Dadi fisici',
        timestamp: 1000,
      },
    ],
    createdAt: 900,
    ...overrides,
  };
}

function makePanelProps(
  overrides: Partial<SceneExtendedPanelProps> = {},
): SceneExtendedPanelProps {
  return {
    activeExtendedCheck: makeActiveCheck(),
    extCheckPanelOpen: true,
    extDescription: '',
    extMaxRounds: '',
    extSuggestedAttr: '',
    extSuggestedSkill: '',
    extTargetSuccesses: 6,
    extTitle: '',
    handleAddExtendedCheckContribution: vi.fn(async () => true),
    handleAdvanceExtendedCheckRound: vi.fn(async () => {}),
    handleClearExtendedCheck: vi.fn(async () => {}),
    handleCloseExtendedCheck: vi.fn(async () => {}),
    handleStartExtendedCheck: vi.fn(async () => {}),
    isActionBusy: () => false,
    isLive: false,
    setExtCheckPanelOpen: vi.fn(),
    setExtDescription: vi.fn(),
    setExtMaxRounds: vi.fn(),
    setExtSuggestedAttr: vi.fn(),
    setExtSuggestedSkill: vi.fn(),
    setExtTargetSuccesses: vi.fn(),
    setExtTitle: vi.fn(),
    ...overrides,
  };
}

function makeMinimalRoomDoc(check: ExtendedCheckState): RoomDocument {
  return {
    schemaVersion: 3,
    roomCode: 'ABCD',
    hostPlayerId: 'master-1',
    createdAt: 100,
    updatedAt: 100,
    defenseMode: 'videogame',
    weather: 'clear',
    players: {},
    wildRoster: [],
    npcRoster: [],
    arena: {
      round: 1,
      combatLog: [],
    } as unknown as RoomDocument['arena'],
    extendedCheck: check,
  } as unknown as RoomDocument;
}

describe('SceneExtendedPanel — inline Master contribution strip', () => {
  beforeEach(() => {
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      playerId: '',
      roomDoc: null,
      errorMessage: null,
    });
    useGameStore.setState((prev) => ({
      extendedCheck: null,
      arena: {
        ...prev.arena,
        combatLog: [],
      },
    }));
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  it('renders inline contribution strip when active and displays Manuale for diceRolled === 0', () => {
    const html = renderToStaticMarkup(
      <SceneExtendedPanel
        {...makePanelProps({
          activeExtendedCheck: makeActiveCheck({
            contributions: [
              {
                id: 'c-manual',
                playerId: 'local-master',
                playerName: 'Master',
                actorName: 'Guida Alpina (PNG)',
                successes: 2,
                diceRolled: 0,
                round: 1,
                note: 'Dadi fisici',
                timestamp: 1000,
              },
              {
                id: 'c-dice',
                playerId: 'p-1',
                playerName: 'Red',
                actorName: 'Pikachu',
                successes: 1,
                diceRolled: 4,
                round: 1,
                timestamp: 1010,
              },
            ],
          }),
        })}
      />,
    );

    expect(html).toContain('Contributo rapido Master');
    expect(html).toContain('+1');
    expect(html).toContain('+2');
    expect(html).toContain('+3');
    expect(html).toContain('Attore / PNG');
    expect(html).toContain('Successi');
    expect(html).toContain('Dadi (opz.)');
    expect(html).toContain('Nota (opz.)');
    expect(html).toContain('Registra contributo');
    expect(html).toContain('Manuale • R1');
    expect(html).not.toContain('0d6 • R1');
    expect(html).toContain('4d6 • R1');
  });

  it('hides the inline contribution strip when check status is succeeded or failed', () => {
    const succeededHtml = renderToStaticMarkup(
      <SceneExtendedPanel
        {...makePanelProps({
          activeExtendedCheck: makeActiveCheck({ status: 'succeeded' }),
        })}
      />,
    );
    expect(succeededHtml).not.toContain('Contributo rapido Master');
    expect(succeededHtml).not.toContain('Registra contributo');

    const failedHtml = renderToStaticMarkup(
      <SceneExtendedPanel
        {...makePanelProps({
          activeExtendedCheck: makeActiveCheck({ status: 'failed' }),
        })}
      />,
    );
    expect(failedHtml).not.toContain('Contributo rapido Master');
    expect(failedHtml).not.toContain('Registra contributo');
  });

  it('disables inline contribution controls while ext-contrib is busy', () => {
    const html = renderToStaticMarkup(
      <SceneExtendedPanel
        {...makePanelProps({
          isActionBusy: (key: string) => key === 'ext-contrib',
        })}
      />,
    );

    expect(html).toContain('Contributo rapido Master');
    expect(html).toMatch(/disabled=""[^>]*>\+1<\/button>/);
    expect(html).toMatch(/disabled=""[^>]*>Registra contributo<\/button>/);
  });

  it('allows manual zero-dice overrides up to MAX_EXTENDED_CHECK_DICE in engine and room helper', () => {
    let check = createExtendedCheck({
      title: 'Attraversare la Bufera',
      targetSuccesses: 5,
      now: 1000,
    });

    // Manual override with diceRolled = 0 and successes = 3
    check = addExtendedCheckContribution(check, {
      playerId: 'local-master',
      playerName: 'Master',
      actorName: 'Master',
      successes: 3,
      diceRolled: 0,
      note: 'Dadi fisici',
      timestamp: 1010,
    });
    expect(check.currentSuccesses).toBe(3);
    expect(check.status).toBe('active');
    expect(check.contributions[0]?.diceRolled).toBe(0);
    expect(check.contributions[0]?.successes).toBe(3);

    // Second manual override auto-completes at targetSuccesses
    check = addExtendedCheckContribution(check, {
      playerId: 'local-master',
      playerName: 'Master',
      actorName: 'Guida Alpina (PNG)',
      successes: 3,
      diceRolled: 0,
      timestamp: 1020,
    });
    expect(check.currentSuccesses).toBe(6);
    expect(check.status).toBe('succeeded');
    expect(check.closedAt).toBe(1020);

    // Manual override caps successes at MAX_EXTENDED_CHECK_DICE (30)
    const bigCheck = createExtendedCheck({
      title: 'Prova Epica',
      targetSuccesses: 50,
      now: 2000,
    });
    const cappedManual = addExtendedCheckContribution(bigCheck, {
      playerId: 'local-master',
      playerName: 'Master',
      actorName: 'Master',
      successes: 99,
      diceRolled: 0,
      timestamp: 2010,
    });
    expect(cappedManual.currentSuccesses).toBe(MAX_EXTENDED_CHECK_DICE);

    // Non-zero diceRolled still clamps successes to diceRolled
    const diceClamped = addExtendedCheckContribution(bigCheck, {
      playerId: 'p1',
      playerName: 'Red',
      actorName: 'Pikachu',
      successes: 8,
      diceRolled: 4,
      timestamp: 2020,
    });
    expect(diceClamped.currentSuccesses).toBe(4);

    // Room helper mirrors zero-dice manual override and auto-completion
    const roomCheck = createExtendedCheck({
      title: 'Bufera Live',
      targetSuccesses: 3,
      now: 3000,
    });
    const roomRes = applyExtendedCheckContributionInRoomDoc(
      makeMinimalRoomDoc(roomCheck),
      {
        playerId: 'master-1',
        playerName: 'Master',
        actorName: 'Guida Alpina (PNG)',
        successes: 3,
        diceRolled: 0,
        note: 'Azione PNG',
      },
      3010,
    );
    expect(roomRes.ok).toBe(true);
    expect(roomRes.extendedCheck?.currentSuccesses).toBe(3);
    expect(roomRes.extendedCheck?.status).toBe('succeeded');
    expect(roomRes.extendedCheck?.contributions[0]?.diceRolled).toBe(0);
    expect(roomRes.extendedCheck?.contributions[0]?.successes).toBe(3);
  });

  it('routes handleAddExtendedCheckContribution to local store and combat log in local mode', async () => {
    startLocalExtendedCheck({
      title: 'Attraversare la Bufera',
      targetSuccesses: 5,
    });

    let captured: MasterTabCtx | null = null;
    function ControllerHarness() {
      captured = useMasterTabController(MINIMAL_GAME_DATA);
      return null;
    }

    renderToStaticMarkup(<ControllerHarness />);
    expect(captured).not.toBeNull();

    // Quick-add +2 with default actor (Master)
    const ok1 = await captured!.handleAddExtendedCheckContribution({
      successes: 2,
      diceRolled: 0,
    });
    expect(ok1).toBe(true);

    const after1 = useGameStore.getState();
    expect(after1.extendedCheck?.currentSuccesses).toBe(2);
    expect(after1.extendedCheck?.status).toBe('active');
    expect(after1.extendedCheck?.contributions[0]?.actorName).toBe('Master');
    expect(after1.extendedCheck?.contributions[0]?.diceRolled).toBe(0);
    expect(after1.arena.combatLog[0]?.text).toContain('Master');
    expect(after1.arena.combatLog[0]?.text).toContain('+2 successi');

    // Re-capture with updated activeExtendedCheck and submit custom NPC contribution to auto-complete
    renderToStaticMarkup(<ControllerHarness />);
    const ok2 = await captured!.handleAddExtendedCheckContribution({
      actorName: 'Guida Alpina (PNG)',
      successes: 4,
      diceRolled: 6,
      note: 'Apre il sentiero',
    });
    expect(ok2).toBe(true);

    const after2 = useGameStore.getState();
    expect(after2.extendedCheck?.currentSuccesses).toBe(6);
    expect(after2.extendedCheck?.status).toBe('succeeded');
    expect(after2.extendedCheck?.contributions[1]?.actorName).toBe(
      'Guida Alpina (PNG)',
    );
    expect(after2.extendedCheck?.contributions[1]?.diceRolled).toBe(6);
    expect(after2.extendedCheck?.contributions[1]?.note).toBe(
      'Apre il sentiero',
    );
    expect(after2.arena.combatLog[0]?.text).toContain('Obiettivo raggiunto');
  });

  it('routes handleAddExtendedCheckContribution to submitRoomExtendedCheckContribution in live mode', async () => {
    const activeCheck = makeActiveCheck({ currentSuccesses: 2, targetSuccesses: 6 });
    const updatedCheck: ExtendedCheckState = {
      ...activeCheck,
      currentSuccesses: 5,
    };
    const submitRoomMock = vi.fn(async () => updatedCheck);

    useRoomStore.setState({
      status: 'connected',
      roomCode: 'ROOM1',
      role: 'master',
      playerId: 'master-uid',
      roomDoc: makeMinimalRoomDoc(activeCheck),
      submitRoomExtendedCheckContribution: submitRoomMock,
    });

    let captured: MasterTabCtx | null = null;
    function ControllerHarness() {
      captured = useMasterTabController(MINIMAL_GAME_DATA);
      return null;
    }

    renderToStaticMarkup(<ControllerHarness />);
    expect(captured).not.toBeNull();

    const ok = await captured!.handleAddExtendedCheckContribution({
      actorName: 'Guida Alpina (PNG)',
      successes: 3,
      diceRolled: 0,
      note: 'Dadi fisici',
    });

    expect(ok).toBe(true);
    expect(submitRoomMock).toHaveBeenCalledTimes(1);
    expect(submitRoomMock).toHaveBeenCalledWith({
      playerId: 'master-uid',
      playerName: 'Master',
      actorName: 'Guida Alpina (PNG)',
      successes: 3,
      diceRolled: 0,
      note: 'Dadi fisici',
    });
  });

  it('renders localized English and Italian copy for create form, active check, status badges, and contributions', () => {
    setEnMessagesForTests(enMessages);
    setLanguage('en');

    const emptyEnHtml = renderToStaticMarkup(
      <SceneExtendedPanel
        {...makePanelProps({
          activeExtendedCheck: null,
          isLive: true,
        })}
      />,
    );
    expect(emptyEnHtml).toContain('Live Group Extended Checks');
    expect(emptyEnHtml).toContain('Start Extended Check');
    expect(emptyEnHtml).toContain('Target successes:');
    expect(emptyEnHtml).toContain('Round limit:');
    expect(emptyEnHtml).not.toContain('Prove Estese');

    const activeEnHtml = renderToStaticMarkup(
      <SceneExtendedPanel {...makePanelProps()} />,
    );
    expect(activeEnHtml).toContain('Group Extended Checks (Local)');
    expect(activeEnHtml).toContain('In Progress');
    expect(activeEnHtml).toContain('Quick Master Contribution');
    expect(activeEnHtml).toContain('Actor / NPC');
    expect(activeEnHtml).toContain('Successes');
    expect(activeEnHtml).toContain('Dice (opt.)');
    expect(activeEnHtml).toContain('Note (opt.)');
    expect(activeEnHtml).toContain('Record contribution');
    expect(activeEnHtml).toContain('Manual • R1');
    expect(activeEnHtml).toContain('+1 Round');
    expect(activeEnHtml).toContain('Mark Succeeded');
    expect(activeEnHtml).toContain('Mark Failed');
    expect(activeEnHtml).toContain('Remove Check');
    expect(activeEnHtml).not.toContain('Contributo rapido Master');
    expect(activeEnHtml).not.toContain('Manuale • R1');

    const succeededEnHtml = renderToStaticMarkup(
      <SceneExtendedPanel
        {...makePanelProps({
          activeExtendedCheck: makeActiveCheck({ status: 'succeeded' }),
        })}
      />,
    );
    expect(succeededEnHtml).toContain('Succeeded');

    const failedEnHtml = renderToStaticMarkup(
      <SceneExtendedPanel
        {...makePanelProps({
          activeExtendedCheck: makeActiveCheck({ status: 'failed' }),
        })}
      />,
    );
    expect(failedEnHtml).toContain('Failed');

    setLanguage('it');
    const activeItHtml = renderToStaticMarkup(
      <SceneExtendedPanel {...makePanelProps()} />,
    );
    expect(activeItHtml).toContain('Prove Estese di Gruppo (Locale)');
    expect(activeItHtml).toContain('In corso');
    expect(activeItHtml).toContain('Contributo rapido Master');
    expect(activeItHtml).toContain('Manuale • R1');
  });
});
