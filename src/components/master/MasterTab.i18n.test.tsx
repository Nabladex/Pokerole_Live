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

vi.mock('../../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useGameStore')>();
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

vi.mock('../../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useRoomStore')>();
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

import { enMessages } from '../../i18n/en';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import type { GameData } from '../../hooks/useGameData';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type { PokemonSpecies } from '../../types';
import { MasterTab } from '../MasterTab';
import {
  MasterStickyHeader,
  type MasterStickyHeaderProps,
} from './MasterStickyHeader';

const PIKACHU_SPECIES: PokemonSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 3,
  attributes: {
    strength: { min: 1, max: 4 },
    dexterity: { min: 2, max: 5 },
    vitality: { min: 1, max: 4 },
    special: { min: 2, max: 5 },
    insight: { min: 1, max: 4 },
  },
  suggestedRank: 'starter',
  evolutiveStage: 'First',
  evolutionInfoIt: '',
  heightM: 0.4,
  weightKg: 6.0,
  abilities: ['static'],
  descriptionIt: 'Test species.',
  learnset: [],
};

const MINIMAL_GAME_DATA: GameData = {
  pokedex: [PIKACHU_SPECIES],
  speciesMap: { pikachu: PIKACHU_SPECIES },
  moves: [],
  movesMap: {},
  typeChart: {} as GameData['typeChart'],
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
};

const initialGameState = useGameStore.getState();
const initialRoomState = useRoomStore.getState();

function makeStickyHeaderProps(
  overrides: Partial<MasterStickyHeaderProps> = {},
): MasterStickyHeaderProps {
  return {
    collapseAllAccordions: vi.fn(),
    expandAllAccordions: vi.fn(),
    getLiveError: (fallback) => fallback,
    isActionBusy: () => false,
    isLive: true,
    masterToast: { kind: 'ok', text: 'Toast ok' },
    openHelpDialog: vi.fn(),
    roomCode: 'PIKA-1234',
    roomHideEnemyDetails: false,
    roomParticipantsCount: 3,
    runBusyAction: vi.fn(async (_k, fn) => fn()),
    setMasterToast: vi.fn(),
    setRoomDialogOpen: vi.fn(),
    setRoomHideEnemyDetails: vi.fn(async () => true),
    showMasterToast: vi.fn(),
    ...overrides,
  };
}

describe('MasterStickyHeader and MasterTab i18n', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    setEnMessagesForTests(enMessages);
    useGameStore.setState(initialGameState, true);
    useRoomStore.setState(initialRoomState, true);
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    useGameStore.setState(initialGameState, true);
    useRoomStore.setState(initialRoomState, true);
  });

  it('renders MasterStickyHeader in Italian and English (live and offline states)', () => {
    setLanguage('it');
    const itLiveHtml = renderToStaticMarkup(
      <MasterStickyHeader {...makeStickyHeaderProps()} />,
    );
    expect(itLiveHtml).toContain('Regia Narratore');
    expect(itLiveHtml).toContain('Pannello Master');
    expect(itLiveHtml).toContain('Cheat-Sheet Corebook');
    expect(itLiveHtml).toContain('Guida Master');
    expect(itLiveHtml).toContain('Nascondi PS/PV Nemici');
    expect(itLiveHtml).toContain('Espandi tutto');
    expect(itLiveHtml).toContain('Comprimi tutto');
    expect(itLiveHtml).toContain('aria-label="Chiudi notifica Master"');

    setLanguage('en');
    const enLiveHtml = renderToStaticMarkup(
      <MasterStickyHeader
        {...makeStickyHeaderProps({ roomHideEnemyDetails: true })}
      />,
    );
    expect(enLiveHtml).toContain('Game Master Desk');
    expect(enLiveHtml).toContain('Master Panel');
    expect(enLiveHtml).toContain('Corebook Cheat-Sheet');
    expect(enLiveHtml).toContain('GM Guide');
    expect(enLiveHtml).toContain('Enemy HP/Will Hidden');
    expect(enLiveHtml).toContain('Expand all');
    expect(enLiveHtml).toContain('Collapse all');
    expect(enLiveHtml).toContain('aria-label="Close Master notification"');
    expect(enLiveHtml).not.toContain('Regia Narratore');
    expect(enLiveHtml).not.toContain('Pannello Master');
    expect(enLiveHtml).not.toContain('Espandi tutto');

    const enOfflineHtml = renderToStaticMarkup(
      <MasterStickyHeader
        {...makeStickyHeaderProps({ isLive: false, roomCode: null })}
      />,
    );
    expect(enOfflineHtml).toContain('Create Live Room');
    expect(enOfflineHtml).not.toContain('Crea Stanza Live');
  });

  it('renders MasterTab accordion headers, badges, and sub-tabs in Italian and English', () => {
    useGameStore.setState({
      ...initialGameState,
      sceneClock: {
        day: 4,
        timeOfDay: 'night',
        environment: 'cave',
        sceneCount: 2,
      },
      extendedCheck: {
        id: 'ext-1',
        title: 'Tracking',
        targetSuccesses: 6,
        currentSuccesses: 2,
        currentRound: 1,
        status: 'active',
        contributions: [],
        createdAt: 1,
      },
    });

    setLanguage('it');
    const itHtml = renderToStaticMarkup(<MasterTab data={MINIMAL_GAME_DATA} />);
    expect(itHtml).toContain('Campagna, Scena &amp; Diario');
    expect(itHtml).toContain('Giorno');
    expect(itHtml).toContain('Notte');
    expect(itHtml).toContain('Caverna');
    expect(itHtml).toContain('Prova Estesa:');
    expect(itHtml).toContain('Orologio &amp; Nuovo Giorno');
    expect(itHtml).toContain('Prove Estese');
    expect(itHtml).toContain('Diario Condiviso');
    expect(itHtml).toContain('Pokémon Selvatici &amp; Habitat');
    expect(itHtml).toContain('Allenatori PNG &amp; Squadre');
    expect(itHtml).toContain('Toolkit Rapido &amp; Backup');
    expect(itHtml).toContain('Giocatori, Schede &amp; Regali');
    expect(itHtml).toContain('Sessione Locale');
    expect(itHtml).toContain('Pokédex libero');

    setLanguage('en');
    const enHtml = renderToStaticMarkup(<MasterTab data={MINIMAL_GAME_DATA} />);
    expect(enHtml).toContain('Campaign, Scene &amp; Journal');
    expect(enHtml).toContain('Day');
    expect(enHtml).toContain('Night');
    expect(enHtml).toContain('Cave');
    expect(enHtml).toContain('Extended Check:');
    expect(enHtml).toContain('Clock &amp; New Day');
    expect(enHtml).toContain('Extended Checks');
    expect(enHtml).toContain('Shared Journal');
    expect(enHtml).toContain('Wild Pokémon &amp; Habitats');
    expect(enHtml).toContain('NPC Trainers &amp; Teams');
    expect(enHtml).toContain('Quick Toolkit &amp; Backup');
    expect(enHtml).toContain('Players, Sheets &amp; Gifts');
    expect(enHtml).toContain('Local Session');
    expect(enHtml).toContain('Pokédex unlocked');
    expect(enHtml).toContain('aria-label="Campaign, Scene &amp; Journal subsections"');
    expect(enHtml).not.toContain('Campagna, Scena &amp; Diario');
    expect(enHtml).not.toContain('Pokémon Selvatici &amp; Habitat');
    expect(enHtml).not.toContain('Allenatori PNG &amp; Squadre');
    expect(enHtml).not.toContain('Toolkit Rapido &amp; Backup');
    expect(enHtml).not.toContain('Giocatori, Schede &amp; Regali');
  });
});
