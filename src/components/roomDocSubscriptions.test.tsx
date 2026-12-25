import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it } from 'vitest';
import appSource from '../App.tsx?raw';
import campaignJournalDialogSource from './CampaignJournalDialog.tsx?raw';
import contestViewSource from './ContestView.tsx?raw';
import liveRoomDialogSource from './LiveRoomDialog.tsx?raw';
import navbarSource from './Navbar.tsx?raw';
import pokedexDialogSource from './PokedexDialog.tsx?raw';
import shopBagDialogSource from './ShopBagDialog.tsx?raw';
import skillCheckDialogSource from './SkillCheckDialog.tsx?raw';
import trainerDialogSource from './TrainerDialog.tsx?raw';
import useArenaDerivedStateSource from './arena/useArenaDerivedState.ts?raw';
import useMasterTabControllerSource from './master/useMasterTabController.ts?raw';
import useTeamTabControllerSource from './team/useTeamTabController.ts?raw';
import { Navbar } from './Navbar';
import { buildFreshRoomDocument } from '../services/roomService';
import { createDefaultRoomMapState } from '../services/roomHelpers';
import { useGameStore } from '../store/useGameStore';
import { reconcileRoomDocument, useRoomStore } from '../store/useRoomStore';

const WHOLE_ROOM_DOC_SELECTOR_RE = /useRoomStore\(\s*\(\s*\w+\s*\)\s*=>\s*\w+\.roomDoc\s*\)/;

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

  it('memoizes activeSceneClock, sortedTurnEntries, activeCampaignJournal, and localTrainer in useMasterTabController', () => {
    expect(useMasterTabControllerSource).toMatch(
      /const\s+activeSceneClock\s*=\s*useMemo\(/,
    );
    expect(useMasterTabControllerSource).toMatch(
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
  });
});
