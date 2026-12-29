import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppLanguage, TranslationKey, TranslationParams } from '../i18n';
import {
  getIntlLocale,
  resetEnMessagesForTests,
  setEnMessagesForTests,
  translate,
} from '../i18n';
import { enMessages } from '../i18n/en';

let mockLang: AppLanguage = 'it';

vi.mock('../i18n/useI18n', () => ({
  useI18n: () => ({
    lang: mockLang,
    intlLocale: getIntlLocale(mockLang),
    dataOverlayVersion: 0,
    setLanguage: vi.fn(),
    toggleLanguage: vi.fn(),
    t: (key: TranslationKey, params?: TranslationParams) =>
      translate(key, params, mockLang),
  }),
}));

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

import { WelcomeRoleScreen } from './WelcomeRoleScreen';
import welcomeSource from './WelcomeRoleScreen.tsx?raw';
import { useGameStore } from '../store/useGameStore';

const initialGameState = useGameStore.getState();

beforeEach(() => {
  mockLang = 'it';
  resetEnMessagesForTests();
  setEnMessagesForTests(enMessages);
  useGameStore.setState(initialGameState, true);
});

afterEach(() => {
  resetEnMessagesForTests();
  useGameStore.setState(initialGameState, true);
});

describe('WelcomeRoleScreen invite banner and one-click room creation', () => {
  it('shows the pending invite room code banner when pendingInviteRoomCode is set (IT & EN)', () => {
    useGameStore.setState({
      ...initialGameState,
      pendingInviteRoomCode: 'PIKA-7K9M-2X4Q-8N3V',
    });

    mockLang = 'it';
    const itHtml = renderToStaticMarkup(<WelcomeRoleScreen />);
    expect(itHtml).toContain('Invito alla Stanza Live:');
    expect(itHtml).toContain('PIKA-7K9M-2X4Q-8N3V');

    mockLang = 'en';
    const enHtml = renderToStaticMarkup(<WelcomeRoleScreen />);
    expect(enHtml).toContain('Live Room Invite:');
    expect(enHtml).toContain('PIKA-7K9M-2X4Q-8N3V');
    expect(enHtml).not.toContain('Invito alla Stanza Live:');
  });

  it('does not show the pending invite banner when pendingInviteRoomCode is null', () => {
    const html = renderToStaticMarkup(<WelcomeRoleScreen />);
    expect(html).not.toContain('Invito alla Stanza Live:');
    expect(html).not.toContain('Live Room Invite:');
  });

  it('calls useRoomStore.getState().createRoom(cleanName) immediately when choosing master with openRoom=true', () => {
    expect(welcomeSource).toContain('useRoomStore.getState().createRoom(cleanName)');
    expect(welcomeSource).toContain("setRoomDialogIntent(role === 'master' ? 'create' : 'join')");
    expect(welcomeSource).toContain('setRoomDialogOpen(true)');
  });

  it('shows first-Pokemon CTA and opt-in demo party button by default when team is empty (IT & EN)', () => {
    expect(useGameStore.getState().team).toEqual([]);

    mockLang = 'it';
    const itHtml = renderToStaticMarkup(<WelcomeRoleScreen />);
    expect(itHtml).toContain('Inizia: aggiungi il primo Pokémon');
    expect(itHtml).toContain('Prova squadra demo (Bulbasaur e Sparky)');
    expect(itHtml).not.toContain('Inizia come Giocatore');

    mockLang = 'en';
    const enHtml = renderToStaticMarkup(<WelcomeRoleScreen />);
    expect(enHtml).toContain('Start: add your first Pokémon');
    expect(enHtml).toContain('Try demo party (Bulbasaur &amp; Sparky)');
    expect(enHtml).not.toContain('Start as Player');
  });

  it('hides opt-in demo party button and shows Start as Player when a saved party already exists', () => {
    useGameStore.getState().loadDemoSession('Marco');
    useGameStore.setState({ uiRole: null });

    mockLang = 'it';
    const itHtml = renderToStaticMarkup(<WelcomeRoleScreen />);
    expect(itHtml).toContain('Inizia come Giocatore');
    expect(itHtml).not.toContain('Inizia: aggiungi il primo Pokémon');
    expect(itHtml).not.toContain('Prova squadra demo (Bulbasaur e Sparky)');

    mockLang = 'en';
    const enHtml = renderToStaticMarkup(<WelcomeRoleScreen />);
    expect(enHtml).toContain('Start as Player');
    expect(enHtml).not.toContain('Start: add your first Pokémon');
    expect(enHtml).not.toContain('Try demo party (Bulbasaur &amp; Sparky)');
  });

  it('wires the opt-in demo button to loadDemoSession(cleanName) and keeps pendingOpenAddPokemon for empty team', () => {
    expect(welcomeSource).toContain('loadDemoSession(cleanName)');
    expect(welcomeSource).toContain("setPendingOpenAddPokemon(role === 'player' && !openRoom && teamEmpty)");
  });
});
