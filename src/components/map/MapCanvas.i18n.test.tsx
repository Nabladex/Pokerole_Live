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
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import { mapEnMessages } from '../../i18n/namespaces/en/map';
import { mapItMessages } from '../../i18n/namespaces/it/map';
import type { MapHotspot, MapToken, RoomMapScene } from '../../types';
import { MapCanvas } from './MapCanvas';
import mapCanvasSource from './MapCanvas.tsx?raw';
import type { ResolvedTokenView } from './tokenSheetResolver';

function makeToken(overrides: Partial<MapToken> = {}): MapToken {
  return {
    id: 'tok_1',
    kind: 'pokemon',
    name: 'Sparky',
    x: 25,
    y: 35,
    affiliation: 'ally',
    ownerPlayerId: 'player_1',
    ownerName: 'Ash',
    typePrimary: 'Electric',
    currentHp: 5,
    maxHp: 6,
    currentWill: 3,
    maxWill: 4,
    initiative: 7,
    movementCells: 6,
    statuses: ['PAR', 'BRU'],
    size: 1,
    auraRadiusCells: 0,
    hiddenFromPlayers: false,
    ...overrides,
  };
}

function makeScene(overrides: Partial<RoomMapScene> = {}): RoomMapScene {
  return {
    id: 'map_1',
    name: 'Test Arena',
    mode: 'tactical',
    backgroundKind: 'preset',
    presetId: 'emerald-clearing',
    aspectRatio: 1.5,
    gridCols: 12,
    gridRows: 8,
    metersPerCell: 1.5,
    showGrid: true,
    snapToGrid: true,
    terrain: {},
    fogEnabled: false,
    fogCells: [],
    tokens: [],
    hotspots: [],
    updatedAt: 1000,
    ...overrides,
  };
}

function renderCanvas(overrides: Partial<Parameters<typeof MapCanvas>[0]> = {}) {
  const token = makeToken();
  const hotspots: MapHotspot[] = [
    {
      id: 'hs_shop',
      label: 'Poké Mart',
      kind: 'shop',
      x: 20,
      y: 30,
    },
  ];
  const scene = overrides.scene ?? makeScene({ tokens: [token], hotspots });
  const resolved: ResolvedTokenView = {
    token,
    isLinked: true,
    linkType: 'pokemon',
    linkLabel: 'Pokémon Sheet (Sparky)',
    name: 'Sparky',
    types: ['Electric'],
    ownerName: 'Ash',
    currentHp: 5,
    maxHp: 6,
    currentWill: 3,
    maxWill: 4,
    initiative: 7,
    movementCells: 6,
    statuses: token.statuses,
    statsSummary: [],
    linkedPlayerId: 'player_1',
    linkedPokemonRef: 'pk_1',
  };

  return renderToStaticMarkup(
    createElement(MapCanvas, {
      scene,
      resolvedById: { [token.id]: resolved },
      isMaster: true,
      isRoomLive: false,
      currentPlayerId: 'player_1',
      activeTool: 'select',
      activeTerrainBrush: 'tree',
      fogBrushMode: 'cover',
      selectedTokenId: token.id,
      activeTurnTokenId: token.id,
      onSelectToken: vi.fn(),
      onMoveToken: vi.fn(),
      onClickHotspot: vi.fn(),
      onCreateHotspotAt: vi.fn(),
      onToggleTerrainCell: vi.fn(),
      onToggleFogCell: vi.fn(),
      onSendPing: vi.fn(),
      onToggleGrid: vi.fn(),
      ...overrides,
    }),
  );
}

describe('MapCanvas i18n', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    setEnMessagesForTests(enMessages);
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  it('renders MapCanvas in Italian preserving legacy copy, tooltips, ARIA labels, and canonical status codes', () => {
    setLanguage('it');
    const html = renderCanvas();

    expect(html).toContain('aria-label="Plancia Mappa Interattiva"');
    expect(html).toContain('>Tattica<');
    expect(html).toContain('1 cas. = 1.5 m');
    expect(html).toContain(
      'Trascina un token o cliccalo e poi clicca la destinazione',
    );
    expect(html).toContain(
      'Usa i tasti freccia per spostare il cursore, Maiusc più frecce per 5 caselle, Invio o Spazio per applicare lo strumento, Esc per annullare.',
    );
    expect(html).toContain('>Griglia<');
    expect(html).toContain('title="Mostra / nascondi griglia"');
    expect(html).toContain('aria-label="Mano (sposta mappa)"');
    expect(html).toContain('>Mano<');
    expect(html).toContain('aria-label="Riduci zoom"');
    expect(html).toContain('title="Ripristina zoom al 100%"');
    expect(html).toContain('aria-label="Aumenta zoom"');
    expect(html).toContain('Alberi');
    expect(html).toContain('Rocce');
    expect(html).toContain('Acqua');
    expect(html).toContain('Alleati');
    expect(html).toContain('Selvatici / Nemici');
    expect(html).toContain('aria-label="Area scorrevole mappa Test Arena"');
    expect(html).toContain('aria-roledescription="plancia mappa"');
    expect(html).toContain('aria-label="Plancia mappa Test Arena"');
    expect(html).toContain(
      'title="Sparky (5/6 PS · 3/4 PV · Collegato a Scheda)"',
    );
    expect(html).toContain(
      'aria-label="Sparky, 5 su 6 PS, 3 su 4 PV, Stati: Paralisi, Bruciatura 1°, Collegato a scheda, Turno attivo"',
    );
    expect(html).toContain('>TURNO<');
    expect(html).toContain('>PAR<');
    expect(html).toContain('>BRU<');
  });

  it('renders MapCanvas in English with localized header, controls, tactical legend, tooltips, ARIA, and status badges', () => {
    setLanguage('en');
    const html = renderCanvas();

    expect(html).toContain('aria-label="Interactive Map Board"');
    expect(html).toContain('>Tactical<');
    expect(html).toContain('1 cell = 1.5 m');
    expect(html).toContain(
      'Drag a token or click it and then click the destination',
    );
    expect(html).toContain(
      'Use arrow keys to move the cursor, Shift plus arrows for 5 cells, Enter or Space to apply the tool, Esc to cancel.',
    );
    expect(html).toContain('>Grid<');
    expect(html).toContain('title="Show / hide grid"');
    expect(html).toContain('aria-label="Hand (pan map)"');
    expect(html).toContain('>Hand<');
    expect(html).toContain('aria-label="Zoom out"');
    expect(html).toContain('title="Reset zoom to 100%"');
    expect(html).toContain('aria-label="Zoom in"');
    expect(html).toContain('Trees');
    expect(html).toContain('Rocks');
    expect(html).toContain('Water');
    expect(html).toContain('Allies');
    expect(html).toContain('Wild / Enemies');
    expect(html).toContain('aria-label="Scrollable map area Test Arena"');
    expect(html).toContain('aria-roledescription="map board"');
    expect(html).toContain('aria-label="Map board Test Arena"');
    expect(html).toContain(
      'title="Sparky (5/6 HP · 3/4 Will · Linked to Sheet)"',
    );
    expect(html).toContain(
      'aria-label="Sparky, 5 of 6 HP, 3 of 4 Will, Statuses: Paralysis, Burn 1, Linked to sheet, Active turn"',
    );
    expect(html).toContain('>TURN<');
    expect(html).toContain('>PAR<');
    expect(html).toContain('>BRN<');

    // No untranslated Italian chrome remains in EN
    expect(html).not.toContain('Plancia Mappa');
    expect(html).not.toContain('>Tattica<');
    expect(html).not.toContain('>Griglia<');
    expect(html).not.toContain('>Mano<');
    expect(html).not.toContain('Riduci zoom');
    expect(html).not.toContain('Aumenta zoom');
    expect(html).not.toContain('Alleati');
    expect(html).not.toContain('Selvatici / Nemici');
    expect(html).not.toContain('>TURNO<');
    expect(html).not.toContain('>BRU<');
    expect(html).not.toContain('Collegato a Scheda');
  });

  it('localizes exploration hotspot legend, terrain/fog tool hints, and image loading/error overlays in EN and IT', () => {
    setLanguage('en');
    const explorationScene = makeScene({
      mode: 'exploration',
      showGrid: false,
    });
    const explorationHtml = renderCanvas({
      scene: explorationScene,
      activeTool: 'terrain',
      activeTerrainBrush: 'tall-grass',
    });
    expect(explorationHtml).toContain('>Exploration<');
    expect(explorationHtml).toContain('Shop / Market');
    expect(explorationHtml).toContain('Map Link');
    expect(explorationHtml).toContain('Battlefield');
    expect(explorationHtml).toContain('Skill Check');
    expect(explorationHtml).not.toContain('Collegamento Mappa');
    expect(explorationHtml).not.toContain('Campo di Lotta');
    expect(explorationHtml).not.toContain('Prova Abilità');
    expect(explorationHtml).toContain(
      'Click a cell to place or remove terrain (Tall Grass)',
    );

    const fogCoverHtml = renderCanvas({
      activeTool: 'fog',
      fogBrushMode: 'cover',
    });
    expect(fogCoverHtml).toContain(
      'Click or drag on cells to cover or reveal fog (Cover)',
    );

    const fogRevealHtml = renderCanvas({
      activeTool: 'fog',
      fogBrushMode: 'reveal',
    });
    expect(fogRevealHtml).toContain(
      'Click or drag on cells to cover or reveal fog (Reveal)',
    );

    const loadingScene = makeScene({
      backgroundKind: 'image',
      imageAssetId: 'asset_1',
    });
    const loadingEnHtml = renderCanvas({
      scene: loadingScene,
      resolvedImageStatus: 'loading',
    });
    expect(loadingEnHtml).toContain('Loading map image…');
    expect(loadingEnHtml).not.toContain('Caricamento immagine');

    const errorEnHtml = renderCanvas({
      scene: loadingScene,
      resolvedImageStatus: 'error',
      onRetryImageLoad: vi.fn(),
    });
    expect(errorEnHtml).toContain('Unable to load the map image.');
    expect(errorEnHtml).toContain('>Retry<');
    expect(errorEnHtml).not.toContain('Riprova');
  });

  it('localizes token status badges at render time while keeping canonical 3-letter codes unchanged in MapToken.statuses', () => {
    const canonicalStatuses = ['VEL', 'SON'];
    const token = makeToken({ statuses: canonicalStatuses });
    const scene = makeScene({ tokens: [token] });

    setLanguage('en');
    const enHtml = renderCanvas({
      scene,
      resolvedById: {},
      selectedTokenId: token.id,
      activeTurnTokenId: null,
    });
    expect(enHtml).toContain('>PSN<');
    expect(enHtml).toContain('>SLP<');
    expect(enHtml).not.toContain('>VEL<');
    expect(enHtml).not.toContain('>SON<');
    expect(token.statuses).toEqual(['VEL', 'SON']);

    setLanguage('it');
    const itHtml = renderCanvas({
      scene,
      resolvedById: {},
      selectedTokenId: token.id,
      activeTurnTokenId: null,
    });
    expect(itHtml).toContain('>VEL<');
    expect(itHtml).toContain('>SON<');
    expect(token.statuses).toEqual(['VEL', 'SON']);
  });

  it('satisfies source guardrails and IT/EN key parity for all map.canvas.* keys', () => {
    expect(mapCanvasSource).toContain('useI18n');
    expect(mapCanvasSource).toContain('getHotspotKindLabel(k, lang)');
    expect(mapCanvasSource).toContain('getLocalizedTokenStatusBadge(st, lang)');
    expect(mapCanvasSource).not.toContain('HOTSPOT_KIND_META');
    expect(mapCanvasSource).toContain('formatRulerAnnouncement(finalized, scene, lang)');
    expect(mapCanvasSource).toMatch(/buildTokenAriaLabel\(\{[\s\S]*?\blang\b[\s\S]*?\}\)/);

    // Every announce() call must use t(...) or formatRulerAnnouncement(...)
    const announceLiterals = mapCanvasSource.match(/announce\(\s*['"`]/g) ?? [];
    expect(announceLiterals).toEqual([]);

    const canvasKeys = Object.keys(mapItMessages).filter((k) =>
      k.startsWith('map.canvas.'),
    ) as Array<keyof typeof mapItMessages>;
    expect(canvasKeys.length).toBeGreaterThanOrEqual(45);
    for (const key of canvasKeys) {
      expect(mapItMessages[key].trim().length).toBeGreaterThan(0);
      expect(mapEnMessages[key].trim().length).toBeGreaterThan(0);
    }
  });
});
