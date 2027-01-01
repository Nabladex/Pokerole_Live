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

function getTabButtonTag(html: string, tabId: string): string {
  const match = html.match(
    new RegExp(`<button[^>]*id="tab-${tabId}"[^>]*>`),
  );
  return match?.[0] ?? '';
}

describe('Navbar activeTab clamping for Player views', () => {
  it('renders tab-team as selected with active styling when activeTab is master in local Player mode', () => {
    useGameStore.setState({
      ...initialGameState,
      uiRole: 'player',
      activeTab: 'master',
    });

    const html = renderToStaticMarkup(createElement(Navbar, { data: null }));
    const teamTabTag = getTabButtonTag(html, 'team');

    expect(html).not.toContain('id="tab-master"');
    expect(teamTabTag).toContain('aria-selected="true"');
    expect(teamTabTag).toContain('bg-[#B82525]');
    expect(getTabButtonTag(html, 'arena')).toContain('aria-selected="false"');
    expect(getTabButtonTag(html, 'map')).toContain('aria-selected="false"');
    expect(getTabButtonTag(html, 'contest')).toContain('aria-selected="false"');
  });

  it('renders tab-team as selected with active styling when activeTab is master in Live Room Player mode', () => {
    useGameStore.setState({
      ...initialGameState,
      uiRole: 'master',
      activeTab: 'master',
    });
    useRoomStore.setState({
      ...initialRoomState,
      status: 'connected',
      roomCode: 'PIKA-7K9M-2X4Q-8N3V',
      role: 'player',
      isOnline: true,
    });

    const html = renderToStaticMarkup(createElement(Navbar, { data: null }));
    const teamTabTag = getTabButtonTag(html, 'team');

    expect(html).not.toContain('id="tab-master"');
    expect(teamTabTag).toContain('aria-selected="true"');
    expect(teamTabTag).toContain('bg-[#B82525]');
    expect(getTabButtonTag(html, 'arena')).toContain('aria-selected="false"');
    expect(useGameStore.getState().activeTab).toBe('master');
  });
});

describe('Navbar help navigation shop context reset', () => {
  it('defines openDefaultShop to reset tab, category, context title, and bump open token', () => {
    const helperMatch = navbarSource.match(
      /const openDefaultShop = useCallback\(\(\) => \{([\s\S]*?)\}, \[\]\);/,
    );
    expect(helperMatch).not.toBeNull();
    const helperBody = helperMatch?.[1] ?? '';
    expect(helperBody).toContain("setShopInitialTab('bag');");
    expect(helperBody).toContain("setShopInitialCategory('all');");
    expect(helperBody).toContain('setShopContextTitle(null);');
    expect(helperBody).toContain('setShopOpenToken((n) => n + 1);');
    expect(helperBody).toContain('setShopOpen(true);');
  });

  it('routes handleHelpNavigate case shop and top bar button through openDefaultShop', () => {
    const helpCaseMatch = navbarSource.match(
      /case 'shop':([\s\S]*?)break;/,
    );
    expect(helpCaseMatch).not.toBeNull();
    const helpCaseBody = helpCaseMatch?.[1] ?? '';
    expect(helpCaseBody).toContain('openDefaultShop();');
    expect(helpCaseBody).not.toContain('setShopOpen(true)');

    expect(navbarSource).toContain('onClick={openDefaultShop}');
  });

  it('keeps contextual SHOP_OPEN_EVENT handling intact in handleOpenShop', () => {
    const openShopMatch = navbarSource.match(
      /const handleOpenShop = \(event: Event\) => \{([\s\S]*?)\};/,
    );
    expect(openShopMatch).not.toBeNull();
    const openShopBody = openShopMatch?.[1] ?? '';
    expect(openShopBody).toContain("setShopInitialTab(detail?.tab ?? 'shop');");
    expect(openShopBody).toContain("setShopInitialCategory(detail?.category ?? 'all');");
    expect(openShopBody).toContain('setShopContextTitle(detail?.contextTitle ?? null);');
    expect(openShopBody).toContain('setShopOpenToken((n) => n + 1);');
    expect(openShopBody).toContain('setShopOpen(true);');
  });
});

