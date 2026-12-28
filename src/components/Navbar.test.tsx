import { createElement } from 'react';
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
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';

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

vi.mock('../hooks/useTheme', () => ({
  useTheme: () => ({
    theme: 'light',
    isLight: true,
    setTheme: vi.fn(),
    toggleTheme: vi.fn(),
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

import { Navbar } from './Navbar';
import navbarSource from './Navbar.tsx?raw';

const initialGameState = useGameStore.getState();
const initialRoomState = useRoomStore.getState();

beforeEach(() => {
  mockLang = 'it';
  setEnMessagesForTests(enMessages);
  useRoomStore.setState(initialRoomState, true);
  useGameStore.setState({
    ...initialGameState,
    uiRole: 'master',
    activeTab: 'master',
  });
});

afterEach(() => {
  resetEnMessagesForTests();
  useGameStore.setState(initialGameState, true);
  useRoomStore.setState(initialRoomState, true);
});

describe('Navbar invite URL copy controls', () => {
  it('renders both mobile and desktop copy-invite buttons when connected to a live room', () => {
    useRoomStore.setState({
      ...initialRoomState,
      status: 'connected',
      roomCode: 'PIKA-7K9M-2X4Q-8N3V',
      role: 'master',
      isOnline: true,
    });

    const itHtml = renderToStaticMarkup(createElement(Navbar, { data: null }));
    const itMatches = itHtml.match(/aria-label="Copia link invito"/g) ?? [];
    // 1 mobile (sm:hidden) + 1 desktop (hidden sm:inline-flex)
    expect(itMatches).toHaveLength(2);

    mockLang = 'en';
    const enHtml = renderToStaticMarkup(createElement(Navbar, { data: null }));
    const enMatches = enHtml.match(/aria-label="Copy invite link"/g) ?? [];
    expect(enMatches).toHaveLength(2);
  });

  it('omits copy-invite buttons when disconnected from live room', () => {
    const html = renderToStaticMarkup(createElement(Navbar, { data: null }));
    expect(html).not.toContain('aria-label="Copia link invito"');
    expect(html).not.toContain('aria-label="Copy invite link"');
  });

  it('copies the full invite URL via buildRoomInviteUrl with clipboard fallback', () => {
    expect(navbarSource).toContain('const inviteUrl = buildRoomInviteUrl(roomCode);');
    expect(navbarSource).toContain('navigator.clipboard.writeText(inviteUrl)');
    expect(navbarSource).toContain('field.value = inviteUrl;');
  });
});
