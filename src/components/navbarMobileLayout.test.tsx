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
import type { AppTheme } from '../utils/theme';

let mockLang: AppLanguage = 'it';
let mockTheme: AppTheme = 'light';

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
    theme: mockTheme,
    isLight: mockTheme === 'light',
    setTheme: vi.fn(),
    toggleTheme: vi.fn(),
  }),
}));

vi.mock('../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useGameStore')>();
  const mockUseGameStore = Object.assign(
    <T,>(selector?: (state: ReturnType<typeof actual.useGameStore.getState>) => T) => {
      const state = actual.useGameStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useGameStore,
  );
  return {
    ...actual,
    useGameStore: mockUseGameStore,
  };
});

vi.mock('../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useRoomStore')>();
  const mockUseRoomStore = Object.assign(
    <T,>(selector?: (state: ReturnType<typeof actual.useRoomStore.getState>) => T) => {
      const state = actual.useRoomStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useRoomStore,
  );
  return {
    ...actual,
    useRoomStore: mockUseRoomStore,
  };
});

import { LanguageSwitch } from './LanguageSwitch';
import { Navbar } from './Navbar';
import { ThemeSwitch } from './ThemeSwitch';

const initialGameState = useGameStore.getState();
const initialRoomState = useRoomStore.getState();

function getUtilityStripHtml(html: string): string {
  const start = html.indexOf('id="navbar-utility-strip"');
  expect(start).toBeGreaterThan(-1);
  return html.slice(start);
}

describe('Mobile Navbar layout overflow regressions', () => {
  beforeEach(() => {
    mockLang = 'it';
    mockTheme = 'light';
    setEnMessagesForTests(enMessages);
    useRoomStore.setState(initialRoomState);
    useGameStore.setState({
      ...initialGameState,
      uiRole: 'player',
      activeTab: 'team',
      trainer: {
        ...initialGameState.trainer,
        pokedex: {
          seenSpeciesIds: ['pikachu'],
          caughtSpeciesIds: ['pikachu'],
        },
      },
    });
  });

  afterEach(() => {
    resetEnMessagesForTests();
    useGameStore.setState(initialGameState);
    useRoomStore.setState(initialRoomState);
  });

  it('wraps the Navbar action row with min-w-0, max-w-full, and compact mobile padding in Italian', () => {
    const html = renderToStaticMarkup(createElement(Navbar, { data: null }));

    expect(html).toContain(
      'class="order-2 flex min-w-0 max-w-full flex-wrap items-center gap-1 sm:gap-1.5 md:order-3"',
    );
    expect(html).not.toContain(
      'class="order-2 flex items-center gap-1.5 md:order-3"',
    );
    expect(html).toContain('role="group" aria-label="Ruolo"');
    expect(html).toContain(
      'class="min-h-7 rounded-md px-1.5 font-bold transition-colors sm:px-2.5 bg-[#F1F1F3] text-[#232323] shadow-2xs"',
    );
    expect(html).toContain(
      'class="pr-target-min inline-flex min-h-8 items-center gap-1.5 rounded-lg border border-[#8C1818] bg-[#B82525] px-2 py-1 text-xs font-bold text-white transition-colors hover:bg-[#8C1818] sm:px-2.5"',
    );
    expect(html).toContain('<span class="sr-only sm:not-sr-only">Pokédex</span>');
    expect(html).toContain('>1</span>');
  });

  it('preserves compact wrapping markup and localized ARIA attributes in English with 3-digit Pokédex badge', () => {
    mockLang = 'en';
    const caughtSpeciesIds = Array.from(
      { length: 151 },
      (_, idx) => `species-${idx + 1}`,
    );
    useGameStore.setState((state) => ({
      ...state,
      uiRole: 'master',
      trainer: {
        ...state.trainer,
        pokedex: {
          seenSpeciesIds: caughtSpeciesIds,
          caughtSpeciesIds,
        },
      },
    }));

    const html = renderToStaticMarkup(createElement(Navbar, { data: null }));

    expect(html).toContain(
      'class="order-2 flex min-w-0 max-w-full flex-wrap items-center gap-1 sm:gap-1.5 md:order-3"',
    );
    expect(html).toContain('role="group" aria-label="Role"');
    expect(html).toContain('>Player</button>');
    expect(html).toContain('>Master</button>');
    expect(html).toContain('>151</span>');
    expect(html).toContain('role="switch"');
    expect(html).toContain('aria-checked="false"');
  });

  it('renders ThemeSwitch as a 32px icon-only switch below sm while keeping full label at sm+ and ARIA attributes', () => {
    mockTheme = 'light';
    const lightHtml = renderToStaticMarkup(createElement(ThemeSwitch));

    expect(lightHtml).toContain('role="switch"');
    expect(lightHtml).toContain('aria-checked="false"');
    expect(lightHtml).toContain('aria-label="Cambia tra Light Mode e Dark Mode"');
    expect(lightHtml).toContain(
      'title="Tema attivo: Light Mode (clicca per Dark Mode)"',
    );
    expect(lightHtml).toContain(
      'inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-2 py-1 text-xs font-semibold leading-none transition-colors sm:px-2.5',
    );
    expect(lightHtml).toContain('<span class="hidden sm:inline">Light Mode</span>');
    expect(lightHtml).not.toContain('sm:hidden');

    mockTheme = 'dark';
    const darkHtml = renderToStaticMarkup(createElement(ThemeSwitch));

    expect(darkHtml).toContain('role="switch"');
    expect(darkHtml).toContain('aria-checked="true"');
    expect(darkHtml).toContain('aria-label="Cambia tra Light Mode e Dark Mode"');
    expect(darkHtml).toContain(
      'title="Tema attivo: Dark Mode (clicca per Light Mode)"',
    );
    expect(darkHtml).toContain('<span class="hidden sm:inline">Dark Mode</span>');
    expect(darkHtml).not.toContain('sm:hidden');
  });

  it('renders only the active locale code below sm in LanguageSwitch while preserving sm+ layout and ARIA', () => {
    mockLang = 'it';
    const itHtml = renderToStaticMarkup(createElement(LanguageSwitch));

    expect(itHtml).toContain('aria-label="IT EN: Cambia lingua tra italiano e inglese"');
    expect(itHtml).toContain(
      'title="Lingua attiva: Italiano (clicca per passare a English)"',
    );
    expect(itHtml).toContain(
      '<span class="rounded bg-[var(--pr-primary)] px-1 py-0.5 text-[11px] font-bold text-[var(--pr-on-primary)]">IT</span>',
    );
    expect(itHtml).toContain(
      '<span class="hidden text-[10px] text-[var(--pr-text-subtle)] sm:inline" aria-hidden="true">/</span>',
    );
    expect(itHtml).toContain(
      '<span class="hidden px-0.5 text-[11px] font-medium text-[var(--pr-text-muted)] sm:inline">EN</span>',
    );

    mockLang = 'en';
    const enHtml = renderToStaticMarkup(createElement(LanguageSwitch));

    expect(enHtml).toContain(
      'aria-label="IT EN: Switch language between Italian and English"',
    );
    expect(enHtml).toContain(
      'title="Active language: English (click to switch to Italian)"',
    );
    expect(enHtml).toContain(
      '<span class="hidden px-0.5 text-[11px] font-medium text-[var(--pr-text-muted)] sm:inline">IT</span>',
    );
    expect(enHtml).toContain(
      '<span class="hidden text-[10px] text-[var(--pr-text-subtle)] sm:inline" aria-hidden="true">/</span>',
    );
    expect(enHtml).toContain(
      '<span class="rounded bg-[var(--pr-primary)] px-1 py-0.5 text-[11px] font-bold text-[var(--pr-on-primary)]">EN</span>',
    );
  });

  it('renders only one mobile Live Room button in disconnected state and none inside #navbar-utility-strip', () => {
    for (const lang of ['it', 'en'] as const) {
      mockLang = lang;
      const html = renderToStaticMarkup(createElement(Navbar, { data: null }));
      const utilityStripHtml = getUtilityStripHtml(html);
      const topBarHtml = html.slice(0, html.indexOf('id="navbar-utility-strip"'));
      const liveShortLabel = translate('nav.liveShort', undefined, lang);

      expect(utilityStripHtml).not.toContain('lucide-radio');
      expect(utilityStripHtml).not.toContain(`>${liveShortLabel}</span>`);

      const mobileTopBarLiveMatches = topBarHtml.match(
        new RegExp(`<span class="max-w-\\[84px\\] truncate">${liveShortLabel}</span>`, 'g'),
      );
      expect(mobileTopBarLiveMatches).toHaveLength(1);

      const allRadioButtons = html.match(/<button\b[^>]*>[\s\S]*?lucide-radio[\s\S]*?<\/button>/g) ?? [];
      // Exactly 2 radio buttons total in disconnected state: 1 mobile (sm:hidden) in top bar + 1 desktop (hidden sm:inline-flex)
      expect(allRadioButtons).toHaveLength(2);
      expect(allRadioButtons.filter((btn) => btn.includes('sm:inline-flex'))).toHaveLength(1);
      expect(allRadioButtons.filter((btn) => !btn.includes('sm:inline-flex'))).toHaveLength(1);
    }
  });

  it('renders only one mobile Live Room button with roomCode in active room state and none inside #navbar-utility-strip', () => {
    useRoomStore.setState({
      ...initialRoomState,
      status: 'connected',
      roomCode: 'AB12CD',
      role: 'player',
      isOnline: true,
    });

    for (const lang of ['it', 'en'] as const) {
      mockLang = lang;
      const html = renderToStaticMarkup(createElement(Navbar, { data: null }));
      const utilityStripHtml = getUtilityStripHtml(html);
      const topBarHtml = html.slice(0, html.indexOf('id="navbar-utility-strip"'));

      expect(utilityStripHtml).not.toContain('lucide-radio');
      expect(utilityStripHtml).not.toContain('AB12CD');

      const mobileTopBarLiveMatches = topBarHtml.match(
        /<span class="max-w-\[84px\] truncate">AB12CD<\/span>/g,
      );
      expect(mobileTopBarLiveMatches).toHaveLength(1);

      // In active room state, desktop uses StatusDotIndicator; only the single top-bar mobile button renders lucide-radio
      const allRadioButtons = html.match(/<button\b[^>]*>[\s\S]*?lucide-radio[\s\S]*?<\/button>/g) ?? [];
      expect(allRadioButtons).toHaveLength(1);
    }
  });
});
