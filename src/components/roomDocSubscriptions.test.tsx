import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import appSource from '../App.tsx?raw';
import campaignJournalDialogSource from './CampaignJournalDialog.tsx?raw';
import contestViewSource from './ContestView.tsx?raw';
import liveRoomDialogSource from './LiveRoomDialog.tsx?raw';
import navbarSource from './Navbar.tsx?raw';
import pokedexDialogSource from './PokedexDialog.tsx?raw';
import shopBagDialogSource from './ShopBagDialog.tsx?raw';
import skillCheckDialogSource from './SkillCheckDialog.tsx?raw';
import teamTabSource from './TeamTab.tsx?raw';
import trainerDialogSource from './TrainerDialog.tsx?raw';
import useArenaDerivedStateSource from './arena/useArenaDerivedState.ts?raw';
import useMasterTabControllerSource from './master/useMasterTabController.ts?raw';
import sceneJournalPanelSource from './master/SceneJournalPanel.tsx?raw';
import wildSavedPanelSource from './master/WildSavedPanel.tsx?raw';
import useTeamTabControllerSource from './team/useTeamTabController.ts?raw';
import type { GameData } from '../hooks/useGameData';
import type { TypeChart } from '../types';
import { buildFreshRoomDocument } from '../services/roomService';
import { createDefaultRoomMapState } from '../services/roomHelpers';
import { useGameStore } from '../store/useGameStore';

type RoomStoreState = ReturnType<
  typeof import('../store/useRoomStore').useRoomStore.getState
>;
type RoomStoreSelector = (state: RoomStoreState) => unknown;

let recordedRoomSelectors: RoomStoreSelector[] | null = null;

vi.mock('../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useRoomStore')>();
  const bound = Object.assign(
    <T,>(selector?: (state: RoomStoreState) => T) => {
      if (selector && recordedRoomSelectors) {
        recordedRoomSelectors.push(selector as RoomStoreSelector);
      }
      const state = actual.useRoomStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useRoomStore,
  );
  return { ...actual, useRoomStore: bound };
});

import { reconcileRoomDocument, useRoomStore } from '../store/useRoomStore';
import { MasterPlayerInspectorDialog } from './MasterPlayerInspectorDialog';
import { MasterTab } from './MasterTab';
import { Navbar } from './Navbar';
import { TeamTab } from './TeamTab';
import { MasterStickyHeader } from './master/MasterStickyHeader';
import { PlayersRewardsPanel } from './master/PlayersRewardsPanel';
import { SceneClockPanel } from './master/SceneClockPanel';
import { ToolkitRequestsPanel } from './master/ToolkitRequestsPanel';
import { WildSavedPanel } from './master/WildSavedPanel';
import { LiveCompanionsSubTab } from './team/LiveCompanionsSubTab';

const WHOLE_ROOM_DOC_SELECTOR_RE = /useRoomStore\(\s*\(\s*\w+\s*\)\s*=>\s*\w+\.roomDoc\s*\)/;
const COARSE_ARENA_SELECTOR_RE =
  /useRoomStore\(\s*\(\s*\w+\s*\)\s*=>\s*\w+\.roomDoc\?\.arena\s*\)/;
const COARSE_PLAYERS_SELECTOR_RE =
  /useRoomStore\(\s*\(\s*\w+\s*\)\s*=>\s*\w+\.roomDoc\?\.players\s*\)/;

const MINIMAL_GAME_DATA: GameData = {
  pokedex: [],
  speciesMap: {},
  moves: [],
  movesMap: {},
  typeChart: {} as TypeChart,
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
};

function makeLiveDoc() {
  const doc = buildFreshRoomDocument({
    roomCode: 'TEST-PERF',
    hostId: 'host-1',
    masterUid: 'host-uid',
    trainerName: 'Master',
    trainerRank: 'starter',
    defenseMode: 'videogame',
    patchId: 'patch-1',
    now: 1000,
  });
  doc.players['player-1'] = {
    ...doc.players['host-1'],
    playerId: 'player-1',
    authUid: 'player-uid',
    trainerName: 'Ash',
    role: 'player',
    pokedex: {
      seenSpeciesIds: ['pikachu'],
      caughtSpeciesIds: ['pikachu'],
    },
    lastPatchId: 'patch-p1',
  };
  doc.mapState = createDefaultRoomMapState(1000);
  doc.campaignJournal = {
    pinnedSummary: 'Riassunto',
    objectives: [
      { id: 'obj-1', text: 'Palestra', completed: false },
    ],
    entries: [],
    updatedAt: 1000,
  };
  return doc;
}

describe('Narrow roomDoc subscriptions, lazy dialog mounting, and memoized normalizers', () => {
  beforeEach(() => {
    useGameStore.getState().resetLocalSession();
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      playerId: 'player-1',
      roomDoc: null,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      errorMessage: null,
    });
  });

  it('removes whole-roomDoc subscriptions from all twelve targeted components and hooks', () => {
    const targetedSources: Array<[string, string]> = [
      ['src/App.tsx', appSource],
      ['src/components/Navbar.tsx', navbarSource],
      ['src/components/PokedexDialog.tsx', pokedexDialogSource],
      ['src/components/TrainerDialog.tsx', trainerDialogSource],
      ['src/components/CampaignJournalDialog.tsx', campaignJournalDialogSource],
      ['src/components/LiveRoomDialog.tsx', liveRoomDialogSource],
      ['src/components/ShopBagDialog.tsx', shopBagDialogSource],
      ['src/components/arena/useArenaDerivedState.ts', useArenaDerivedStateSource],
      ['src/components/ContestView.tsx', contestViewSource],
      ['src/components/SkillCheckDialog.tsx', skillCheckDialogSource],
      ['src/components/master/useMasterTabController.ts', useMasterTabControllerSource],
      ['src/components/team/useTeamTabController.ts', useTeamTabControllerSource],
    ];

    for (const [file, source] of targetedSources) {
      expect(
        WHOLE_ROOM_DOC_SELECTOR_RE.test(source),
        `${file} must not subscribe to the whole roomDoc reference`,
      ).toBe(false);
    }
  });

  it('wraps Navbar in React.memo and does not mount closed dialogs (including PokedexDialog)', () => {
    // Verify Navbar is wrapped in React.memo
    expect((Navbar as { $$typeof?: symbol }).$$typeof).toBe(
      Symbol.for('react.memo'),
    );

    const html = renderToStaticMarkup(<Navbar data={null} />);
    // None of the six Navbar dialogs should mount a <dialog> while closed
    expect(html).not.toContain('<dialog');

    // Verify lazy imports & helpEvents/shopEvents extraction in Navbar and App
    expect(navbarSource).not.toMatch(/from\s+['"]\.\/HelpReferenceDialog['"]/);
    expect(navbarSource).not.toMatch(/from\s+['"]\.\/ShopBagDialog['"]/);
    expect(navbarSource).toMatch(/from\s+['"]\.\/helpEvents['"]/);
    expect(navbarSource).toMatch(/from\s+['"]\.\/shopEvents['"]/);
    expect(useMasterTabControllerSource).not.toMatch(
      /from\s+['"]\.\.\/HelpReferenceDialog['"]/,
    );
    expect(useMasterTabControllerSource).toMatch(/from\s+['"]\.\.\/helpEvents['"]/);
    expect(appSource).toMatch(/const\s+MasterItemRestDialog\s*=\s*lazy\(/);
    expect(appSource).toMatch(/const\s+PrivacyDialog\s*=\s*lazy\(/);
    expect(appSource).toMatch(/\{itemRestOpen\s*&&\s*\(\s*<Suspense/);
    expect(appSource).toMatch(/\{privacyOpen\s*&&\s*\(\s*<Suspense/);
  });

  it('keeps App and Navbar narrow slice selectors stable when unrelated arena or journal fields update', () => {
    const prevDoc = makeLiveDoc();
    prevDoc.arena.battleStatus = 'active';

    // Simulate an arena combat log / round update while battleStatus stays 'active'
    const arenaUpdate = structuredClone(prevDoc);
    arenaUpdate.updatedAt = 2000;
    arenaUpdate.arena.round = 5;
    arenaUpdate.arena.combatLog.push({
      id: 'log-1',
      timestamp: '20:00',
      round: 5,
      kind: 'damage',
      text: 'Pikachu usa Fulmine!',
    });

    const afterArena = reconcileRoomDocument(prevDoc, arenaUpdate)!;

    // App.tsx narrow selectors: Boolean(roomDoc), defenseMode, extendedCheck
    expect(Boolean(afterArena)).toBe(Boolean(prevDoc));
    expect(afterArena.defenseMode).toBe(prevDoc.defenseMode);
    expect(afterArena.extendedCheck).toBe(prevDoc.extendedCheck);

    // Navbar.tsx narrow selectors remain identical during active battle updates
    expect(Boolean(afterArena.activeContest)).toBe(Boolean(prevDoc.activeContest));
    expect(afterArena.arena.battleStatus).toBe(prevDoc.arena.battleStatus);
    expect(afterArena.sceneClock).toBe(prevDoc.sceneClock);
    expect(Object.keys(afterArena.players).length).toBe(
      Object.keys(prevDoc.players).length,
    );
    expect(afterArena.players['player-1'].pokedex).toBe(
      prevDoc.players['player-1'].pokedex,
    );
    expect(afterArena.campaignJournal).toBe(prevDoc.campaignJournal);

    // Simulate a campaignJournal update
    const journalUpdate = structuredClone(afterArena);
    journalUpdate.updatedAt = 3000;
    journalUpdate.campaignJournal = {
      ...journalUpdate.campaignJournal!,
      pinnedSummary: 'Nuovo riassunto',
      updatedAt: 3000,
    };
    const afterJournal = reconcileRoomDocument(afterArena, journalUpdate)!;

    // App.tsx and PokedexDialog/TrainerDialog selectors are completely unaffected
    expect(Boolean(afterJournal)).toBe(Boolean(afterArena));
    expect(afterJournal.defenseMode).toBe(afterArena.defenseMode);
    expect(afterJournal.extendedCheck).toBe(afterArena.extendedCheck);
    expect(afterJournal.players).toBe(afterArena.players);
    expect(afterJournal.arena).toBe(afterArena.arena);
  });

  it('memoizes activeSceneClock, activeCampaignJournal, localTrainer, and participant scan derivations in useMasterTabController and sortedTurnEntries in WildSavedPanel', () => {
    expect(useMasterTabControllerSource).toMatch(
      /const\s+activeSceneClock\s*=\s*useMemo\(/,
    );
    expect(wildSavedPanelSource).toMatch(
      /const\s+sortedTurnEntries\s*=\s*useMemo\(/,
    );
    expect(useMasterTabControllerSource).toMatch(
      /const\s+activeCampaignJournal\s*:\s*CampaignJournalState\s*=\s*useMemo\(/,
    );
    expect(useMasterTabControllerSource).toMatch(
      /const\s+localTrainer\s*=\s*useMemo\(/,
    );
    expect(useMasterTabControllerSource).toMatch(
      /const\s+roomParticipants\s*=\s*useMemo\(/,
    );
    expect(useMasterTabControllerSource).toMatch(
      /const\s+livingParticipantPokemonCount\s*=\s*useMemo\(/,
    );
    expect(useMasterTabControllerSource).toMatch(
      /const\s+defaultRewardTargets\s*=\s*useMemo\(/,
    );
    expect(useMasterTabControllerSource).toMatch(
      /const\s+effectiveRewardTargetIds\s*=\s*useMemo\(/,
    );
    expect(useMasterTabControllerSource).toMatch(
      /const\s+validReqTargetIds\s*=\s*useMemo\(/,
    );
    expect(useMasterTabControllerSource).toMatch(
      /const\s+allRoomPlayerIds\s*=\s*useMemo\(/,
    );
    expect(useMasterTabControllerSource).toMatch(
      /const\s+effectiveTickTargetIds\s*=\s*useMemo\(/,
    );
  });

  it('memoizes journal derivations and uses deferred search with paginated visibleEntries in CampaignJournalDialog and SceneJournalPanel', () => {
    expect(campaignJournalDialogSource).toMatch(
      /const\s+journal\s*=\s*useMemo\(/,
    );
    expect(campaignJournalDialogSource).toMatch(
      /const\s+activeObjectives\s*=\s*useMemo\(/,
    );
    expect(campaignJournalDialogSource).toMatch(
      /const\s+completedObjectives\s*=\s*useMemo\(/,
    );
    expect(campaignJournalDialogSource).toMatch(
      /const\s+categoryCounts\s*=\s*useMemo\(/,
    );
    expect(campaignJournalDialogSource).toMatch(
      /const\s+categoryLabels\s*=\s*useMemo/,
    );
    expect(campaignJournalDialogSource).toMatch(
      /const\s+deferredSearchQuery\s*=\s*useDeferredValue\(searchQuery\)/,
    );
    expect(campaignJournalDialogSource).toMatch(
      /const\s+filteredEntries\s*=\s*useMemo\(/,
    );
    expect(campaignJournalDialogSource).toMatch(
      /const\s+visibleEntries\s*=\s*useMemo\(/,
    );

    expect(sceneJournalPanelSource).toMatch(
      /const\s+categoryCounts\s*=\s*useMemo\(/,
    );
    expect(sceneJournalPanelSource).toMatch(
      /const\s+categoryLabels\s*=\s*useMemo/,
    );
    expect(sceneJournalPanelSource).toMatch(
      /const\s+deferredSearchQuery\s*=\s*useDeferredValue\(searchQuery\)/,
    );
    expect(sceneJournalPanelSource).toMatch(
      /const\s+filteredEntries\s*=\s*useMemo\(/,
    );
    expect(sceneJournalPanelSource).toMatch(
      /const\s+visibleEntries\s*=\s*useMemo\(/,
    );
  });

  it('blocks coarse roomDoc?.arena and roomDoc?.players selectors in TeamTab and MasterTab controllers and unmemoized normalizeArenaState in TeamTab', () => {
    const controllers: Array<[string, string]> = [
      ['src/components/team/useTeamTabController.ts', useTeamTabControllerSource],
      [
        'src/components/master/useMasterTabController.ts',
        useMasterTabControllerSource,
      ],
    ];

    for (const [file, source] of controllers) {
      expect(
        COARSE_ARENA_SELECTOR_RE.test(source),
        `${file} must not subscribe to full roomDoc?.arena`,
      ).toBe(false);
      expect(
        COARSE_PLAYERS_SELECTOR_RE.test(source),
        `${file} must not subscribe to full roomDoc?.players`,
      ).toBe(false);
    }

    expect(
      /\bnormalizeArenaState\s*\(/.test(useTeamTabControllerSource),
      'useTeamTabController.ts must not call unmemoized normalizeArenaState during render',
    ).toBe(false);

    expect(teamTabSource).toMatch(
      /effectiveSubTab\s*===\s*['"]compagni['"][^)]*<LiveCompanionsSubTab/s,
    );
  });

  it('wraps stable TeamTab and MasterTab child panels in React.memo', () => {
    const memoComponents: Array<[string, unknown]> = [
      ['LiveCompanionsSubTab', LiveCompanionsSubTab],
      ['WildSavedPanel', WildSavedPanel],
      ['MasterStickyHeader', MasterStickyHeader],
      ['PlayersRewardsPanel', PlayersRewardsPanel],
      ['ToolkitRequestsPanel', ToolkitRequestsPanel],
      ['SceneClockPanel', SceneClockPanel],
      ['MasterPlayerInspectorDialog', MasterPlayerInspectorDialog],
    ];

    for (const [name, component] of memoComponents) {
      expect(
        (component as { $$typeof?: symbol }).$$typeof,
        `${name} must be wrapped in React.memo`,
      ).toBe(Symbol.for('react.memo'));
    }
  });

  it('triggers 0 re-renders in TeamTab (on squadra) during combat log appends, arena round ticks, and other-player edits', () => {
    const initialDoc = makeLiveDoc();
    initialDoc.arena.battleStatus = 'active';
    initialDoc.arena.attackerId = 'player-1:pkmn-a';
    initialDoc.arena.defenderId = 'wild:wild-1';

    useRoomStore.setState({
      status: 'connected',
      roomCode: initialDoc.roomCode,
      role: 'player',
      playerId: 'player-1',
      roomDoc: initialDoc,
      isOnline: true,
    });

    recordedRoomSelectors = [];
    renderToStaticMarkup(<TeamTab data={MINIMAL_GAME_DATA} />);
    const teamSelectors = recordedRoomSelectors;
    recordedRoomSelectors = null;

    expect(teamSelectors.length).toBeGreaterThan(0);

    const prevState = useRoomStore.getState();
    let prevValues = teamSelectors.map((sel) => sel(prevState));
    let simulatedRerenders = 0;

    let currentDoc = initialDoc;
    for (let i = 1; i <= 10; i += 1) {
      const nextRaw = structuredClone(currentDoc);
      nextRaw.updatedAt = 2000 + i * 100;
      if (i % 2 === 1) {
        // Arena round tick + combat log append while battleStatus and player-1's deployed IDs stay unchanged
        nextRaw.arena.round = 1 + i;
        nextRaw.arena.combatLog.push({
          id: `log-${i}`,
          timestamp: '20:00',
          round: 1 + i,
          kind: 'damage',
          text: `Attacco #${i}`,
        });
      } else {
        // Other player (host-1) edits money and trainerName while participant count stays unchanged
        nextRaw.players['host-1'] = {
          ...nextRaw.players['host-1'],
          money: 1500 + i * 50,
          updatedAt: 2000 + i * 100,
        };
      }

      const reconciled = reconcileRoomDocument(currentDoc, nextRaw)!;
      currentDoc = reconciled;
      useRoomStore.setState({ roomDoc: reconciled });

      const nextState = useRoomStore.getState();
      const nextValues = teamSelectors.map((sel) => sel(nextState));
      const anyChanged = nextValues.some(
        (val, idx) => !Object.is(val, prevValues[idx]),
      );
      if (anyChanged) {
        simulatedRerenders += 1;
      }
      prevValues = nextValues;
    }

    expect(simulatedRerenders).toBe(0);
  });

  it('triggers 0 re-renders in MasterTab during combat log appends and arena round ticks when WildSavedPanel is closed', () => {
    const initialDoc = makeLiveDoc();
    initialDoc.arena.battleStatus = 'active';
    initialDoc.arena.lockManualPokedexAdd = false;

    useRoomStore.setState({
      status: 'connected',
      roomCode: initialDoc.roomCode,
      role: 'master',
      playerId: 'host-1',
      roomDoc: initialDoc,
      isOnline: true,
    });

    recordedRoomSelectors = [];
    renderToStaticMarkup(<MasterTab data={MINIMAL_GAME_DATA} />);
    const masterSelectors = recordedRoomSelectors;
    recordedRoomSelectors = null;

    expect(masterSelectors.length).toBeGreaterThan(0);

    const prevState = useRoomStore.getState();
    let prevValues = masterSelectors.map((sel) => sel(prevState));
    let simulatedRerenders = 0;

    let currentDoc = initialDoc;
    for (let i = 1; i <= 10; i += 1) {
      const nextRaw = structuredClone(currentDoc);
      nextRaw.updatedAt = 3000 + i * 100;
      nextRaw.arena.round = 1 + i;
      nextRaw.arena.combatLog.push({
        id: `master-log-${i}`,
        timestamp: '20:05',
        round: 1 + i,
        kind: 'damage',
        text: `Tick combattimento #${i}`,
      });

      const reconciled = reconcileRoomDocument(currentDoc, nextRaw)!;
      currentDoc = reconciled;
      useRoomStore.setState({ roomDoc: reconciled });

      const nextState = useRoomStore.getState();
      const nextValues = masterSelectors.map((sel) => sel(nextState));
      const anyChanged = nextValues.some(
        (val, idx) => !Object.is(val, prevValues[idx]),
      );
      if (anyChanged) {
        simulatedRerenders += 1;
      }
      prevValues = nextValues;
    }

    expect(simulatedRerenders).toBe(0);
  });
});
