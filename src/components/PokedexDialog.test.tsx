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

import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../i18n';
import { enMessages } from '../i18n/en';
import type { MoveData, PokemonSpecies, TypeChart } from '../types';
import { PokedexLearnsetCard } from './PokedexDialog';

const TEST_TYPE_CHART = {
  Grass: {
    nameIt: 'Erba',
    color: '#6BB84C',
    weaknesses: ['Fire', 'Ice'],
    resistances: ['Water', 'Grass'],
    immunities: [],
  },
  Electric: {
    nameIt: 'Elettro',
    color: '#E8B828',
    weaknesses: ['Ground'],
    resistances: ['Electric', 'Flying'],
    immunities: [],
  },
  Normal: {
    nameIt: 'Normale',
    color: '#9A9E9F',
    weaknesses: ['Fight'],
    resistances: [],
    immunities: ['Ghost'],
  },
} as unknown as TypeChart;

function makeMove(
  id: string,
  name: string,
  nameIt: string,
  type: MoveData['type'],
  category: MoveData['category'],
): MoveData {
  return {
    id,
    name,
    nameIt,
    type,
    category,
    power: 2,
    accuracyAttr: 'dexterity',
    accuracySkill: 'brawl',
    damageAttr: 'strength',
    target: 'Foe',
    description: '',
    descriptionIt: '',
  } as unknown as MoveData;
}

describe('PokedexLearnsetCard mobile stacking layout regressions', () => {
  beforeEach(() => {
    setEnMessagesForTests(enMessages);
    setLanguage('it');
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  it('renders responsive mobile header, sm+ 3-column header, and stacked mobile learnset rows', () => {
    const learnset: PokemonSpecies['learnset'] = [
      { rank: 'starter', moveId: 'vine-whip' },
      { rank: 'ace', moveId: 'solar-beam' },
    ];
    const movesMap: Record<string, MoveData> = {
      'vine-whip': makeMove('vine-whip', 'Vine Whip', 'Frustata', 'Grass', 'Physical'),
      'solar-beam': makeMove(
        'solar-beam',
        'Solar Beam',
        'Solarraggio Ultraluminoso Sperimentale',
        'Grass',
        'Special',
      ),
    };

    const html = renderToStaticMarkup(
      createElement(PokedexLearnsetCard, {
        learnset,
        movesMap,
        typeChart: TEST_TYPE_CHART,
        primaryTypeColor: '#6BB84C',
        headerInk: '#111111',
        detailsLoading: false,
        detailsError: null,
        onRetryDetails: vi.fn(),
      }),
    );

    // Compact mobile header bar below sm + 3-column table header from sm upward
    expect(html).toContain(
      'class="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider sm:hidden"',
    );
    expect(html).toContain(
      'class="hidden items-center gap-1.5 px-2.5 py-1.5 text-[10px] font-extrabold uppercase tracking-wider sm:grid sm:grid-cols-[112px_74px_1fr]"',
    );
    expect(html).toContain('background-color:#6BB84C;color:#111111');
    expect(html).toContain('Rango · Tipo');
    expect(html).toContain('Nome della Mossa');

    // Rows stack below sm and switch to the 3-column grid at sm+
    expect(html).toContain(
      'class="flex flex-col gap-1 px-2.5 py-1.5 text-[11px] odd:bg-[var(--pr-surface)] even:bg-[var(--pr-surface-alt)]/55 sm:grid sm:grid-cols-[112px_74px_1fr] sm:items-center sm:gap-1.5"',
    );
    expect(html).not.toContain('class="grid grid-cols-[112px_74px_1fr]');

    // Move cell renders first on mobile (order-1 sm:order-3) and wraps instead of truncating on mobile
    expect(html).toContain('class="order-1 flex min-w-0 items-center gap-1.5 sm:order-3"');
    expect(html).toContain(
      'class="min-w-0 break-words font-semibold text-[var(--pr-text)] sm:truncate"',
    );
    expect(html).not.toContain('class="truncate font-semibold text-[var(--pr-text)]"');

    // Rank and Type badges wrap on a secondary mobile row and flatten into grid columns at sm+
    expect(html).toContain(
      'class="order-2 flex flex-wrap items-center gap-1.5 sm:contents"',
    );
    expect(html).toContain('class="min-w-0 sm:order-1"');
    expect(html).toContain('class="min-w-0 sm:order-2"');

    // Localized move names are rendered intact
    expect(html).toContain('Frustata');
    expect(html).toContain('Solarraggio Ultraluminoso Sperimentale');
  });

  it('renders localized English headers and move names cleanly', () => {
    setLanguage('en');

    const html = renderToStaticMarkup(
      createElement(PokedexLearnsetCard, {
        learnset: [{ rank: 'starter', moveId: 'thunder-shock' }],
        movesMap: {
          'thunder-shock': makeMove(
            'thunder-shock',
            'Thunder Shock',
            'Tuonoshock',
            'Electric',
            'Special',
          ),
        },
        typeChart: TEST_TYPE_CHART,
        primaryTypeColor: '#E8B828',
        headerInk: '#111111',
        detailsLoading: false,
        detailsError: null,
        onRetryDetails: vi.fn(),
      }),
    );

    expect(html).toContain('Rank · Type');
    expect(html).toContain('Move Name');
    expect(html).toContain('Thunder Shock');
  });

  it('falls back to entry.moveId and a dash in the type slot when movesMap entry is missing', () => {
    const html = renderToStaticMarkup(
      createElement(PokedexLearnsetCard, {
        learnset: [{ rank: 'ace', moveId: 'unknown-legacy-move' }],
        movesMap: {},
        typeChart: TEST_TYPE_CHART,
        primaryTypeColor: '#9A9E9F',
        headerInk: '#111111',
        detailsLoading: false,
        detailsError: null,
        onRetryDetails: vi.fn(),
      }),
    );

    expect(html).toContain('unknown-legacy-move');
    expect(html).toContain('class="text-[10px] text-[var(--pr-text-subtle)]">—</span>');
    expect(html).toContain('class="order-2 flex flex-wrap items-center gap-1.5 sm:contents"');
    expect(html).toContain('class="min-w-0 sm:order-1"');
    expect(html).toContain('class="min-w-0 sm:order-2"');
  });

  it('preserves empty, loading, and error retry states', () => {
    const emptyHtml = renderToStaticMarkup(
      createElement(PokedexLearnsetCard, {
        learnset: [],
        movesMap: {},
        typeChart: TEST_TYPE_CHART,
        primaryTypeColor: '#6BB84C',
        headerInk: '#111111',
        detailsLoading: false,
        detailsError: null,
        onRetryDetails: vi.fn(),
      }),
    );
    expect(emptyHtml).toContain('Nessuna mossa catalogata.');

    const loadingHtml = renderToStaticMarkup(
      createElement(PokedexLearnsetCard, {
        learnset: [],
        movesMap: {},
        typeChart: TEST_TYPE_CHART,
        primaryTypeColor: '#6BB84C',
        headerInk: '#111111',
        detailsLoading: true,
        detailsError: null,
        onRetryDetails: vi.fn(),
      }),
    );
    expect(loadingHtml).toContain('Caricamento mosse della specie...');

    const errorHtml = renderToStaticMarkup(
      createElement(PokedexLearnsetCard, {
        learnset: [],
        movesMap: {},
        typeChart: TEST_TYPE_CHART,
        primaryTypeColor: '#6BB84C',
        headerInk: '#111111',
        detailsLoading: false,
        detailsError: 'Errore di rete',
        onRetryDetails: vi.fn(),
      }),
    );
    expect(errorHtml).toContain('Errore di rete');
    expect(errorHtml).toContain('Riprova');
  });
});
