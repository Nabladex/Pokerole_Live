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

import { createContestState } from '../engine';
import type { GameData } from '../hooks/useGameData';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../i18n';
import { enMessages } from '../i18n/en';
import { itMessages, type TranslationKey } from '../i18n/it';
import type { RoomPlayerEntry } from '../services/roomHelpers';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type { MoveData, PokemonSpecies, TypeChart } from '../types';
import { ContestView } from './ContestView';
import contestViewSource from './ContestView.tsx?raw';

const PIKACHU_SPECIES = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 3,
  attributes: {
    strength: { min: 2, max: 4 },
    dexterity: { min: 2, max: 5 },
    vitality: { min: 1, max: 3 },
    special: { min: 2, max: 4 },
    insight: { min: 2, max: 4 },
  },
  abilities: ['Static'],
  recommendedRank: 'starter',
  learnset: [{ moveId: 'thunderbolt', rank: 'starter' }],
} as unknown as PokemonSpecies;

const THUNDERBOLT_MOVE = {
  id: 'thunderbolt',
  name: 'Thunderbolt',
  nameIt: 'Fulmine',
  type: 'Electric',
  category: 'Special',
  power: 3,
  accuracy: 'Dexterity + Channel',
  damagePool: 'Special',
  target: '1 Foe',
  effect: 'May paralyze',
  effectIt: 'Può paralizzare',
  priority: 0,
  addedEffects: [],
} as unknown as MoveData;

const MINIMAL_GAME_DATA: GameData = {
  pokedex: [PIKACHU_SPECIES],
  speciesMap: { pikachu: PIKACHU_SPECIES },
  moves: [THUNDERBOLT_MOVE],
  movesMap: { thunderbolt: THUNDERBOLT_MOVE },
  typeChart: {} as TypeChart,
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
};

const MINIMAL_ROOM_PLAYER: RoomPlayerEntry = {
  playerId: 'player-1',
  role: 'player',
  trainerName: 'Red',
  trainerRank: 'starter',
  team: [],
  pcBox: [],
  eggs: [],
  joinedAt: 1000,
  updatedAt: 1000,
  lastPatchId: 'patch-1',
};

const initialGameState = useGameStore.getState();

function extractRootOpenTag(html: string): string {
  const withoutPreloads = html.replace(/^(?:<link\b[^>]*\/?>)+/i, '');
  const match = withoutPreloads.match(/^<[a-z]+[^>]*>/i);
  return match ? match[0] : '';
}

function makeBaseContest() {
  return createContestState({
    title: 'Gara di Cuoripoli',
    category: 'cool',
    rank: 'starter',
    maxRounds: 3,
    participants: [
      {
        refId: 'p1',
        name: 'Pikachu',
        speciesId: 'pikachu',
        ownerPlayerId: 'local-player',
        ownerName: 'Red',
        socialStats: {
          cool: 3,
          beauty: 2,
          cute: 3,
          clever: 2,
          tough: 2,
        },
        performSkill: 2,
      },
    ],
  });
}

describe('ContestView i18n migration', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    setEnMessagesForTests(enMessages);
    useGameStore.setState(initialGameState, true);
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

  afterEach(() => {
    resetEnMessagesForTests();
    resetLanguageStoreForTests();
  });

  it('maintains 1:1 contest.* key parity with non-empty strings and WCAG Label-in-Name', () => {
    const itContestKeys = (Object.keys(itMessages) as TranslationKey[])
      .filter((k) => k.startsWith('contest.'))
      .sort();
    const enContestKeys = (Object.keys(enMessages) as TranslationKey[])
      .filter((k) => k.startsWith('contest.'))
      .sort();

    expect(itContestKeys.length).toBeGreaterThan(100);
    expect(enContestKeys).toEqual(itContestKeys);

    for (const key of itContestKeys) {
      expect(itMessages[key].trim().length, `empty it key ${key}`).toBeGreaterThan(0);
      expect(enMessages[key].trim().length, `empty en key ${key}`).toBeGreaterThan(0);
    }

    expect(itMessages['contest.setup.removeAddedParticipantAria']).toMatch(
      new RegExp(`^${itMessages['contest.setup.added']}:`),
    );
    expect(enMessages['contest.setup.removeAddedParticipantAria']).toMatch(
      new RegExp(`^${enMessages['contest.setup.added']}:`),
    );
  });

  it('uses useI18n without Italian fallback lang wrapper or direct .*It metadata reads', () => {
    expect(contestViewSource).toContain('useI18n');
    expect(contestViewSource).not.toContain('useItalianFallbackLangProps');
    expect(contestViewSource).not.toMatch(/\.(?:labelIt|descriptionIt|nameIt)\b/);
  });

  it('renders the empty player state in IT and EN without lang="it"', () => {
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'TEST',
      role: 'player',
      roomDoc: {
        roomCode: 'TEST',
        masterId: 'master-1',
        createdAt: 1000,
        updatedAt: 1000,
        players: { 'player-1': MINIMAL_ROOM_PLAYER },
        combatLog: [],
      } as unknown as ReturnType<typeof useRoomStore.getState>['roomDoc'],
    });

    setLanguage('it');
    const itHtml = renderToStaticMarkup(createElement(ContestView, { data: MINIMAL_GAME_DATA }));
    expect(itHtml).toContain('Gare Pokémon');
    expect(itHtml).toContain('Nessuna Gara Pokémon in corso');

    setLanguage('en');
    const enHtml = renderToStaticMarkup(createElement(ContestView, { data: MINIMAL_GAME_DATA }));
    expect(enHtml).not.toContain('lang="it"');
    expect(enHtml).toContain('Pokémon Contests');
    expect(enHtml).toContain('No Pokémon Contest in progress');
    expect(enHtml).not.toContain('Nessuna Gara Pokémon in corso');
  });

  it('renders the setup view in IT and EN without lang="it"', () => {
    setLanguage('it');
    const itHtml = renderToStaticMarkup(createElement(ContestView, { data: MINIMAL_GAME_DATA }));
    expect(itHtml).toContain('Configura Nuova Gara');
    expect(itHtml).toContain('Iniziale');
    expect(itHtml).toContain('Fiocco in palio:');

    setLanguage('en');
    const enHtml = renderToStaticMarkup(createElement(ContestView, { data: MINIMAL_GAME_DATA }));
    expect(extractRootOpenTag(enHtml)).toMatch(/^<section\b/);
    expect(extractRootOpenTag(enHtml)).not.toContain('lang="it"');
    expect(enHtml).toContain('Configure New Contest');
    expect(enHtml).toContain('Starter');
    expect(enHtml).toContain('Prize Ribbon:');
    expect(enHtml).toContain('Beauty Ribbon');
    expect(enHtml).toContain('Start Contest (Introduction Phase)');
    expect(enHtml).not.toContain('Configura Nuova Gara');
  });

  it('renders active introduction, appeal, and results phases in English without lang="it"', () => {
    const introContest = makeBaseContest();
    useGameStore.setState({ activeContest: introContest });

    setLanguage('en');
    const introHtml = renderToStaticMarkup(createElement(ContestView, { data: MINIMAL_GAME_DATA }));
    expect(introHtml).not.toContain('lang="it"');
    expect(introHtml).toContain('1. Introduction');
    expect(introHtml).toContain('Roll Introduction');
    expect(introHtml).toContain('Advance to Appeal →');

    const appealContest = {
      ...introContest,
      phase: 'appeal' as const,
      appeals: [
        {
          id: 'a1',
          round: 1,
          participantId: introContest.participants[0].id,
          moveId: 'thunderbolt',
          moveName: 'Thunderbolt',
          moveCategory: 'cool' as const,
          dicePool: 5,
          successes: 3,
          crowdBonus: 1,
          totalPoints: 4,
          hypeBefore: 0,
          hypeAfter: 1,
          jamApplied: 0,
          repeatPenalty: false,
          noteIt: 'Mossa in categoria (+1 dado) · Applauso del pubblico (+1)!',
        },
      ],
    };
    useGameStore.setState({ activeContest: appealContest });

    const appealHtml = renderToStaticMarkup(createElement(ContestView, { data: MINIMAL_GAME_DATA }));
    expect(appealHtml).not.toContain('lang="it"');
    expect(appealHtml).toContain('2. Appeal');
    expect(appealHtml).toContain('Choose Move for Appeal');
    expect(appealHtml).toContain('Thunderbolt');
    expect(appealHtml).toContain('In category (+1 die, +1 Excitement)');
    expect(appealHtml).toContain('Crowd applause! (+1 points, Excitement reset)');
    expect(appealHtml).toContain('Appeal Log');
    expect(appealHtml).toContain('Live Judges’ Standings');

    const resultsContest = {
      ...appealContest,
      phase: 'results' as const,
    };
    useGameStore.setState({ activeContest: resultsContest });

    const resultsHtml = renderToStaticMarkup(createElement(ContestView, { data: MINIMAL_GAME_DATA }));
    expect(resultsHtml).not.toContain('lang="it"');
    expect(resultsHtml).toContain('Final Awards');
    expect(resultsHtml).toContain('Cool Ribbon — Gara di Cuoripoli (Starter)');
    expect(resultsHtml).toContain('Award Ribbon to Winner');
    expect(resultsHtml).toContain('Finish &amp; New Contest');
  });
});
