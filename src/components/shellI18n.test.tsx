import { createElement } from 'react';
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

import { enMessages } from '../i18n/en';
import { itMessages, type TranslationKey } from '../i18n/it';
import {
  getLanguage,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
  toggleLanguage,
  translate,
} from '../i18n';

vi.mock('../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useGameStore')>();
  const mockedUseGameStore = Object.assign(
    (selector?: (state: ReturnType<typeof actual.useGameStore.getState>) => unknown) => {
      const state = actual.useGameStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useGameStore,
  );
  return {
    ...actual,
    useGameStore: mockedUseGameStore,
  };
});

vi.mock('../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useRoomStore')>();
  const mockedUseRoomStore = Object.assign(
    (selector?: (state: ReturnType<typeof actual.useRoomStore.getState>) => unknown) => {
      const state = actual.useRoomStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useRoomStore,
  );
  return {
    ...actual,
    useRoomStore: mockedUseRoomStore,
  };
});

import App, { AppErrorBoundary } from '../App';
import { useGameData, type GameData } from '../hooks/useGameData';
import {
  reportStorageWriteFailure,
  reportStorageWriteSuccess,
} from '../store/safeStorage';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import { AppErrorFallback } from './AppErrorFallback';
import { LiveRoomDialog } from './LiveRoomDialog';
import liveRoomDialogSource from './LiveRoomDialog.tsx?raw';
import { Navbar } from './Navbar';
import { PrivacyDialog } from './PrivacyDialog';
import { WelcomeRoleScreen } from './WelcomeRoleScreen';

vi.mock('../hooks/useGameData', () => ({
  useGameData: vi.fn(),
}));

const mockedUseGameData = vi.mocked(useGameData);

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll("'", '&#x27;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function createMinimalGameData(): GameData {
  return {
    species: [],
    moves: [],
    abilities: [
      {
        id: 'pickup',
        name: 'Pickup',
        nameIt: 'Raccolta',
        effect: 'May pick up an item at the end of a scene.',
      },
    ],
    items: [],
    natures: [],
    version: '3.0',
  } as unknown as GameData;
}

describe('App shell i18n migration', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    setEnMessagesForTests(enMessages);
    reportStorageWriteSuccess();
    useGameStore.getState().resetToDefaults();
    useRoomStore.setState({
      roomCode: null,
      role: null,
      status: 'disconnected',
      hostAuthMismatch: false,
      pendingNameConflict: null,
    });
    mockedUseGameData.mockReturnValue({
      data: createMinimalGameData(),
      loading: false,
      error: null,
      reload: vi.fn(),
    });
  });

  afterEach(() => {
    reportStorageWriteSuccess();
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    useGameStore.getState().resetToDefaults();
  });

  it('maintains 1:1 key parity and non-empty values for shell namespaces in itMessages and enMessages', () => {
    const shellPrefixes = [
      'welcome.',
      'privacy.',
      'nav.',
      'errorBoundary.',
      'shell.',
      'liveRoom.',
    ];
    const itKeys = Object.keys(itMessages).filter((k) =>
      shellPrefixes.some((p) => k.startsWith(p)),
    );
    const enKeys = Object.keys(enMessages).filter((k) =>
      shellPrefixes.some((p) => k.startsWith(p)),
    );

    expect(itKeys.length).toBeGreaterThan(100);
    expect(enKeys).toEqual(itKeys);

    for (const key of itKeys) {
      const k = key as TranslationKey;
      expect(
        itMessages[k].trim().length,
        `itMessages[${k}] empty`,
      ).toBeGreaterThan(0);
      expect(
        enMessages[k].trim().length,
        `enMessages[${k}] empty`,
      ).toBeGreaterThan(0);
    }
  });

  it('renders WelcomeRoleScreen in Italian and English with zero leftover Italian strings in EN', () => {
    setLanguage('it');
    const itHtml = renderToStaticMarkup(
      createElement(WelcomeRoleScreen, { onSelectRole: vi.fn() }),
    );
    expect(itHtml).toContain('Benvenuto in Pokérole 3.0 Companion');
    expect(itHtml).toContain('Sono un Giocatore');
    expect(itHtml).toContain('Sono il Master');
    expect(itHtml).toContain('Come ti chiami?');

    setLanguage('en');
    expect(getLanguage()).toBe('en');
    const enHtml = renderToStaticMarkup(
      createElement(WelcomeRoleScreen, { onSelectRole: vi.fn() }),
    );
    expect(enHtml).toContain(escapeHtml(translate('welcome.title', undefined, 'en')));
    expect(enHtml).toContain(escapeHtml(translate('welcome.playerCardTitle', undefined, 'en')));
    expect(enHtml).toContain(escapeHtml(translate('welcome.masterCardTitle', undefined, 'en')));
    expect(enHtml).toContain(escapeHtml(translate('welcome.nameLabel', undefined, 'en')));
    expect(enHtml).not.toContain('Benvenuto in Pokérole');
    expect(enHtml).not.toContain('Sono un Giocatore');
    expect(enHtml).not.toContain('Sono il Master');
    expect(enHtml).not.toContain('Come ti chiami?');
  });

  it('renders PrivacyDialog in Italian and English with zero leftover Italian strings in EN', () => {
    setLanguage('it');
    const itHtml = renderToStaticMarkup(
      createElement(PrivacyDialog, { open: true, onClose: vi.fn() }),
    );
    expect(itHtml).toContain('Privacy &amp; Trasparenza');
    expect(itHtml).toContain('Modalità Locale');
    expect(itHtml).toContain('Chiudi');

    setLanguage('en');
    const enHtml = renderToStaticMarkup(
      createElement(PrivacyDialog, { open: true, onClose: vi.fn() }),
    );
    expect(enHtml).toContain('Privacy &amp; Transparency');
    expect(enHtml).toContain(translate('privacy.localTitle', undefined, 'en'));
    expect(enHtml).toContain(translate('common.close', undefined, 'en'));
    expect(enHtml).not.toContain('Privacy &amp; Trasparenza');
    expect(enHtml).not.toContain('Modalità Locale');
    expect(enHtml).not.toContain('Chiudi');
  });

  it('renders AppErrorFallback and AppErrorBoundary in English including repeated-crash state', () => {
    setLanguage('en');
    const rootHtml = renderToStaticMarkup(
      createElement(AppErrorFallback, {
        scope: 'root',
        errorMessage: 'Unexpected render failure',
        isRepeatedCrash: true,
        backupStatus: 'ok',
        onReload: vi.fn(),
        onSafeRecover: vi.fn(),
        onExportBackup: vi.fn(),
        onResetDefaults: vi.fn(),
      }),
    );

    expect(rootHtml).toContain(translate('errorBoundary.title', undefined, 'en'));
    expect(rootHtml).toContain(
      translate('errorBoundary.repeatedCrash', undefined, 'en'),
    );
    expect(rootHtml).toContain(
      translate('errorBoundary.backupSuccess', undefined, 'en'),
    );
    expect(rootHtml).toContain(translate('errorBoundary.reload', undefined, 'en'));
    expect(rootHtml).toContain(
      translate('errorBoundary.safeRecover', undefined, 'en'),
    );
    expect(rootHtml).toContain(
      translate('errorBoundary.exportBackup', undefined, 'en'),
    );
    expect(rootHtml).toContain(
      translate('errorBoundary.resetDefaults', undefined, 'en'),
    );
    expect(rootHtml).not.toContain('Si è verificato un errore imprevisto');
    expect(rootHtml).not.toContain('Ripristina vista sicura');

    const boundary = new AppErrorBoundary({
      children: createElement('div', null, 'Content'),
      scope: 'main',
      onSafeRecover: vi.fn(),
    });
    boundary.state = {
      hasError: true,
      errorMessage: 'View crash',
      recoveryAttempted: false,
      crashCount: 1,
      backupStatus: 'idle',
    };
    const boundaryHtml = renderToStaticMarkup(
      boundary.render() as React.ReactElement,
    );
    expect(boundaryHtml).toContain(
      translate('errorBoundary.title', undefined, 'en'),
    );
    expect(boundaryHtml).toContain('View crash');
    expect(boundaryHtml).not.toContain('Si è verificato un errore imprevisto');
  });

  it('renders Navbar tabs, scene clock, defense mode, and narrative ability reminders in English', () => {
    setLanguage('en');
    const gameData = createMinimalGameData();
    const baseState = useGameStore.getState();

    useGameStore.setState({
      uiRole: 'master',
      activeTab: 'team',
      defenseMode: 'videogame',
      sceneClock: { day: 3, sceneCount: 2, timeOfDay: 'night', environment: 'cave' },
      team: [
        {
          ...baseState.team[0],
          nickname: 'Meowth',
          abilityId: 'pickup',
        },
      ],
    });

    const enHtml = renderToStaticMarkup(
      createElement(Navbar, {
        data: gameData,
        onOpenSkillCheck: vi.fn(),
      }),
    );

    expect(enHtml).toContain(escapeHtml(translate('nav.tab.team', undefined, 'en')));
    expect(enHtml).toContain(translate('nav.tab.arena', undefined, 'en'));
    expect(enHtml).toContain(translate('nav.tab.map', undefined, 'en'));
    expect(enHtml).toContain(translate('nav.tab.contest', undefined, 'en'));
    expect(enHtml).toContain(translate('nav.tab.master', undefined, 'en'));
    expect(enHtml).toContain(translate('nav.timeOfDay.night', undefined, 'en'));
    expect(enHtml).toContain(translate('nav.environment.cave', undefined, 'en'));
    expect(enHtml).toContain('Pickup');
    expect(enHtml).not.toContain('Squadra &amp; Schede');
    expect(enHtml).not.toContain('Pannello Master');
    expect(enHtml).not.toContain('Mappa');
    expect(enHtml).not.toContain('Notte');
    expect(enHtml).not.toContain('Caverna');
    expect(enHtml).not.toContain('Raccolta');
  });

  it('localizes App storageWarning banner by reason instead of rendering messageIt', () => {
    setLanguage('en');
    useGameStore.setState({
      uiRole: 'player',
      activeTab: 'team',
    });

    const reasons = ['quota', 'security', 'unavailable', 'unknown'] as const;
    for (const reason of reasons) {
      reportStorageWriteSuccess();
      reportStorageWriteFailure(new Error('storage failed'), 'test-key', reason);

      const html = renderToStaticMarkup(createElement(App));
      expect(html).toContain(
        translate(`shell.storageWarning.${reason}`, undefined, 'en'),
      );
      expect(html).not.toContain('Spazio di archiviazione del browser esaurito');
      expect(html).not.toContain('Salvataggio automatico bloccato dal browser');
      expect(html).not.toContain('Impossibile salvare automaticamente nel browser');
    }
  });

  it('localizes extended check suggested attribute and skill labels in App', () => {
    setLanguage('en');
    useGameStore.setState({
      uiRole: 'player',
      activeTab: 'team',
      extendedCheck: {
        id: 'ext-1',
        title: 'Track the footprints',
        description: 'Follow the trail through the forest',
        targetSuccesses: 5,
        currentSuccesses: 2,
        currentRound: 1,
        maxRounds: 3,
        status: 'active',
        suggestedAttribute: 'insight',
        suggestedSkill: 'alert',
        contributions: [],
        createdAt: Date.now(),
      },
    });

    const html = renderToStaticMarkup(createElement(App));
    expect(html).toContain('Insight');
    expect(html).toContain('Alert');
    expect(html).not.toContain('Intuito');
    expect(html).not.toContain('Allerta');
  });

  it('renders LiveRoomDialog in English and uses compareLocalizedText instead of hardcoded Italian localeCompare', () => {
    expect(liveRoomDialogSource).not.toContain(
      "localeCompare(b.trainerName, 'it')",
    );
    expect(liveRoomDialogSource).toContain('compareLocalizedText');

    setLanguage('en');
    const enHtml = renderToStaticMarkup(
      createElement(LiveRoomDialog, { open: true, onClose: vi.fn() }),
    );
    expect(enHtml).toContain(translate('liveRoom.title', undefined, 'en'));
    expect(enHtml).not.toContain('Stanza Live Multiplayer');

    toggleLanguage();
    expect(getLanguage()).toBe('it');
  });
});
