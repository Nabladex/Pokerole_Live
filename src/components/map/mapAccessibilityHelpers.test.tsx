import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ensureEnMessagesLoaded,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setLanguage,
  translate,
} from '../../i18n';
import type {
  MapHotspot,
  MapToken,
  PokemonSpecies,
  RoomMapScene,
} from '../../types';
import { PokemonSprite } from '../PokemonSprite';
import { getHotspotKindLabel } from './hotspotMeta';
import type { ResolvedTokenView } from './tokenSheetResolver';
import { HotspotEditorModal } from './HotspotEditorModal';
import { HotspotPopover } from './HotspotPopover';
import {
  DEFAULT_CURSOR_SCROLL_PADDING_PX,
  KEYBOARD_PAN_SHIFT_MULTIPLIER,
  KEYBOARD_PAN_STEP_PX,
  RULER_DRAG_THRESHOLD_PX,
  buildTokenAriaLabel,
  computeCursorScrollTarget,
  computeKeyboardPanDelta,
  computeRulerStats,
  createInitialBoardCursor,
  formatRulerAnnouncement,
  hasExceededRulerDragThreshold,
  moveBoardCursor,
  shouldHandleGlobalMapShortcut,
  stepTokenPositionByKey,
} from './mapAccessibilityHelpers';
import { MapCanvas } from './MapCanvas';
import { MapEditorModal } from './MapEditorModal';
import { MapPresetSvg } from './MapPresetSvg';
import { MapSidebar } from './MapSidebar';
import { MapToggleButton } from './MapToggleButton';

function makeScene(overrides: Partial<RoomMapScene> = {}): RoomMapScene {
  return {
    id: 'map_test',
    name: 'Radura Tattica',
    mode: 'tactical',
    backgroundKind: 'preset',
    presetId: 'emerald-clearing',
    aspectRatio: 1.5,
    showGrid: true,
    snapToGrid: true,
    gridCols: 12,
    gridRows: 8,
    metersPerCell: 1.5,
    terrain: {},
    fogEnabled: false,
    fogCells: [],
    tokens: [],
    hotspots: [],
    updatedAt: 1000,
    ...overrides,
  };
}

function makeToken(overrides: Partial<MapToken> = {}): MapToken {
  return {
    id: 'tok_pika',
    kind: 'pokemon',
    name: 'Pikachu',
    affiliation: 'ally',
    ownerPlayerId: 'player_1',
    x: 20.83,
    y: 18.75,
    size: 1,
    currentHp: 5,
    maxHp: 6,
    currentWill: 3,
    maxWill: 4,
    movementCells: 4,
    initiative: 12,
    statuses: ['PAR'],
    auraRadiusCells: 2,
    auraColor: '#267D73',
    ...overrides,
  };
}

describe('mapAccessibilityHelpers', () => {
  beforeEach(() => {
    setLanguage('it');
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  it('initializes and moves board cursor by 1 cell, 5 cells with Shift, and to edges with Home/End when grid is visible', () => {
    const scene = makeScene({ showGrid: true, gridCols: 12, gridRows: 8 });
    const start = createInitialBoardCursor(scene, null);
    expect(start.col).toBe(6);
    expect(start.row).toBe(4);

    const right = moveBoardCursor(start, 'ArrowRight', {}, scene);
    expect(right?.col).toBe(7);
    expect(right?.row).toBe(4);

    const jumpRight = moveBoardCursor(start, 'ArrowRight', { shiftKey: true }, scene);
    expect(jumpRight?.col).toBe(11);
    expect(jumpRight?.row).toBe(4);

    const clampedRight = moveBoardCursor(jumpRight!, 'ArrowRight', {}, scene);
    expect(clampedRight?.col).toBe(11);

    const home = moveBoardCursor(start, 'Home', {}, scene);
    expect(home?.col).toBe(0);
    expect(home?.row).toBe(4);

    const ctrlHome = moveBoardCursor(start, 'Home', { ctrlKey: true }, scene);
    expect(ctrlHome?.col).toBe(0);
    expect(ctrlHome?.row).toBe(0);

    const ctrlEnd = moveBoardCursor(start, 'End', { ctrlKey: true }, scene);
    expect(ctrlEnd?.col).toBe(11);
    expect(ctrlEnd?.row).toBe(7);

    // Tab must remain unblocked by the cursor handler
    expect(moveBoardCursor(start, 'Tab', {}, scene)).toBeNull();
  });

  it('moves board cursor by 2% (10% with Shift) when grid is hidden', () => {
    const scene = makeScene({ showGrid: false, gridCols: 12, gridRows: 8 });
    const start = createInitialBoardCursor(scene, { x: 40, y: 50 });
    expect(start.x).toBe(40);
    expect(start.y).toBe(50);

    const left = moveBoardCursor(start, 'ArrowLeft', {}, scene);
    expect(left?.x).toBe(38);
    expect(left?.y).toBe(50);

    const shiftDown = moveBoardCursor(start, 'ArrowDown', { shiftKey: true }, scene);
    expect(shiftDown?.x).toBe(40);
    expect(shiftDown?.y).toBe(60);

    const end = moveBoardCursor(start, 'End', {}, scene);
    expect(end?.x).toBe(100);
    expect(end?.y).toBe(50);
  });

  it('steps token positions by keyboard arrows and ignores non-arrow keys', () => {
    const scene = makeScene({ showGrid: true, gridCols: 12, gridRows: 8 });
    const moved = stepTokenPositionByKey({ x: 20.83, y: 18.75 }, 'ArrowRight', false, scene);
    expect(moved?.col).toBe(3);
    expect(moved?.row).toBe(1);

    expect(stepTokenPositionByKey({ x: 20.83, y: 18.75 }, 'Enter', false, scene)).toBeNull();
  });

  it('distinguishes single-click ruler anchor from drag using the 4px threshold and formats ruler announcements', () => {
    expect(RULER_DRAG_THRESHOLD_PX).toBe(4);
    expect(hasExceededRulerDragThreshold(100, 100, 102, 102)).toBe(false);
    expect(hasExceededRulerDragThreshold(100, 100, 104, 100)).toBe(true);
    expect(hasExceededRulerDragThreshold(100, 100, 103, 103)).toBe(true);

    const scene = makeScene({ showGrid: true, gridCols: 10, gridRows: 10, metersPerCell: 1.5 });
    const ruler = { x1: 5, y1: 5, x2: 35, y2: 45 }; // 3 cells X, 4 cells Y -> 5.0 cells, 7.5 m
    const stats = computeRulerStats(ruler, scene);
    expect(stats).toEqual({ cells: '5.0', meters: '7.5' });

    const announcement = formatRulerAnnouncement(ruler, scene);
    expect(announcement).toContain('5.0 caselle');
    expect(announcement).toContain('7.5 m');
    expect(announcement).toContain('A1');
    expect(announcement).toContain('D5');
  });

  it('formats ruler announcements in both Italian and English', async () => {
    await ensureEnMessagesLoaded();
    const scene = makeScene({ showGrid: true, gridCols: 10, gridRows: 10, metersPerCell: 1.5 });
    const ruler = { x1: 5, y1: 5, x2: 35, y2: 45 };

    expect(formatRulerAnnouncement(ruler, scene, 'it')).toBe(
      'Righello: 5.0 caselle (7.5 m), da A1 a D5',
    );
    expect(formatRulerAnnouncement(ruler, scene, 'en')).toBe(
      'Ruler: 5.0 cells (7.5 m), from A1 to D5',
    );
  });

  it('builds complete token accessible names with expanded localized statuses while hiding HP/Will when masked', async () => {
    await ensureEnMessagesLoaded();
    const fullIt = buildTokenAriaLabel({
      displayName: 'Pikachu',
      displayHp: 5,
      displayMaxHp: 6,
      displayWill: 3,
      displayMaxWill: 4,
      statuses: ['PAR', 'CON'],
      isLinked: true,
      isActiveTurn: true,
      maskDetails: false,
      lang: 'it',
    });
    expect(fullIt).toBe(
      'Pikachu, 5 su 6 PS, 3 su 4 PV, Stati: Paralisi, Confusione, Collegato a scheda, Turno attivo',
    );

    const maskedIt = buildTokenAriaLabel({
      displayName: 'Gengar Selvatico',
      displayHp: 2,
      displayMaxHp: 8,
      displayWill: 1,
      displayMaxWill: 5,
      statuses: ['BRU'],
      isLinked: false,
      isActiveTurn: false,
      maskDetails: true,
      lang: 'it',
    });
    expect(maskedIt).toBe('Gengar Selvatico, Stati: Bruciatura 1°');
    expect(maskedIt).not.toContain('PS');
    expect(maskedIt).not.toContain('PV');

    const fullEn = buildTokenAriaLabel({
      displayName: 'Pikachu',
      displayHp: 5,
      displayMaxHp: 6,
      displayWill: 3,
      displayMaxWill: 4,
      statuses: ['PAR', 'BRU', 'CUSTOM'],
      isLinked: true,
      isActiveTurn: true,
      maskDetails: false,
      lang: 'en',
    });
    expect(fullEn).toBe(
      'Pikachu, 5 of 6 HP, 3 of 4 Will, Statuses: Paralysis, Burn 1, CUSTOM, Linked to sheet, Active turn',
    );

    const maskedEn = buildTokenAriaLabel({
      displayName: 'Wild Gengar',
      displayHp: 2,
      displayMaxHp: 8,
      displayWill: 1,
      displayMaxWill: 5,
      statuses: ['VEL', 'GEL'],
      isLinked: false,
      isActiveTurn: false,
      maskDetails: true,
      lang: 'en',
    });
    expect(maskedEn).toBe('Wild Gengar, Statuses: Poison, Frozen');
    expect(maskedEn).not.toContain('HP');
    expect(maskedEn).not.toContain('Will');
  });

  it('scopes global map shortcuts away from buttons, sidebars, toolbars, application boards, and non-select tools', () => {
    expect(
      shouldHandleGlobalMapShortcut({
        target: { tagName: 'DIV' },
        activeTool: 'select',
        key: 'ArrowRight',
        defaultPrevented: false,
      }),
    ).toBe(true);

    expect(
      shouldHandleGlobalMapShortcut({
        target: { tagName: 'BUTTON' },
        activeTool: 'select',
        key: 'ArrowRight',
        defaultPrevented: false,
      }),
    ).toBe(false);

    expect(
      shouldHandleGlobalMapShortcut({
        target: { tagName: 'DIV', getAttribute: () => 'application' },
        activeTool: 'select',
        key: 'ArrowRight',
        defaultPrevented: false,
      }),
    ).toBe(false);

    expect(
      shouldHandleGlobalMapShortcut({
        target: { tagName: 'DIV', closest: (sel) => sel.includes('aside') },
        activeTool: 'select',
        key: 'Delete',
        defaultPrevented: false,
      }),
    ).toBe(false);

    expect(
      shouldHandleGlobalMapShortcut({
        target: { tagName: 'DIV' },
        activeTool: 'ruler',
        key: 'ArrowRight',
        defaultPrevented: false,
      }),
    ).toBe(false);

    expect(
      shouldHandleGlobalMapShortcut({
        target: { tagName: 'DIV' },
        activeTool: 'select',
        key: 'ArrowRight',
        defaultPrevented: true,
      }),
    ).toBe(false);

    expect(
      shouldHandleGlobalMapShortcut({
        target: { tagName: 'DIV', getAttribute: () => 'region' },
        activeTool: 'select',
        key: 'ArrowDown',
        defaultPrevented: false,
      }),
    ).toBe(false);

    expect(
      shouldHandleGlobalMapShortcut({
        target: { tagName: 'DIV', getAttribute: () => 'region' },
        activeTool: 'select',
        key: 'Escape',
        defaultPrevented: false,
      }),
    ).toBe(true);

    expect(
      shouldHandleGlobalMapShortcut({
        target: { tagName: 'DIV' },
        activeTool: 'ruler',
        key: 'Escape',
        defaultPrevented: false,
      }),
    ).toBe(true);
  });

  it('computes minimal clamped scroll targets for in-bounds, offscreen, row-0 badge, and 200% zoom cursors', () => {
    // 200% zoom viewport: 800x500 visible over 1648x1080 scrollable area
    const board = {
      width: 1600,
      height: 1000,
      offsetLeft: 24,
      offsetTop: 32,
      cellWidth: 1600 / 12,
      cellHeight: 1000 / 8,
    };
    const baseViewport = {
      scrollLeft: 0,
      scrollTop: 0,
      clientWidth: 800,
      clientHeight: 500,
      scrollWidth: 1648,
      scrollHeight: 1080,
    };

    // In-bounds cursor stays put
    const inBounds = computeCursorScrollTarget({
      cursor: { x: 25, y: 25 },
      board,
      viewport: baseViewport,
      edgePaddingPx: DEFAULT_CURSOR_SCROLL_PADDING_PX,
    });
    expect(inBounds).toEqual({ scrollLeft: 0, scrollTop: 0 });

    // Offscreen right & bottom scrolls minimally with 48px padding
    const offscreenRightBottom = computeCursorScrollTarget({
      cursor: { x: 60, y: 60 },
      board,
      viewport: baseViewport,
      edgePaddingPx: 48,
    });
    expect(offscreenRightBottom.scrollLeft).toBeGreaterThan(0);
    expect(offscreenRightBottom.scrollTop).toBeGreaterThan(0);
    expect(offscreenRightBottom.scrollLeft).toBeLessThan(
      baseViewport.scrollWidth - baseViewport.clientWidth,
    );
    expect(offscreenRightBottom.scrollTop).toBeLessThan(
      baseViewport.scrollHeight - baseViewport.clientHeight,
    );

    // Bottom-right corner at 200% zoom clamps to max scroll
    const bottomRight = computeCursorScrollTarget({
      cursor: { x: 100, y: 100 },
      board,
      viewport: baseViewport,
      edgePaddingPx: 48,
    });
    expect(bottomRight).toEqual({
      scrollLeft: baseViewport.scrollWidth - baseViewport.clientWidth,
      scrollTop: baseViewport.scrollHeight - baseViewport.clientHeight,
    });

    // Offscreen left & top from scrolled-down state scrolls back minimally
    const offscreenLeftTop = computeCursorScrollTarget({
      cursor: { x: 20, y: 20 },
      board,
      viewport: {
        ...baseViewport,
        scrollLeft: 600,
        scrollTop: 400,
      },
      edgePaddingPx: 48,
    });
    expect(offscreenLeftTop.scrollLeft).toBeLessThan(600);
    expect(offscreenLeftTop.scrollTop).toBeLessThan(400);

    // Row 0 cursor includes top coordinate badge clearance so -top-5 badge is not clipped
    const rowZero = computeCursorScrollTarget({
      cursor: { x: 50, y: (0.5 / 8) * 100 },
      board,
      viewport: {
        ...baseViewport,
        scrollLeft: 400,
        scrollTop: 24,
      },
      edgePaddingPx: 48,
    });
    expect(rowZero.scrollTop).toBe(0);

    // Zero-size board/viewport metrics return current clamped scroll safely
    const zeroSize = computeCursorScrollTarget({
      cursor: { x: 50, y: 50 },
      board: { width: 0, height: 0 },
      viewport: {
        scrollLeft: 10,
        scrollTop: 20,
        clientWidth: 0,
        clientHeight: 0,
        scrollWidth: 0,
        scrollHeight: 0,
      },
    });
    expect(zeroSize).toEqual({ scrollLeft: 0, scrollTop: 0 });
  });

  it('computes keyboard pan deltas for normal and Shift Arrow keys and ignores Tab', () => {
    expect(computeKeyboardPanDelta('ArrowLeft')).toEqual({
      dx: -KEYBOARD_PAN_STEP_PX,
      dy: 0,
    });
    expect(computeKeyboardPanDelta('ArrowRight')).toEqual({
      dx: KEYBOARD_PAN_STEP_PX,
      dy: 0,
    });
    expect(computeKeyboardPanDelta('ArrowUp')).toEqual({
      dx: 0,
      dy: -KEYBOARD_PAN_STEP_PX,
    });
    expect(computeKeyboardPanDelta('ArrowDown')).toEqual({
      dx: 0,
      dy: KEYBOARD_PAN_STEP_PX,
    });

    const shiftStep = KEYBOARD_PAN_STEP_PX * KEYBOARD_PAN_SHIFT_MULTIPLIER;
    expect(computeKeyboardPanDelta('ArrowRight', { shiftKey: true })).toEqual({
      dx: shiftStep,
      dy: 0,
    });
    expect(computeKeyboardPanDelta('ArrowUp', { shiftKey: true })).toEqual({
      dx: 0,
      dy: -shiftStep,
    });

    // Tab and other non-arrow keys must not be intercepted
    expect(computeKeyboardPanDelta('Tab')).toBeNull();
    expect(computeKeyboardPanDelta('Enter')).toBeNull();
    expect(computeKeyboardPanDelta('Escape')).toBeNull();
  });
});

describe('Map accessibility components markup', () => {
  beforeEach(() => {
    setLanguage('it');
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
  });

  it('renders MapToggleButton with native button type, aria-pressed, and focus-visible ring', () => {
    const activeHtml = renderToStaticMarkup(
      <MapToggleButton
        pressed={true}
        activeClassName="bg-active"
        inactiveClassName="bg-inactive"
      >
        Righello
      </MapToggleButton>,
    );
    expect(activeHtml).toContain('type="button"');
    expect(activeHtml).toContain('aria-pressed="true"');
    expect(activeHtml).toContain('bg-active');
    expect(activeHtml).toContain('pr-focus-ring');
    expect(activeHtml).not.toContain('outline-[#38B6C9]');

    const inactiveHtml = renderToStaticMarkup(
      <MapToggleButton
        pressed={false}
        activeClassName="bg-active"
        inactiveClassName="bg-inactive"
      >
        Righello
      </MapToggleButton>,
    );
    expect(inactiveHtml).toContain('aria-pressed="false"');
    expect(inactiveHtml).toContain('bg-inactive');
  });

  it('renders MapCanvas with focusable application board, polite live region, toggle states, and token ARIA', () => {
    const token = makeToken();
    const scene = makeScene({ tokens: [token] });
    const html = renderToStaticMarkup(
      <MapCanvas
        scene={scene}
        isMaster={true}
        isRoomLive={false}
        currentPlayerId="player_1"
        activeTool="select"
        activeTerrainBrush="tree"
        fogBrushMode="cover"
        selectedTokenId={token.id}
        onSelectToken={vi.fn()}
        onMoveToken={vi.fn()}
        onClickHotspot={vi.fn()}
        onCreateHotspotAt={vi.fn()}
        onToggleTerrainCell={vi.fn()}
        onToggleFogCell={vi.fn()}
        onSendPing={vi.fn()}
        onToggleGrid={vi.fn()}
      />,
    );

    expect(html).toContain('role="region"');
    expect(html).toContain('aria-label="Area scorrevole mappa Radura Tattica"');
    expect(html).toContain('role="application"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('aria-roledescription="plancia mappa"');
    expect(html).toContain('aria-label="Plancia mappa Radura Tattica"');
    expect(html).toContain('aria-describedby=');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('aria-atomic="true"');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-label="Pikachu, 5 su 6 PS, 3 su 4 PV, Stati: Paralisi"');
  });

  it('renders MapSidebar status, size, aura radius, and aura color toggles with aria-pressed', () => {
    const token = makeToken();
    const scene = makeScene({ tokens: [token] });
    const html = renderToStaticMarkup(
      <MapSidebar
        scene={scene}
        isMaster={true}
        isRoomLive={false}
        currentPlayerId="player_1"
        selectedToken={token}
        playersForLibrary={[]}
        wildRoster={[]}
        npcRoster={[]}
        onSelectToken={vi.fn()}
        onPatchToken={vi.fn()}
        onDuplicateToken={vi.fn()}
        onAdjustTokenHp={vi.fn()}
        onAdjustTokenWill={vi.fn()}
        onToggleTokenStatus={vi.fn()}
        onClearTokenStatuses={vi.fn()}
        onUploadTokenAvatar={vi.fn()}
        onLinkTokenToSheet={vi.fn()}
        onOpenLinkedSheet={vi.fn()}
        onDeleteToken={vi.fn()}
        onAddTokenFromPokemon={vi.fn()}
        onAddTokenFromTrainer={vi.fn()}
        onAddGenericToken={vi.fn()}
        onClickHotspot={vi.fn()}
        onAddHotspot={vi.fn()}
        onEditHotspot={vi.fn()}
      />,
    );

    // 5 status rings + 3 sizes + 4 aura radii + 4 aura colors = 16 MapToggleButtons
    const pressedTrueCount = (html.match(/aria-pressed="true"/g) ?? []).length;
    const pressedFalseCount = (html.match(/aria-pressed="false"/g) ?? []).length;
    expect(pressedTrueCount).toBe(4); // PAR, 1×, 2c, #267D73
    expect(pressedFalseCount).toBe(12);
  });

  it('renders MapEditorModal background mode toggles with aria-pressed', () => {
    const scene = makeScene({ backgroundKind: 'preset' });
    const html = renderToStaticMarkup(
      <MapEditorModal
        open={false}
        editingMap={scene}
        allMaps={[scene]}
        onClose={vi.fn()}
        onSave={vi.fn()}
      />,
    );

    expect(html).toContain('Mappa Predefinita');
    expect(html).toContain('Immagine Custom');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');
  });

  it('renders MapPresetSvg landmarks via i18n keys with IT/EN parity', async () => {
    await ensureEnMessagesLoaded();
    try {
      const summerHtml = renderToStaticMarkup(
        <MapPresetSvg presetId="summer-resort-town" />,
      );
      expect(summerHtml).toContain('Piazza');
      expect(summerHtml).toContain('Bar / Club');
      expect(summerHtml).toContain('Lab. Idrografico');
      expect(summerHtml).toContain('Sacrario');

      const villageHtml = renderToStaticMarkup(
        <MapPresetSvg presetId="battlefield-village" />,
      );
      expect(villageHtml).toContain('Piazza');
      expect(villageHtml).toContain('Campo');
      expect(villageHtml).toContain('di lotta');

      expect(translate('map.preset.landmark.plaza', undefined, 'en')).toBe('Plaza');
      expect(translate('map.preset.landmark.barClub', undefined, 'en')).toBe(
        'Bar / Club',
      );
      expect(translate('map.preset.landmark.hydroLab', undefined, 'en')).toBe(
        'Hydro Lab',
      );
      expect(translate('map.preset.landmark.shrine', undefined, 'en')).toBe('Shrine');
      expect(translate('map.preset.landmark.battlefieldLine1', undefined, 'en')).toBe(
        'Battle',
      );
      expect(translate('map.preset.landmark.battlefieldLine2', undefined, 'en')).toBe(
        'Field',
      );
    } finally {
      resetEnMessagesForTests();
    }
  });

  it('localizes hotspot kind labels in IT and EN and renders HotspotPopover & HotspotEditorModal', async () => {
    await ensureEnMessagesLoaded();
    try {
      expect(getHotspotKindLabel('map_link', 'it')).toBe('Collegamento Mappa');
      expect(getHotspotKindLabel('map_link', 'en')).toBe('Map Link');
      expect(getHotspotKindLabel('arena', 'en')).toBe('Battlefield');
      expect(getHotspotKindLabel('pokecenter', 'en')).toBe('Pokémon Center');
      expect(getHotspotKindLabel('skill_check', 'en')).toBe('Skill Check');

      const scene = makeScene();
      const hotspot: MapHotspot = {
        id: 'hs_1',
        label: 'Centro del Borgo',
        kind: 'pokecenter',
        x: 40,
        y: 50,
      };
      const popoverHtml = renderToStaticMarkup(
        <HotspotPopover
          hotspot={hotspot}
          maps={[scene]}
          isMaster={true}
          onClose={vi.fn()}
          onOpenShop={vi.fn()}
          onNavigateMap={vi.fn()}
          onOpenArena={vi.fn()}
          onOpenPokecenter={vi.fn()}
          onOpenSkillCheck={vi.fn()}
          onEdit={vi.fn()}
        />,
      );
      expect(popoverHtml).toContain('Centro Pokémon');
      expect(popoverHtml).toContain('Cura Squadra al Centro Pokémon');

      const editorHtml = renderToStaticMarkup(
        <HotspotEditorModal
          open={false}
          hotspot={null}
          initialCoords={{ x: 50, y: 50 }}
          maps={[scene]}
          currentMapId={scene.id}
          npcRoster={[]}
          onClose={vi.fn()}
          onSave={vi.fn()}
        />,
      );
      expect(editorHtml).toContain('Nuovo Punto Interattivo');
      expect(editorHtml).toContain('Salva Punto');
    } finally {
      resetEnMessagesForTests();
    }
  });

  it('renders resolved species sprites zoomed with fill in MapCanvas and MapSidebar, and avoids Bulbasaur fallback when dex is missing', () => {
    const pikachuSpecies = {
      id: 'pikachu',
      name: 'Pikachu',
      dexNumber: 25,
      types: ['Electric'],
    } as PokemonSpecies;
    const token = makeToken({ speciesId: 'pikachu' });
    const scene = makeScene({ tokens: [token] });
    const resolvedView: ResolvedTokenView = {
      token,
      isLinked: true,
      linkType: 'pokemon',
      linkLabel: 'Collegato a Pikachu',
      name: 'Pikachu',
      speciesId: 'pikachu',
      species: pikachuSpecies,
      types: ['Electric'],
      currentHp: 5,
      maxHp: 6,
      currentWill: 3,
      maxWill: 4,
      initiative: 12,
      movementCells: 4,
      statuses: ['PAR'],
      statsSummary: [],
    };
    const resolvedById = { [token.id]: resolvedView };

    const canvasHtml = renderToStaticMarkup(
      <MapCanvas
        scene={scene}
        resolvedById={resolvedById}
        isMaster={true}
        isRoomLive={false}
        currentPlayerId="player_1"
        activeTool="select"
        activeTerrainBrush="tree"
        fogBrushMode="cover"
        selectedTokenId={token.id}
        onSelectToken={vi.fn()}
        onMoveToken={vi.fn()}
        onClickHotspot={vi.fn()}
        onCreateHotspotAt={vi.fn()}
        onToggleTerrainCell={vi.fn()}
        onToggleFogCell={vi.fn()}
        onSendPing={vi.fn()}
        onToggleGrid={vi.fn()}
      />,
    );
    expect(canvasHtml).toContain('/sprites/pokemon/25.png');
    expect(canvasHtml).not.toContain('/sprites/pokemon/1.png');
    expect(canvasHtml).toContain('scale-[1.45]');

    const sidebarHtml = renderToStaticMarkup(
      <MapSidebar
        scene={scene}
        resolvedById={resolvedById}
        isMaster={true}
        isRoomLive={false}
        currentPlayerId="player_1"
        selectedToken={token}
        playersForLibrary={[]}
        wildRoster={[]}
        npcRoster={[]}
        onSelectToken={vi.fn()}
        onPatchToken={vi.fn()}
        onDuplicateToken={vi.fn()}
        onAdjustTokenHp={vi.fn()}
        onAdjustTokenWill={vi.fn()}
        onToggleTokenStatus={vi.fn()}
        onClearTokenStatuses={vi.fn()}
        onUploadTokenAvatar={vi.fn()}
        onLinkTokenToSheet={vi.fn()}
        onOpenLinkedSheet={vi.fn()}
        onDeleteToken={vi.fn()}
        onAddTokenFromPokemon={vi.fn()}
        onAddTokenFromTrainer={vi.fn()}
        onAddGenericToken={vi.fn()}
        onClickHotspot={vi.fn()}
        onAddHotspot={vi.fn()}
        onEditHotspot={vi.fn()}
      />,
    );
    expect(sidebarHtml).toContain('/sprites/pokemon/25.png');
    expect(sidebarHtml).not.toContain('/sprites/pokemon/1.png');
    expect(sidebarHtml).toContain('scale-[1.45]');

    const unresolvedHtml = renderToStaticMarkup(
      <PokemonSprite speciesId="pikachu" alt="Pikachu" size="sm" />,
    );
    expect(unresolvedHtml).not.toContain('/sprites/pokemon/1.png');
    expect(unresolvedHtml).not.toContain('/other/home/1.png');
    expect(unresolvedHtml).toContain('role="img"');
  });
});
