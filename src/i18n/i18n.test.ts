import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enMessages } from './en';
import {
  LANGUAGE_STORAGE_KEY,
  compareLocalizedText,
  detectBrowserLanguage,
  ensureEnMessagesLoaded,
  formatLocalizedDate,
  formatLocalizedNumber,
  formatLocalizedTime,
  getEnMessagesVersion,
  getInitialLanguage,
  getIntlLocale,
  getLanguage,
  initLanguage,
  itMessages,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  resetLocaleCachesForTests,
  setEnMessagesForTests,
  setLanguage,
  subscribeEnMessages,
  subscribeLanguage,
  toggleLanguage,
  translate,
} from './index';

function createMemoryStorage(initial: Record<string, string> = {}) {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    getItem: vi.fn((key: string) => data.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => {
      data.set(key, value);
    }),
    removeItem: vi.fn((key: string) => {
      data.delete(key);
    }),
    clear: vi.fn(() => {
      data.clear();
    }),
    key: vi.fn((index: number) => Array.from(data.keys())[index] ?? null),
    get length() {
      return data.size;
    },
  };
}

function stubDomEnv(options: {
  storage?: Record<string, string>;
  navigatorLanguage?: string;
} = {}) {
  const localStorage = createMemoryStorage(options.storage);
  const listeners = new Map<string, Set<(event: StorageEvent) => void>>();

  const mockWindow = {
    localStorage,
    addEventListener: vi.fn(
      (type: string, handler: (event: StorageEvent) => void) => {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type)!.add(handler);
      },
    ),
    removeEventListener: vi.fn(
      (type: string, handler: (event: StorageEvent) => void) => {
        listeners.get(type)?.delete(handler);
      },
    ),
    dispatchStorage(key: string | null, newValue: string | null) {
      const event = { key, newValue } as StorageEvent;
      listeners.get('storage')?.forEach((handler) => handler(event));
    },
  };

  const mockDocument = {
    documentElement: {
      lang: '',
    },
    title: '',
  };

  vi.stubGlobal('window', mockWindow);
  vi.stubGlobal('document', mockDocument);
  if (options.navigatorLanguage !== undefined) {
    vi.stubGlobal('navigator', { language: options.navigatorLanguage });
  } else {
    vi.stubGlobal('navigator', {});
  }

  return { localStorage, mockWindow, mockDocument };
}

describe('i18n core', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetLocaleCachesForTests();
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetLocaleCachesForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  describe('detectBrowserLanguage', () => {
    it('detects Italian variants as it', () => {
      expect(detectBrowserLanguage('it')).toBe('it');
      expect(detectBrowserLanguage('it-IT')).toBe('it');
      expect(detectBrowserLanguage('IT-CH')).toBe('it');
    });

    it('detects non-Italian locales as en', () => {
      expect(detectBrowserLanguage('en-US')).toBe('en');
      expect(detectBrowserLanguage('fr-FR')).toBe('en');
    });

    it('falls back to it when language is missing or empty', () => {
      vi.stubGlobal('navigator', {});
      expect(detectBrowserLanguage(undefined)).toBe('it');
      expect(detectBrowserLanguage(null)).toBe('it');
      expect(detectBrowserLanguage('')).toBe('it');
    });
  });

  describe('store & persistence', () => {
    it('prioritizes localStorage pokerole-lang over browser language', async () => {
      const { mockDocument } = stubDomEnv({
        storage: { [LANGUAGE_STORAGE_KEY]: 'en' },
        navigatorLanguage: 'it-IT',
      });

      expect(getInitialLanguage()).toBe('en');
      expect(initLanguage()).toBe('en');
      expect(getLanguage()).toBe('en');
      expect(mockDocument.documentElement.lang).toBe('en');
      await vi.waitFor(() => {
        expect(mockDocument.title).toBe('Pokérole 3.0 — RPG Companion');
      });
    });

    it('falls back to browser language when localStorage is empty', async () => {
      const { mockDocument } = stubDomEnv({
        navigatorLanguage: 'en-US',
      });

      expect(getInitialLanguage()).toBe('en');
      expect(initLanguage()).toBe('en');
      expect(mockDocument.documentElement.lang).toBe('en');
      await vi.waitFor(() => {
        expect(mockDocument.title).toBe('Pokérole 3.0 — RPG Companion');
      });
    });

    it('persists language on setLanguage and toggleLanguage and updates document.lang and document.title', async () => {
      const { localStorage, mockDocument } = stubDomEnv({
        navigatorLanguage: 'it-IT',
      });
      const listener = vi.fn();
      const unsubscribe = subscribeLanguage(listener);

      setLanguage('en');
      expect(getLanguage()).toBe('en');
      expect(localStorage.setItem).toHaveBeenCalledWith(LANGUAGE_STORAGE_KEY, 'en');
      expect(mockDocument.documentElement.lang).toBe('en');
      expect(listener).toHaveBeenCalledTimes(1);
      await vi.waitFor(() => {
        expect(mockDocument.title).toBe('Pokérole 3.0 — RPG Companion');
      });

      const toggled = toggleLanguage();
      expect(toggled).toBe('it');
      expect(getLanguage()).toBe('it');
      expect(localStorage.setItem).toHaveBeenCalledWith(LANGUAGE_STORAGE_KEY, 'it');
      expect(mockDocument.documentElement.lang).toBe('it');
      expect(mockDocument.title).toBe('Pokérole 3.0 — Companion GdR');
      expect(listener).toHaveBeenCalledTimes(2);

      unsubscribe();
    });

    it('syncs changes from window storage events and cleans up listener', async () => {
      const { mockWindow, mockDocument } = stubDomEnv({
        navigatorLanguage: 'it-IT',
      });
      const listener = vi.fn();
      const unsubscribe = subscribeLanguage(listener);

      expect(mockWindow.addEventListener).toHaveBeenCalledWith(
        'storage',
        expect.any(Function),
      );

      mockWindow.dispatchStorage(LANGUAGE_STORAGE_KEY, 'en');
      expect(getLanguage()).toBe('en');
      expect(mockDocument.documentElement.lang).toBe('en');
      expect(listener).toHaveBeenCalledTimes(1);
      await vi.waitFor(() => {
        expect(mockDocument.title).toBe('Pokérole 3.0 — RPG Companion');
      });

      mockWindow.dispatchStorage(LANGUAGE_STORAGE_KEY, 'it');
      expect(getLanguage()).toBe('it');
      expect(mockDocument.documentElement.lang).toBe('it');
      expect(mockDocument.title).toBe('Pokérole 3.0 — Companion GdR');
      expect(listener).toHaveBeenCalledTimes(2);

      unsubscribe();
      expect(mockWindow.removeEventListener).toHaveBeenCalledWith(
        'storage',
        expect.any(Function),
      );
    });

    it('does not overwrite Italian document.title if async EN load finishes after switching back to it', async () => {
      const { mockDocument } = stubDomEnv({
        navigatorLanguage: 'it-IT',
      });

      setLanguage('en');
      setLanguage('it');
      await ensureEnMessagesLoaded();

      expect(getLanguage()).toBe('it');
      expect(mockDocument.documentElement.lang).toBe('it');
      expect(mockDocument.title).toBe('Pokérole 3.0 — Companion GdR');
    });
  });

  describe('dictionaries & translate', () => {
    it('maintains 1:1 key parity between itMessages and enMessages', () => {
      const itKeys = Object.keys(itMessages).sort();
      const enKeys = Object.keys(enMessages).sort();
      expect(enKeys).toEqual(itKeys);
    });

    it('falls back cleanly to Italian before the EN chunk is loaded', () => {
      resetEnMessagesForTests();
      expect(translate('common.save', undefined, 'en')).toBe('Salva');
      expect(translate('common.close', undefined, 'en')).toBe('Chiudi');
    });

    it('lazy-loads EN messages, increments version, notifies subscribers, and translates in en', async () => {
      const versionBefore = getEnMessagesVersion();
      const listener = vi.fn();
      const unsubscribe = subscribeEnMessages(listener);

      try {
        await ensureEnMessagesLoaded();

        expect(getEnMessagesVersion()).toBe(versionBefore + 1);
        expect(listener).toHaveBeenCalledTimes(1);
        expect(translate('common.save', undefined, 'it')).toBe('Salva');
        expect(translate('common.save', undefined, 'en')).toBe('Save');
        expect(translate('common.close', undefined, 'it')).toBe('Chiudi');
        expect(translate('common.close', undefined, 'en')).toBe('Close');
      } finally {
        unsubscribe();
      }
    });

    it('interpolates {param} placeholders', () => {
      setEnMessagesForTests({
        'common.search': 'Search {count} of {total}',
      });
      expect(
        translate('common.search', { count: 3, total: 10 }, 'en'),
      ).toBe('Search 3 of 10');
      expect(
        translate('common.search', { count: 3 }, 'en'),
      ).toBe('Search 3 of {total}');
    });

    it('falls back to Italian when an English entry is empty or missing', () => {
      setEnMessagesForTests({
        'common.confirm': '',
      });
      expect(translate('common.confirm', undefined, 'en')).toBe('Conferma');
      expect(translate('common.save', undefined, 'en')).toBe('Salva');
    });

    it('translates master.players.* keys in IT and EN with interpolation', () => {
      setEnMessagesForTests(enMessages);
      const masterPlayerKeys = Object.keys(itMessages).filter((k) =>
        k.startsWith('master.players.'),
      ) as Array<keyof typeof itMessages>;
      expect(masterPlayerKeys.length).toBeGreaterThan(50);
      for (const key of masterPlayerKeys) {
        expect(itMessages[key].trim().length).toBeGreaterThan(0);
        expect(enMessages[key].trim().length).toBeGreaterThan(0);
      }
      expect(
        translate(
          'master.players.trade.moneySuccessLog',
          { from: 'Ash', amount: '1,500', to: 'Misty' },
          'en',
        ),
      ).toBe('💸 Transfer: Ash sends ₽1,500 to Misty.');
      expect(
        translate(
          'master.players.trade.moneySuccessLog',
          { from: 'Ash', amount: '1.500', to: 'Misty' },
          'it',
        ),
      ).toBe('💸 Trasferimento: Ash invia ₽1.500 a Misty.');
      expect(
        translate(
          'master.players.promoReady',
          { rank: 'Advanced' },
          'en',
        ),
      ).toBe('Promotion ready → Advanced');
    });

    it('translates map.sidebar.* keys in IT and EN with interpolation', () => {
      setEnMessagesForTests(enMessages);
      const sidebarKeys = Object.keys(itMessages).filter((k) =>
        k.startsWith('map.sidebar.'),
      ) as Array<keyof typeof itMessages>;
      expect(sidebarKeys.length).toBeGreaterThanOrEqual(50);
      for (const key of sidebarKeys) {
        expect(itMessages[key].trim().length).toBeGreaterThan(0);
        expect(enMessages[key].trim().length).toBeGreaterThan(0);
      }
      expect(
        translate(
          'map.sidebar.movementValue',
          { cells: 6, meters: '9.0' },
          'en',
        ),
      ).toBe('6 cells (9.0 m)');
      expect(
        translate(
          'map.sidebar.movementValue',
          { cells: 6, meters: '9,0' },
          'it',
        ),
      ).toBe('6 cas. (9,0 m)');
      expect(
        translate('map.sidebar.auraColorAria', { color: '#267D73' }, 'en'),
      ).toBe('Aura color #267D73');
    });

    it('translates team.editor.* and team.identity.* keys in IT and EN with interpolation', () => {
      setEnMessagesForTests(enMessages);
      const teamEditorKeys = Object.keys(itMessages).filter(
        (k) => k.startsWith('team.editor.') || k.startsWith('team.identity.'),
      ) as Array<keyof typeof itMessages>;
      expect(teamEditorKeys.length).toBeGreaterThanOrEqual(70);
      for (const key of teamEditorKeys) {
        expect(itMessages[key].trim().length).toBeGreaterThan(0);
        expect(enMessages[key].trim().length).toBeGreaterThan(0);
      }
      expect(
        translate(
          'team.editor.rankUpTitle',
          { previous: 'Starter', next: 'Rookie' },
          'en',
        ),
      ).toBe('Rank Up complete: Starter → Rookie!');
      expect(
        translate(
          'team.editor.rankUpTitle',
          { previous: 'Iniziale', next: 'Principiante' },
          'it',
        ),
      ).toBe('Passaggio di Rango completato: Iniziale → Principiante!');
      expect(
        translate(
          'team.identity.pokedexDataHeading',
          { baseHp: 4 },
          'en',
        ),
      ).toBe('Pokédex Data • Base HP 4');
    });

    it('translates master.itemRest.* and master.inspector.* keys in IT and EN with interpolation', () => {
      setEnMessagesForTests(enMessages);
      const masterDialogKeys = Object.keys(itMessages).filter(
        (k) =>
          k.startsWith('master.itemRest.') || k.startsWith('master.inspector.'),
      ) as Array<keyof typeof itMessages>;
      expect(masterDialogKeys.length).toBeGreaterThanOrEqual(120);
      for (const key of masterDialogKeys) {
        expect(itMessages[key].trim().length).toBeGreaterThan(0);
        expect(enMessages[key].trim().length).toBeGreaterThan(0);
      }
      expect(
        translate(
          'master.itemRest.useItemOnPokemon',
          { item: 'Potion', pokemon: 'Pikachu' },
          'en',
        ),
      ).toBe('Use Potion on Pikachu');
      expect(
        translate(
          'master.itemRest.useItemOnPokemon',
          { item: 'Pozione', pokemon: 'Pikachu' },
          'it',
        ),
      ).toBe('Usa Pozione su Pikachu');
      expect(
        translate(
          'master.inspector.feedback.moneySet',
          { trainerName: 'Red', amount: '1,500' },
          'en',
        ),
      ).toBe('Red Pokédollars set to ₽1,500.');
      expect(
        translate(
          'master.inspector.feedback.moneySet',
          { trainerName: 'Red', amount: '1.500' },
          'it',
        ),
      ).toBe('Pokédollari di Red impostati a ₽1.500.');
    });

    it('translates team.shell.*, team.controller.*, team.skills.group.*, and team.helpers.* keys in IT and EN with interpolation', () => {
      setEnMessagesForTests(enMessages);
      const teamShellKeys = Object.keys(itMessages).filter(
        (k) =>
          k.startsWith('team.shell.') ||
          k.startsWith('team.controller.') ||
          k.startsWith('team.skills.group.') ||
          k.startsWith('team.helpers.'),
      ) as Array<keyof typeof itMessages>;
      expect(teamShellKeys.length).toBeGreaterThanOrEqual(65);
      for (const key of teamShellKeys) {
        expect(itMessages[key].trim().length).toBeGreaterThan(0);
        expect(enMessages[key].trim().length).toBeGreaterThan(0);
      }
      expect(
        translate('team.shell.addFromPokedexButton', { count: 3 }, 'en'),
      ).toBe('Add from Pokédex (3/6)');
      expect(
        translate('team.shell.addFromPokedexButton', { count: 3 }, 'it'),
      ).toBe('Aggiungi dal Pokédex (3/6)');
      expect(
        translate(
          'team.controller.statusApplied',
          {
            status: 'Paralysis',
            override: ' (Master Override)',
            damage: '',
          },
          'en',
        ),
      ).toBe('Applied Paralysis (Master Override).');
      expect(
        translate(
          'team.controller.statusApplied',
          {
            status: 'Paralisi',
            override: ' (Override Master)',
            damage: '',
          },
          'it',
        ),
      ).toBe('Applicato Paralisi (Override Master).');
    });

    it('translates masterArena.hud.*, masterArena.turnTracker.*, and masterArena.reactions.* keys in IT and EN with interpolation', () => {
      setEnMessagesForTests(enMessages);
      const arenaHudKeys = Object.keys(itMessages).filter(
        (k) =>
          k.startsWith('masterArena.hud.') ||
          k.startsWith('masterArena.turnTracker.') ||
          k.startsWith('masterArena.reactions.'),
      ) as Array<keyof typeof itMessages>;
      expect(arenaHudKeys.length).toBeGreaterThanOrEqual(80);
      for (const key of arenaHudKeys) {
        expect(itMessages[key].trim().length).toBeGreaterThan(0);
        expect(enMessages[key].trim().length).toBeGreaterThan(0);
      }
      expect(
        translate('masterArena.hud.stageTitle', undefined, 'en'),
      ).toBe('BATTLEFIELD');
      expect(
        translate('masterArena.hud.stageTitle', undefined, 'it'),
      ).toBe('CAMPO DI LOTTA');
      expect(
        translate(
          'masterArena.turnTracker.closeRoundShort',
          { round: 2 },
          'en',
        ),
      ).toBe('Close Round (R2)');
      expect(
        translate(
          'masterArena.turnTracker.closeRoundShort',
          { round: 2 },
          'it',
        ),
      ).toBe('Chiudi Round (R2)');
      expect(
        translate(
          'masterArena.reactions.pivotTitle',
          { move: 'Volt Switch', name: 'Pikachu' },
          'en',
        ),
      ).toBe('🔄 Pending Pivot Switch (Volt Switch) — Pikachu');
      expect(
        translate(
          'masterArena.reactions.pivotTitle',
          { move: 'Invertivolt', name: 'Pikachu' },
          'it',
        ),
      ).toBe('🔄 Cambio Pivot pendente (Invertivolt) — Pikachu');
    });

    it('translates masterArena.controls.* and masterArena.switch.* keys in IT and EN with interpolation', () => {
      setEnMessagesForTests(enMessages);
      const tabKeys = Object.keys(itMessages).filter(
        (k) =>
          k.startsWith('masterArena.controls.') ||
          k.startsWith('masterArena.switch.'),
      ) as Array<keyof typeof itMessages>;
      expect(tabKeys.length).toBeGreaterThanOrEqual(50);
      for (const key of tabKeys) {
        expect(itMessages[key].trim().length).toBeGreaterThan(0);
        expect(enMessages[key].trim().length).toBeGreaterThan(0);
      }
      expect(
        translate(
          'masterArena.controls.tailwindAttackerSummary',
          { rounds: 3 },
          'en',
        ),
      ).toBe('Atk Tailwind (3 Rnd)');
      expect(
        translate(
          'masterArena.controls.tailwindAttackerSummary',
          { rounds: 3 },
          'it',
        ),
      ).toBe('Ventoincoda Att. (3 Rnd)');
      expect(
        translate(
          'masterArena.controls.ownerOf',
          { name: 'Brock' },
          'en',
        ),
      ).toBe("Brock's");
      expect(
        translate(
          'masterArena.switch.aliveCount',
          { alive: 2, total: 3 },
          'en',
        ),
      ).toBe('2/3 alive');
      expect(
        translate(
          'masterArena.switch.aliveCount',
          { alive: 2, total: 3 },
          'it',
        ),
      ).toBe('2/3 vivi');
      expect(
        translate('masterArena.switch.addAllyAria', { name: 'Eevee' }, 'en'),
      ).toBe('Add Eevee as Ally');
    });
  });

  describe('locale helpers', () => {
    it('maps languages to Intl locales', () => {
      expect(getIntlLocale('it')).toBe('it-IT');
      expect(getIntlLocale('en')).toBe('en-US');
    });

    it('formats numbers according to locale', () => {
      expect(formatLocalizedNumber(1234.5, undefined, 'it')).toBe(
        new Intl.NumberFormat('it-IT').format(1234.5),
      );
      expect(formatLocalizedNumber(1234.5, undefined, 'en')).toBe(
        new Intl.NumberFormat('en-US').format(1234.5),
      );
    });

    it('formats dates according to locale', () => {
      const date = new Date(Date.UTC(2026, 11, 26, 12, 0, 0));
      const options: Intl.DateTimeFormatOptions = {
        timeZone: 'UTC',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      };
      expect(formatLocalizedDate(date, options, 'it')).toBe(
        new Intl.DateTimeFormat('it-IT', options).format(date),
      );
      expect(formatLocalizedDate(date, options, 'en')).toBe(
        new Intl.DateTimeFormat('en-US', options).format(date),
      );
    });

    it('compares text using locale sensitivity base', () => {
      expect(compareLocalizedText('alpha', 'ALPHA', 'it')).toBe(0);
      expect(compareLocalizedText('Bulbasaur', 'Charmander', 'en')).toBeLessThan(0);
      expect(compareLocalizedText('Squirtle', 'Bulbasaur', 'it')).toBeGreaterThan(0);
    });

    it('matches uncached Intl output across locales, custom options, and reordered keys', () => {
      const date = new Date(Date.UTC(2026, 11, 26, 15, 45, 0));

      const numOptsA: Intl.NumberFormatOptions = {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      };
      const numOptsB: Intl.NumberFormatOptions = {
        maximumFractionDigits: 1,
        minimumFractionDigits: 1,
        useGrouping: undefined,
      };

      for (const lang of ['it', 'en'] as const) {
        const locale = getIntlLocale(lang);
        expect(formatLocalizedNumber(1234.56, numOptsA, lang)).toBe(
          new Intl.NumberFormat(locale, numOptsA).format(1234.56),
        );
        expect(formatLocalizedNumber(1234.56, numOptsB, lang)).toBe(
          new Intl.NumberFormat(locale, numOptsA).format(1234.56),
        );

        const dateOptsA: Intl.DateTimeFormatOptions = {
          timeZone: 'UTC',
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        };
        const dateOptsB: Intl.DateTimeFormatOptions = {
          year: 'numeric',
          month: 'short',
          day: '2-digit',
          timeZone: 'UTC',
          weekday: undefined,
        };
        expect(formatLocalizedDate(date, dateOptsA, lang)).toBe(
          new Intl.DateTimeFormat(locale, dateOptsA).format(date),
        );
        expect(formatLocalizedDate(date, dateOptsB, lang)).toBe(
          new Intl.DateTimeFormat(locale, dateOptsA).format(date),
        );

        const defaultTimeOpts: Intl.DateTimeFormatOptions = {
          hour: '2-digit',
          minute: '2-digit',
        };
        expect(formatLocalizedTime(date, undefined, lang)).toBe(
          new Intl.DateTimeFormat(locale, defaultTimeOpts).format(date),
        );

        const customTimeOpts: Intl.DateTimeFormatOptions = {
          timeZone: 'UTC',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        };
        expect(formatLocalizedTime(date, customTimeOpts, lang)).toBe(
          new Intl.DateTimeFormat(locale, customTimeOpts).format(date),
        );

        const samples = ['Pozione', 'pozione', 'Éclair', 'Eclair', 'Super Ball', 'Poké Ball'];
        for (const a of samples) {
          for (const b of samples) {
            expect(Math.sign(compareLocalizedText(a, b, lang))).toBe(
              Math.sign(a.localeCompare(b, locale, { sensitivity: 'base' })),
            );
          }
        }
      }
    });

    it('reuses cached Intl.NumberFormat, Intl.DateTimeFormat, and Intl.Collator instances per key', () => {
      const numberFormatSpy = vi.spyOn(Intl, 'NumberFormat');
      const dateTimeFormatSpy = vi.spyOn(Intl, 'DateTimeFormat');
      const collatorSpy = vi.spyOn(Intl, 'Collator');

      formatLocalizedNumber(100, undefined, 'it');
      formatLocalizedNumber(200, {}, 'it');
      formatLocalizedNumber(300, { minimumFractionDigits: undefined }, 'it');
      expect(numberFormatSpy).toHaveBeenCalledTimes(1);

      formatLocalizedNumber(
        1.5,
        { minimumFractionDigits: 1, maximumFractionDigits: 1 },
        'it',
      );
      formatLocalizedNumber(
        2.5,
        {
          maximumFractionDigits: 1,
          minimumFractionDigits: 1,
          useGrouping: undefined,
        },
        'it',
      );
      expect(numberFormatSpy).toHaveBeenCalledTimes(2);

      formatLocalizedNumber(100, undefined, 'en');
      expect(numberFormatSpy).toHaveBeenCalledTimes(3);

      const date = new Date(Date.UTC(2026, 11, 26, 12, 30, 0));
      formatLocalizedDate(
        date,
        { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' },
        'it',
      );
      formatLocalizedDate(
        date,
        { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' },
        'it',
      );
      expect(dateTimeFormatSpy).toHaveBeenCalledTimes(1);

      formatLocalizedTime(date, undefined, 'it');
      formatLocalizedTime(date, undefined, 'it');
      formatLocalizedDate(date, { minute: '2-digit', hour: '2-digit' }, 'it');
      expect(dateTimeFormatSpy).toHaveBeenCalledTimes(2);

      compareLocalizedText('Bulbasaur', 'Charmander', 'it');
      compareLocalizedText('Squirtle', 'Pikachu', 'it');
      expect(collatorSpy).toHaveBeenCalledTimes(1);

      compareLocalizedText('Bulbasaur', 'Charmander', 'en');
      compareLocalizedText('Squirtle', 'Pikachu', 'en');
      expect(collatorSpy).toHaveBeenCalledTimes(2);
    });

    it('evicts the oldest formatter cache entry when exceeding 64 distinct keys', () => {
      const numberFormatSpy = vi.spyOn(Intl, 'NumberFormat');
      const dateTimeFormatSpy = vi.spyOn(Intl, 'DateTimeFormat');

      const buildNumberOpts = (i: number): Intl.NumberFormatOptions => ({
        minimumIntegerDigits: (i % 20) + 1,
        minimumFractionDigits: Math.floor(i / 20),
        maximumFractionDigits: 20,
      });

      for (let i = 0; i < 65; i++) {
        formatLocalizedNumber(i, buildNumberOpts(i), 'it');
      }
      expect(numberFormatSpy).toHaveBeenCalledTimes(65);

      // Recent key (i = 64) should still be cached
      formatLocalizedNumber(64, buildNumberOpts(64), 'it');
      expect(numberFormatSpy).toHaveBeenCalledTimes(65);

      // Oldest key (i = 0) was evicted and must be re-instantiated
      formatLocalizedNumber(0, buildNumberOpts(0), 'it');
      expect(numberFormatSpy).toHaveBeenCalledTimes(66);

      const years = ['numeric', '2-digit'] as const;
      const months = ['numeric', '2-digit', 'long', 'short', 'narrow'] as const;
      const days = ['numeric', '2-digit'] as const;
      const weekdays = [undefined, 'long', 'short', 'narrow'] as const;
      const dateOptionsList: Intl.DateTimeFormatOptions[] = [];
      for (const year of years) {
        for (const month of months) {
          for (const day of days) {
            for (const weekday of weekdays) {
              dateOptionsList.push({
                timeZone: 'UTC',
                year,
                month,
                day,
                weekday,
              });
            }
          }
        }
      }

      const date = new Date(Date.UTC(2026, 11, 26, 12, 0, 0));
      for (let i = 0; i < 65; i++) {
        formatLocalizedDate(date, dateOptionsList[i], 'it');
      }
      expect(dateTimeFormatSpy).toHaveBeenCalledTimes(65);

      // Recent key (i = 64) should still be cached
      formatLocalizedDate(date, dateOptionsList[64], 'it');
      expect(dateTimeFormatSpy).toHaveBeenCalledTimes(65);

      // Oldest key (i = 0) was evicted and must be re-instantiated
      formatLocalizedDate(date, dateOptionsList[0], 'it');
      expect(dateTimeFormatSpy).toHaveBeenCalledTimes(66);
    });

    it('throws RangeError on invalid Intl options or invalid dates without polluting caches', () => {
      const numberFormatSpy = vi.spyOn(Intl, 'NumberFormat');
      const dateTimeFormatSpy = vi.spyOn(Intl, 'DateTimeFormat');

      expect(() =>
        formatLocalizedNumber(
          10,
          { minimumFractionDigits: 5, maximumFractionDigits: 2 },
          'it',
        ),
      ).toThrow(RangeError);
      expect(() =>
        formatLocalizedNumber(
          10,
          { minimumFractionDigits: 5, maximumFractionDigits: 2 },
          'it',
        ),
      ).toThrow(RangeError);
      expect(numberFormatSpy).toHaveBeenCalledTimes(2);

      expect(() =>
        formatLocalizedDate(
          'not-a-valid-date',
          { timeZone: 'UTC', year: 'numeric' },
          'it',
        ),
      ).toThrow(RangeError);
      expect(dateTimeFormatSpy).toHaveBeenCalledTimes(0);

      expect(() =>
        formatLocalizedDate(
          new Date(Date.UTC(2026, 11, 26)),
          { timeZone: 'Invalid/Timezone' },
          'it',
        ),
      ).toThrow(RangeError);
    });

    it('reflects runtime language switches immediately when lang is omitted', () => {
      setLanguage('it');
      expect(formatLocalizedNumber(1234.5)).toBe(
        new Intl.NumberFormat('it-IT').format(1234.5),
      );

      setLanguage('en');
      expect(formatLocalizedNumber(1234.5)).toBe(
        new Intl.NumberFormat('en-US').format(1234.5),
      );

      const date = new Date(Date.UTC(2026, 11, 26, 12, 0, 0));
      const opts: Intl.DateTimeFormatOptions = {
        timeZone: 'UTC',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      };
      expect(formatLocalizedDate(date, opts)).toBe(
        new Intl.DateTimeFormat('en-US', opts).format(date),
      );

      setLanguage('it');
      expect(formatLocalizedDate(date, opts)).toBe(
        new Intl.DateTimeFormat('it-IT', opts).format(date),
      );
    });
  });
});
