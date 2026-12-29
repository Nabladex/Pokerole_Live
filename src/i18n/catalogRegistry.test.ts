import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { POKEMON_PRESETS } from '../components/skillCheckHelpers';
import {
  ensureActiveEnNamespacesLoaded,
  ensureI18nNamespacesLoaded,
  getCatalogVersion,
  getRequestedNamespaces,
  resetCatalogRegistryForTests,
  setNamespaceLoaderForTests,
  subscribeCatalog,
  type I18nNamespace,
  type MessagesDict,
} from './catalogRegistry';
import { itMessages } from './it';
import { shellItMessages } from './namespaces/it/shell';
import { resetLanguageStoreForTests, setLanguage, type AppLanguage } from './store';
import { translate } from './translate';

describe('i18n catalogRegistry (eager shell + lazy namespaces)', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetCatalogRegistryForTests({ preloadAllIt: false });
  });

  afterEach(() => {
    setNamespaceLoaderForTests(null);
    resetLanguageStoreForTests();
    resetCatalogRegistryForTests({ preloadAllIt: true });
    vi.restoreAllMocks();
  });

  it('preloads exactly the 207 shell keys synchronously and falls back safely for unloaded lazy keys', () => {
    expect(Object.keys(shellItMessages)).toHaveLength(207);
    expect(getRequestedNamespaces()).toEqual(['shell']);

    // Shell keys translate synchronously in IT and fall back to IT before EN shell loads
    expect(translate('common.save', undefined, 'it')).toBe('Salva');
    expect(translate('common.save', undefined, 'en')).toBe('Salva');
    expect(translate('shell.loadingView', undefined, 'it')).toBe(
      itMessages['shell.loadingView'],
    );

    // Unloaded lazy keys return the key safely without throwing
    expect(translate('shopBag.header.defaultTitle', undefined, 'it')).toBe(
      'shopBag.header.defaultTitle',
    );
    expect(
      translate('master.players.promoReady', { rank: 'Advanced' }, 'en'),
    ).toBe('master.players.promoReady');
  });

  it('loads lazy Italian and English namespaces on demand and deduplicates concurrent requests', async () => {
    let resolveIt!: (value: MessagesDict) => void;
    let resolveEn!: (value: MessagesDict) => void;
    const loader = vi.fn(
      (lang: AppLanguage, ns: I18nNamespace): Promise<MessagesDict> => {
        if (lang === 'it' && ns === 'shopBag') {
          return new Promise<MessagesDict>((resolve) => {
            resolveIt = resolve;
          });
        }
        if (lang === 'en' && ns === 'shopBag') {
          return new Promise<MessagesDict>((resolve) => {
            resolveEn = resolve;
          });
        }
        return Promise.resolve({});
      },
    );
    setNamespaceLoaderForTests(loader);

    const listener = vi.fn();
    const unsubscribe = subscribeCatalog(listener);
    const versionBefore = getCatalogVersion();

    try {
      const p1 = ensureI18nNamespacesLoaded(['shopBag'], 'en');
      const p2 = ensureI18nNamespacesLoaded(['shopBag'], 'en');

      expect(loader).toHaveBeenCalledTimes(2);
      expect(loader).toHaveBeenCalledWith('it', 'shopBag');
      expect(loader).toHaveBeenCalledWith('en', 'shopBag');

      resolveIt({ 'shopBag.header.defaultTitle': 'Zaino & Pokémarket' });
      resolveEn({ 'shopBag.header.defaultTitle': 'Bag & Poké Mart' });

      await Promise.all([p1, p2]);

      expect(translate('shopBag.header.defaultTitle', undefined, 'it')).toBe(
        'Zaino & Pokémarket',
      );
      expect(translate('shopBag.header.defaultTitle', undefined, 'en')).toBe(
        'Bag & Poké Mart',
      );
      expect(getCatalogVersion()).toBeGreaterThan(versionBefore);
      expect(listener).toHaveBeenCalled();

      // Subsequent calls hit cache without invoking loader again
      await ensureI18nNamespacesLoaded(['shopBag'], 'en');
      expect(loader).toHaveBeenCalledTimes(2);
    } finally {
      unsubscribe();
    }
  });

  it('loads English chunks only for shell and active namespaces on language switch without fetching unopened ones', async () => {
    const requestedCalls: Array<{ lang: AppLanguage; ns: I18nNamespace }> = [];
    setNamespaceLoaderForTests(async (lang, ns) => {
      requestedCalls.push({ lang, ns });
      if (lang === 'it' && ns === 'privacy') {
        return { 'privacy.title': 'Privacy IT' };
      }
      if (lang === 'en' && ns === 'shell') {
        return { 'common.save': 'Save' };
      }
      if (lang === 'en' && ns === 'privacy') {
        return { 'privacy.title': 'Privacy EN' };
      }
      return {};
    });

    // User opens PrivacyDialog in Italian first
    await ensureI18nNamespacesLoaded(['privacy'], 'it');
    expect(requestedCalls).toEqual([{ lang: 'it', ns: 'privacy' }]);
    expect(translate('privacy.title', undefined, 'it')).toBe('Privacy IT');

    // User switches language to English: should fetch EN for shell and privacy only
    setLanguage('en');
    await ensureActiveEnNamespacesLoaded();

    expect(requestedCalls).toEqual([
      { lang: 'it', ns: 'privacy' },
      { lang: 'en', ns: 'shell' },
      { lang: 'en', ns: 'privacy' },
    ]);
    expect(translate('common.save', undefined, 'en')).toBe('Save');
    expect(translate('privacy.title', undefined, 'en')).toBe('Privacy EN');
    // Unopened namespaces were never fetched
    expect(
      requestedCalls.some((c) => c.ns === 'masterArena' || c.ns === 'contest'),
    ).toBe(false);
  });

  it('clears failed in-flight promises so a later retry succeeds cleanly', async () => {
    let attempts = 0;
    setNamespaceLoaderForTests(async (lang, ns) => {
      if (lang === 'it' && ns === 'help') {
        attempts += 1;
        if (attempts === 1) {
          throw new Error('Simulated network failure');
        }
        return { 'help.closeAria': 'Chiudi guida' };
      }
      return {};
    });

    // First attempt fails gracefully without rejecting
    await expect(
      ensureI18nNamespacesLoaded(['help'], 'it'),
    ).resolves.toBeUndefined();
    expect(translate('help.closeAria', undefined, 'it')).toBe('help.closeAria');

    // Second attempt retries and succeeds
    await ensureI18nNamespacesLoaded(['help'], 'it');
    expect(attempts).toBe(2);
    expect(translate('help.closeAria', undefined, 'it')).toBe('Chiudi guida');
  });

  it('keeps POKEMON_PRESETS labels in sync with itMessages[preset.labelKey]', () => {
    for (const preset of POKEMON_PRESETS) {
      expect(preset.label).toBe(itMessages[preset.labelKey]);
    }
  });
});
