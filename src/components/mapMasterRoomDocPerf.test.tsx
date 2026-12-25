import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import mapTabSource from './MapTab.tsx?raw';
import mapEditorModalSource from './map/MapEditorModal.tsx?raw';
import mapSidebarSource from './map/MapSidebar.tsx?raw';
import masterTabSource from './MasterTab.tsx?raw';
import masterInspectorSource from './MasterPlayerInspectorDialog.tsx?raw';
import npcEditorSource from './master/NpcEditorPanel.tsx?raw';
import { MapTab } from './MapTab';
import { MapCanvas } from './map/MapCanvas';
import { MapEditorModal } from './map/MapEditorModal';
import { MapSidebar } from './map/MapSidebar';
import { MasterTab } from './MasterTab';
import type { GameData } from '../hooks/useGameData';
import type { TypeChart } from '../types';
import { buildFreshRoomDocument } from '../services/roomService';
import { createDefaultRoomMapState } from '../services/roomHelpers';
import { useGameStore } from '../store/useGameStore';
import { reconcileRoomDocument, useRoomStore } from '../store/useRoomStore';
import {
  estimateMapImagesBytes,
  estimateRoomImagesBytes,
} from '../utils/mapImage';

vi.mock('../utils/mapImage', { spy: true });

const WHOLE_ROOM_DOC_SELECTOR_RE =
  /useRoomStore\(\s*\(\s*\w+\s*\)\s*=>\s*\w+\.roomDoc\s*\)/;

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

function makeLiveRoomDoc() {
  const doc = buildFreshRoomDocument({
    roomCode: 'MAP-PERF',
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
    trainerName: 'Brock',
    role: 'player',
    trainerSheet: {
      ...doc.players['host-1'].trainerSheet,
      avatarUrl: 'data:image/webp;base64,AAAA',
    },
    lastPatchId: 'patch-p1',
  };
  doc.mapState = createDefaultRoomMapState(1000);
  return doc;
}

describe('Map & Master narrow roomDoc slice selectors, memoization, and lazy modals', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useGameStore.getState().resetLocalSession();
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      playerId: 'host-1',
      roomDoc: null,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      errorMessage: null,
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('removes root roomDoc subscriptions from MapTab, MapEditorModal, MasterPlayerInspectorDialog, and NpcEditorPanel', () => {
    const targeted: Array<[string, string]> = [
      ['src/components/MapTab.tsx', mapTabSource],
      ['src/components/map/MapEditorModal.tsx', mapEditorModalSource],
      ['src/components/MasterPlayerInspectorDialog.tsx', masterInspectorSource],
      ['src/components/master/NpcEditorPanel.tsx', npcEditorSource],
    ];

    for (const [file, source] of targeted) {
      expect(
        WHOLE_ROOM_DOC_SELECTOR_RE.test(source),
        `${file} must not subscribe to root s.roomDoc`,
      ).toBe(false);
    }

    // Handlers read roomDoc on demand via useRoomStore.getState().roomDoc
    expect(mapTabSource).toMatch(/useRoomStore\.getState\(\)\.roomDoc/);
    expect(mapEditorModalSource).toMatch(/useRoomStore\.getState\(\)\.roomDoc/);
    expect(masterInspectorSource).toMatch(/useRoomStore\.getState\(\)\.roomDoc/);
    expect(npcEditorSource).toMatch(/useRoomStore\.getState\(\)\.roomDoc/);

    // MapTab playersForLibrary depends on roomPlayers rather than root roomDoc
    expect(mapTabSource).toMatch(
      /\},\s*\[isRoomLive,\s*roomPlayers,\s*isMaster,\s*playerId,\s*localTrainer,\s*localTeam\]\)/,
    );

    // MapEditorModal does not accept a roomDoc prop and memoizes baseImagesBytes
    expect(mapEditorModalSource).not.toMatch(/\broomDoc\??:/);
    expect(mapEditorModalSource).toMatch(/const\s+baseImagesBytes\s*=\s*useMemo\(/);
  });

  it('wraps MapCanvas and MapSidebar in React.memo and memoizes fogSet in MapSidebar', () => {
    expect((MapCanvas as { $$typeof?: symbol }).$$typeof).toBe(
      Symbol.for('react.memo'),
    );
    expect((MapSidebar as { $$typeof?: symbol }).$$typeof).toBe(
      Symbol.for('react.memo'),
    );
    expect(mapSidebarSource).toMatch(
      /const\s+fogSet\s*=\s*useMemo\(\s*\(\)\s*=>\s*new\s+Set\(scene\.fogCells\),\s*\[scene\.fogCells\]\s*\)/,
    );
  });

  it('lazily mounts MapEditorModal in MapTab and MasterPlayerInspectorDialog in MasterTab without running budget scans while closed', () => {
    const doc = makeLiveRoomDoc();
    useRoomStore.setState({
      status: 'connected',
      roomCode: doc.roomCode,
      role: 'master',
      playerId: 'host-1',
      roomDoc: doc,
      isOnline: true,
    });

    const roomBudgetSpy = vi.mocked(estimateRoomImagesBytes);
    const mapBudgetSpy = vi.mocked(estimateMapImagesBytes);

    // MapTab with MapEditorModal closed
    expect(mapTabSource).toMatch(/\{mapEditorOpen\s*&&\s*\(\s*<MapEditorModal/);
    const mapHtml = renderToStaticMarkup(<MapTab data={null} />);
    expect(mapHtml).not.toContain('Chiudi editor mappa');
    expect(roomBudgetSpy).toHaveBeenCalledTimes(0);

    // MasterTab with MasterPlayerInspectorDialog closed
    expect(masterTabSource).toMatch(
      /\{Boolean\(inspectorTarget\s*&&\s*inspectedPlayer\)\s*&&\s*\(\s*<MasterPlayerInspectorDialog/,
    );
    const masterHtml = renderToStaticMarkup(
      <MasterTab data={MINIMAL_GAME_DATA} />,
    );
    expect(masterHtml).not.toContain('<dialog');
    expect(roomBudgetSpy).toHaveBeenCalledTimes(0);

    // Directly rendered closed MapEditorModal skips image budget computation
    const scene = doc.mapState!.maps[0];
    renderToStaticMarkup(
      <MapEditorModal
        open={false}
        editingMap={scene}
        allMaps={doc.mapState!.maps}
        isRoomLive={false}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    expect(roomBudgetSpy).toHaveBeenCalledTimes(0);
    expect(mapBudgetSpy).toHaveBeenCalledTimes(0);

    // Open MapEditorModal computes image budget
    renderToStaticMarkup(
      <MapEditorModal
        open={true}
        editingMap={scene}
        allMaps={doc.mapState!.maps}
        isRoomLive={false}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );
    expect(mapBudgetSpy).toHaveBeenCalledTimes(1);

    // Narrow image-bearing slices produce identical bytes to full roomDoc
    expect(
      estimateRoomImagesBytes({
        mapState: doc.mapState,
        players: doc.players,
        npcRoster: doc.npcRoster,
      }),
    ).toBe(estimateRoomImagesBytes(doc));
  });

  it('keeps all MapTab, MapEditorModal, MasterPlayerInspectorDialog, and NpcEditorPanel selectors stable across 20 unrelated sceneClock and liveBattle snapshots', () => {
    const initialDoc = makeLiveRoomDoc();
    useRoomStore.setState({
      status: 'connected',
      roomCode: initialDoc.roomCode,
      role: 'master',
      playerId: 'host-1',
      roomDoc: initialDoc,
      isOnline: true,
    });

    const selectors = {
      // Baseline control: root roomDoc changes on every snapshot
      rootRoomDoc: (s: ReturnType<typeof useRoomStore.getState>) => s.roomDoc,
      // MapTab selectors
      mapHasRoomDoc: (s: ReturnType<typeof useRoomStore.getState>) =>
        Boolean(s.roomDoc),
      mapDefenseMode: (s: ReturnType<typeof useRoomStore.getState>) =>
        s.roomDoc?.defenseMode,
      mapState: (s: ReturnType<typeof useRoomStore.getState>) =>
        s.roomDoc?.mapState,
      mapWildRoster: (s: ReturnType<typeof useRoomStore.getState>) =>
        s.roomDoc?.wildRoster,
      mapNpcRoster: (s: ReturnType<typeof useRoomStore.getState>) =>
        s.roomDoc?.npcRoster,
      mapPlayers: (s: ReturnType<typeof useRoomStore.getState>) =>
        s.roomDoc?.players,
      mapHideEnemyDetails: (s: ReturnType<typeof useRoomStore.getState>) =>
        s.roomDoc?.hideEnemyDetails,
      // MasterPlayerInspectorDialog selectors
      inspectorHasRoomDoc: (s: ReturnType<typeof useRoomStore.getState>) =>
        Boolean(s.roomDoc),
      inspectorArena: (s: ReturnType<typeof useRoomStore.getState>) =>
        s.roomDoc?.arena,
      // NpcEditorPanel selector
      npcHasRoomDoc: (s: ReturnType<typeof useRoomStore.getState>) =>
        Boolean(s.roomDoc),
    };

    type SelectorKey = keyof typeof selectors;
    const prevValues = {} as Record<SelectorKey, unknown>;
    const changeCounts = {} as Record<SelectorKey, number>;

    const initialState = useRoomStore.getState();
    for (const key of Object.keys(selectors) as SelectorKey[]) {
      prevValues[key] = selectors[key](initialState);
      changeCounts[key] = 0;
    }

    const unsubscribe = useRoomStore.subscribe((nextState) => {
      for (const key of Object.keys(selectors) as SelectorKey[]) {
        const nextVal = selectors[key](nextState);
        if (!Object.is(prevValues[key], nextVal)) {
          changeCounts[key] += 1;
          prevValues[key] = nextVal;
        }
      }
    });

    let currentDoc = initialDoc;
    for (let i = 1; i <= 20; i += 1) {
      const nextRaw = structuredClone(currentDoc);
      nextRaw.updatedAt = 1000 + i * 100;
      if (i % 2 === 1) {
        const prevClock = nextRaw.sceneClock ?? {
          day: 1,
          timeOfDay: 'day' as const,
          environment: 'open' as const,
          sceneCount: 0,
        };
        nextRaw.sceneClock = {
          ...prevClock,
          day: 1 + i,
          sceneCount: i,
        };
      } else {
        nextRaw.liveBattle = {
          ...nextRaw.liveBattle,
          selectedMoveId: `move-${i}`,
          extraDice: i,
        };
      }

      const reconciled = reconcileRoomDocument(currentDoc, nextRaw)!;
      currentDoc = reconciled;
      useRoomStore.setState({ roomDoc: reconciled });
    }

    unsubscribe();

    // Control confirms 20 distinct roomDoc references were emitted
    expect(changeCounts.rootRoomDoc).toBe(20);

    // Every narrow selector remained referentially stable (0 notifications -> 0 re-renders)
    expect(changeCounts.mapHasRoomDoc).toBe(0);
    expect(changeCounts.mapDefenseMode).toBe(0);
    expect(changeCounts.mapState).toBe(0);
    expect(changeCounts.mapWildRoster).toBe(0);
    expect(changeCounts.mapNpcRoster).toBe(0);
    expect(changeCounts.mapPlayers).toBe(0);
    expect(changeCounts.mapHideEnemyDetails).toBe(0);
    expect(changeCounts.inspectorHasRoomDoc).toBe(0);
    expect(changeCounts.inspectorArena).toBe(0);
    expect(changeCounts.npcHasRoomDoc).toBe(0);
  });
});
