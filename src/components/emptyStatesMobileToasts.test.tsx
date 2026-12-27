import { isValidElement, type ReactElement, type ReactNode } from 'react';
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

vi.mock('../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useRoomStore')>();
  const bound = Object.assign(
    <T,>(
      selector?: (state: ReturnType<typeof actual.useRoomStore.getState>) => T,
    ) => {
      const state = actual.useRoomStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useRoomStore,
  );
  return { ...actual, useRoomStore: bound };
});

import type { GameData } from '../hooks/useGameData';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import { ArenaIdleScreen } from './arena/ArenaIdleScreen';
import { CampaignJournalDialog } from './CampaignJournalDialog';
import { ContestView } from './ContestView';
import {
  MasterStickyHeader,
  type MasterStickyHeaderProps,
} from './master/MasterStickyHeader';
import { NpcRosterPanel, type NpcRosterPanelProps } from './master/NpcRosterPanel';
import { WildSavedPanel, type WildSavedPanelProps } from './master/WildSavedPanel';
import { ShopBagDialog } from './ShopBagDialog';
import { PcBoxSubTab } from './team/PcBoxSubTab';
import type { TeamTabCtx } from './team/useTeamTabController';

import arenaIdleScreenSource from './arena/ArenaIdleScreen.tsx?raw';
import campaignJournalSource from './CampaignJournalDialog.tsx?raw';
import contestViewSource from './ContestView.tsx?raw';
import masterControllerSource from './master/useMasterTabController.ts?raw';
import navbarSource from './Navbar.tsx?raw';
import shopBagDialogSource from './ShopBagDialog.tsx?raw';

type ButtonElement = ReactElement<{
  children?: ReactNode;
  onClick?: () => void;
  type?: string;
}>;

function collectButtons(node: ReactNode, out: ButtonElement[] = []): ButtonElement[] {
  if (!node || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
    return out;
  }
  if (Array.isArray(node)) {
    for (const child of node) collectButtons(child, out);
    return out;
  }
  if (isValidElement(node)) {
    if (node.type === 'button') {
      out.push(node as ButtonElement);
    }
    const props = node.props as { children?: ReactNode };
    if (props?.children) {
      collectButtons(props.children, out);
    }
  }
  return out;
}

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join('');
  if (isValidElement(node)) {
    const props = node.props as { children?: ReactNode };
    return extractText(props?.children);
  }
  return '';
}

const EMPTY_GAME_DATA = {
  pokedex: [],
  speciesMap: {},
  moves: [],
  movesMap: {},
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
  natures: [],
  naturesMap: {},
  typeChart: {},
} as unknown as GameData;

const initialGameState = useGameStore.getState();
const initialRoomState = useRoomStore.getState();

beforeEach(() => {
  useGameStore.setState(initialGameState, true);
  useRoomStore.setState(initialRoomState, true);
});

describe('Empty-state direct CTAs and fixed mobile toasts', () => {
  it('Req 1: ShopBagDialog empty Bag renders Apri Pokémarket button wired to setTab("shop")', () => {
    const html = renderToStaticMarkup(
      <ShopBagDialog
        open={true}
        onClose={vi.fn()}
        data={EMPTY_GAME_DATA}
        initialTab="bag"
      />,
    );

    expect(html).toContain('Apri Pokémarket');
    expect(shopBagDialogSource).toContain("onClick={() => setTab('shop')}");
  });

  it('Req 2: CampaignJournalDialog shows Master journal CTA for Masters and hides it for Players', () => {
    useGameStore.setState({
      uiRole: 'master',
      campaignJournal: {
        pinnedSummary: '',
        objectives: [],
        entries: [],
        updatedAt: 0,
      },
    });
    const masterLocalHtml = renderToStaticMarkup(
      <CampaignJournalDialog open={true} onClose={vi.fn()} />,
    );
    expect(masterLocalHtml).toContain('Apri Diario nel Pannello Master');

    useRoomStore.setState({
      roomCode: 'ROOM01',
      status: 'connected',
      role: 'player',
      roomDoc: {
        campaignJournal: { pinnedSummary: '', objectives: [], entries: [] },
      } as never,
    });
    const livePlayerHtml = renderToStaticMarkup(
      <CampaignJournalDialog open={true} onClose={vi.fn()} />,
    );
    expect(livePlayerHtml).not.toContain('Apri Diario nel Pannello Master');

    useRoomStore.setState({ role: 'master' });
    const liveMasterHtml = renderToStaticMarkup(
      <CampaignJournalDialog open={true} onClose={vi.fn()} />,
    );
    expect(liveMasterHtml).toContain('Apri Diario nel Pannello Master');

    expect(campaignJournalSource).toContain("setPendingMasterSection('journal')");
    expect(campaignJournalSource).toContain("setActiveTab('master')");
    expect(masterControllerSource).toContain("section === 'journal'");
    expect(masterControllerSource).toContain("setSceneSubTab('journal')");
    expect(masterControllerSource).toContain("section === 'npc'");
    expect(masterControllerSource).toContain("setNpcSubTab('roster')");
  });

  it('Req 3: PcBoxSubTab empty state renders Torna alla Squadra button and invokes setActiveSubTab("squadra")', () => {
    const setActiveSubTab = vi.fn();
    const ctx = {
      activeArenaInstanceIds: new Set<string>(),
      activeDefenseMode: 'standard',
      box: [],
      confirmReleaseBoxId: null,
      effectiveSubTab: 'box',
      handleReleaseFromBox: vi.fn(),
      handleSwapWithBox: vi.fn(),
      handleWithdrawFromBox: vi.fn(),
      pcBoxBusy: false,
      setActiveSubTab,
      setConfirmReleaseBoxId: vi.fn(),
      setSwapTargetBoxId: vi.fn(),
      swapTargetBoxId: null,
      team: [],
    } as unknown as TeamTabCtx;

    const tree = PcBoxSubTab({ ctx, data: EMPTY_GAME_DATA });
    const buttons = collectButtons(tree);
    const backBtn = buttons.find((b) =>
      extractText(b.props.children).includes('Torna alla Squadra'),
    );
    expect(backBtn).toBeDefined();
    backBtn?.props.onClick?.();
    expect(setActiveSubTab).toHaveBeenCalledWith('squadra');
  });

  it('Req 4: ContestView empty player team renders Vai alla Squadra CTA wired to setActiveTab("team")', () => {
    useRoomStore.setState({
      roomCode: 'LIVE99',
      status: 'connected',
      role: 'player',
      playerId: 'p1',
      roomDoc: {
        activeContest: null,
        players: {
          p1: {
            playerId: 'p1',
            trainerName: 'Ash',
            team: [],
          },
        },
      } as never,
    });

    const html = renderToStaticMarkup(<ContestView data={EMPTY_GAME_DATA} />);
    expect(html).toContain('Nessun Pokémon nella tua squadra.');
    expect(html).toContain('Vai alla Squadra');
    expect(contestViewSource).toContain("onClick={() => setActiveTab('team')}");
  });

  it('Reqs 5 & 6: WildSavedPanel fixes Saved Wilds copy, adds Manual/Habitat buttons, and adds inline Arena CTA in empty Turn Tracker', () => {
    const setWildSubTab = vi.fn();
    const setActiveTab = vi.fn();
    const props: WildSavedPanelProps = {
      activeDefenseMode: initialGameState.defenseMode,
      activeWildRoster: [],
      data: EMPTY_GAME_DATA,
      deployMultiFormationToArena: vi.fn(async () => true),
      deployTwoAlliesToArena: vi.fn(async () => {}),
      handleDeleteWild: vi.fn(async () => {}),
      handleSendWildToArena: vi.fn(async () => true),
      isActionBusy: () => false,
      isLive: false,
      livingParticipantPokemonCount: 0,
      livingWildRoster: [],
      runBusyAction: vi.fn(async (_key, fn) => fn()),
      setActiveTab,
      setWildSubTab,
    };

    const html = renderToStaticMarkup(<WildSavedPanel {...props} />);
    expect(html).not.toContain('qui sopra');
    expect(html).toContain('Generatore Manuale');
    expect(html).toContain('Generatore Habitat');
    expect(html).toContain('Apri Arena');
  });

  it('Req 7: NpcRosterPanel empty card renders inline Crea / Modifica PNG button calling handleResetNpcEditor and setNpcSubTab("editor")', () => {
    const handleResetNpcEditor = vi.fn();
    const setNpcSubTab = vi.fn();
    const props: NpcRosterPanelProps = {
      activeDefenseMode: initialGameState.defenseMode,
      activeNpcRoster: [],
      data: EMPTY_GAME_DATA,
      deployMultiFormationToArena: vi.fn(async () => true),
      editingNpcId: null,
      getLiveError: (fallback) => fallback,
      handleResetNpcEditor,
      handleStartEditNpc: vi.fn(),
      isActionBusy: () => false,
      isLive: false,
      preview: null,
      removeNpcTrainer: vi.fn(),
      removeRoomNpcTrainer: vi.fn(async () => true),
      runBusyAction: vi.fn(async (_key, fn) => fn()),
      saveNpcTrainer: vi.fn(),
      saveRoomNpcTrainer: vi.fn(async () => true),
      sendWildToArenaCore: vi.fn(async () => true),
      setNpcSubTab,
      showMasterToast: vi.fn(),
    };

    const tree = NpcRosterPanel(props);
    const buttons = collectButtons(tree);
    const inlineBtn = buttons.find((b) =>
      extractText(b.props.children).includes('Crea / Modifica PNG'),
    );
    expect(inlineBtn).toBeDefined();
    inlineBtn?.props.onClick?.();
    expect(handleResetNpcEditor).toHaveBeenCalledTimes(1);
    expect(setNpcSubTab).toHaveBeenCalledWith('editor');
  });

  it('Req 8: ArenaIdleScreen shows Master Wild/NPC setup shortcuts only for Masters and never duplicates 1v1', () => {
    const masterHtml = renderToStaticMarkup(
      <ArenaIdleScreen
        isLive={false}
        isMaster={true}
        onStartBattle={vi.fn()}
      />,
    );
    expect(masterHtml).toContain('Nuova Lotta 1v1');
    expect(masterHtml).toContain('Nuova Lotta 2v2 / Orda');
    expect(masterHtml).toContain('Prepara Incontri Master');
    expect(masterHtml).toContain('Selvatici');
    expect(masterHtml).toContain('PNG');
    expect(masterHtml).not.toContain('Arena Libera / Sandbox');

    const localPlayerHtml = renderToStaticMarkup(
      <ArenaIdleScreen
        isLive={false}
        isMaster={false}
        onStartBattle={vi.fn()}
      />,
    );
    expect(localPlayerHtml).not.toContain('Prepara Incontri Master');

    const livePlayerHtml = renderToStaticMarkup(
      <ArenaIdleScreen
        isLive={true}
        isMaster={false}
        onStartBattle={vi.fn()}
      />,
    );
    expect(livePlayerHtml).not.toContain('Prepara Incontri Master');
    expect(arenaIdleScreenSource).toContain("handleOpenMasterSetup('encounters')");
    expect(arenaIdleScreenSource).toContain("handleOpenMasterSetup('npc')");
  });

  it('Req 9: Navbar and MasterStickyHeader toasts use fixed viewport containers with safe-area padding and manual close buttons', () => {
    expect(navbarSource).toContain(
      'pointer-events-none fixed inset-x-3 bottom-4 z-50 flex justify-center pb-[env(safe-area-inset-bottom)]',
    );
    expect(navbarSource).toContain('aria-label="Chiudi notifica"');
    expect(navbarSource).toContain('onClick={() => setToast(null)}');

    const stickyProps: MasterStickyHeaderProps = {
      collapseAllAccordions: vi.fn(),
      expandAllAccordions: vi.fn(),
      getLiveError: (fallback) => fallback,
      isActionBusy: () => false,
      isLive: false,
      masterToast: { kind: 'ok', text: 'Azione completata.' },
      openHelpDialog: vi.fn(),
      roomCode: null,
      roomHideEnemyDetails: false,
      roomParticipants: [],
      runBusyAction: vi.fn(async (_key, fn) => fn()),
      setMasterToast: vi.fn(),
      setRoomDialogOpen: vi.fn(),
      setRoomHideEnemyDetails: vi.fn(async () => true),
      showMasterToast: vi.fn(),
    };
    const stickyHtml = renderToStaticMarkup(<MasterStickyHeader {...stickyProps} />);
    expect(stickyHtml).toContain('fixed inset-x-3 bottom-4 z-50');
    expect(stickyHtml).toContain('pb-[env(safe-area-inset-bottom)]');
    expect(stickyHtml).toContain('Azione completata.');
  });
});
