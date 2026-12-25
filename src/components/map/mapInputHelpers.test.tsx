import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { MapToken, RoomMapScene } from '../../types';
import { MapCanvas } from './MapCanvas';
import {
  MAP_ZOOM_MAX,
  MAP_ZOOM_MIN,
  computeNextZoom,
  isElementFocusVisible,
  shouldActivateSpacePan,
  shouldPreventViewportContextMenu,
  shouldTokenUseTouchNone,
  shouldUpdateRulerOnPointerMove,
} from './mapInputHelpers';

function makeScene(overrides: Partial<RoomMapScene> = {}): RoomMapScene {
  return {
    id: 'map_input_test',
    name: 'Radura Input Test',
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
    x: 25,
    y: 25,
    size: 1,
    currentHp: 5,
    maxHp: 6,
    currentWill: 3,
    maxWill: 4,
    movementCells: 4,
    initiative: 12,
    statuses: [],
    ...overrides,
  };
}

describe('mapInputHelpers', () => {
  it('tracks ruler pointer moves only for active dragging pointer or anchored two-click mode, and stops after release or tool switch', () => {
    // Active drag with matching pointerId tracks
    expect(
      shouldUpdateRulerOnPointerMove({
        activeTool: 'ruler',
        activeRulerPhase: 'dragging',
        hasActiveRuler: true,
        activePointerId: 7,
        eventPointerId: 7,
      }),
    ).toBe(true);

    // Mismatched pointerId during drag does not hijack tracking
    expect(
      shouldUpdateRulerOnPointerMove({
        activeTool: 'ruler',
        activeRulerPhase: 'dragging',
        hasActiveRuler: true,
        activePointerId: 7,
        eventPointerId: 8,
      }),
    ).toBe(false);

    // After pointerup locks the ruler, pointermove must stop tracking
    expect(
      shouldUpdateRulerOnPointerMove({
        activeTool: 'ruler',
        activeRulerPhase: 'locked',
        hasActiveRuler: true,
        activePointerId: null,
        eventPointerId: 7,
      }),
    ).toBe(false);

    // Two-click anchored ruler accessibility from PR #43 still previews on move
    expect(
      shouldUpdateRulerOnPointerMove({
        activeTool: 'ruler',
        activeRulerPhase: 'anchored',
        hasActiveRuler: true,
        activePointerId: null,
        eventPointerId: 1,
      }),
    ).toBe(true);

    // Switching to AoE tool disables ruler tracking so 3x3 AoE preview runs
    expect(
      shouldUpdateRulerOnPointerMove({
        activeTool: 'aoe',
        activeRulerPhase: 'idle',
        hasActiveRuler: false,
        activePointerId: null,
        eventPointerId: 1,
      }),
    ).toBe(false);
  });

  it('computes Ctrl+wheel zoom in 0.25 steps clamped to [0.75, 2.5]', () => {
    expect(computeNextZoom(1, -100)).toBe(1.25);
    expect(computeNextZoom(1, 100)).toBe(0.75);
    expect(computeNextZoom(MAP_ZOOM_MIN, 100)).toBe(MAP_ZOOM_MIN);
    expect(computeNextZoom(MAP_ZOOM_MAX, -100)).toBe(MAP_ZOOM_MAX);
  });

  it('suppresses viewport context menu after right-click pan even at 100% zoom', () => {
    expect(
      shouldPreventViewportContextMenu({
        zoom: 1,
        isPanActive: false,
        hasActivePan: false,
        suppressContextMenu: true,
      }),
    ).toBe(true);

    expect(
      shouldPreventViewportContextMenu({
        zoom: 1,
        isPanActive: false,
        hasActivePan: true,
        suppressContextMenu: false,
      }),
    ).toBe(true);

    expect(
      shouldPreventViewportContextMenu({
        zoom: 1.25,
        isPanActive: false,
        hasActivePan: false,
        suppressContextMenu: false,
      }),
    ).toBe(true);

    expect(
      shouldPreventViewportContextMenu({
        zoom: 1,
        isPanActive: false,
        hasActivePan: false,
        suppressContextMenu: false,
      }),
    ).toBe(false);
  });

  it('allows Spacebar pan after mouse-clicking buttons while preserving keyboard-focused buttons, form fields, and the board controller', () => {
    const boardEl = { tagName: 'DIV', getAttribute: () => 'application' };

    // Form fields and contenteditable always block Spacebar pan
    expect(shouldActivateSpacePan({ tagName: 'INPUT' }, boardEl)).toBe(false);
    expect(shouldActivateSpacePan({ tagName: 'TEXTAREA' }, boardEl)).toBe(false);
    expect(shouldActivateSpacePan({ tagName: 'SELECT' }, boardEl)).toBe(false);
    expect(
      shouldActivateSpacePan({ tagName: 'DIV', isContentEditable: true }, boardEl),
    ).toBe(false);

    // Focused board controller blocks Spacebar pan so Space applies active tool
    expect(shouldActivateSpacePan(boardEl, boardEl)).toBe(false);

    // Keyboard-focused button (:focus-visible) blocks Spacebar pan
    expect(
      shouldActivateSpacePan(
        {
          tagName: 'BUTTON',
          matches: (sel) => sel === ':focus-visible',
        },
        boardEl,
      ),
    ).toBe(false);

    // Mouse-clicked toolbar button (:focus-visible false) allows Spacebar pan
    expect(
      shouldActivateSpacePan(
        {
          tagName: 'BUTTON',
          matches: () => false,
        },
        boardEl,
      ),
    ).toBe(true);

    // Mouse-clicked button where Chromium flips :focus-visible on keydown still allows Spacebar pan
    const clickedBtn = {
      tagName: 'BUTTON',
      matches: (sel: string) => sel === ':focus-visible',
    };
    expect(shouldActivateSpacePan(clickedBtn, boardEl, clickedBtn)).toBe(true);
    expect(shouldActivateSpacePan(clickedBtn, boardEl, null)).toBe(false);

    // Mouse-clicked token button inside [role="application"] allows Spacebar pan
    expect(
      shouldActivateSpacePan(
        {
          tagName: 'BUTTON',
          matches: () => false,
          closest: (sel) => (sel === '[role="application"]' ? boardEl : null),
        },
        boardEl,
      ),
    ).toBe(true);

    // Non-standard DOM throwing in matches(':focus-visible') degrades safely
    expect(
      isElementFocusVisible({
        tagName: 'BUTTON',
        matches: () => {
          throw new Error('unsupported selector');
        },
      }),
    ).toBe(false);
    expect(
      shouldActivateSpacePan(
        {
          tagName: 'BUTTON',
          matches: () => {
            throw new Error('unsupported selector');
          },
        },
        boardEl,
      ),
    ).toBe(true);
  });

  it('applies conditional touch-none only to draggable or actively dragged tokens', () => {
    expect(
      shouldTokenUseTouchNone({
        canMove: true,
        activeTool: 'select',
        isPanActive: false,
        isDragging: false,
      }),
    ).toBe(true);

    expect(
      shouldTokenUseTouchNone({
        canMove: false,
        activeTool: 'select',
        isPanActive: false,
        isDragging: false,
      }),
    ).toBe(false);

    expect(
      shouldTokenUseTouchNone({
        canMove: true,
        activeTool: 'ruler',
        isPanActive: false,
        isDragging: false,
      }),
    ).toBe(false);

    expect(
      shouldTokenUseTouchNone({
        canMove: true,
        activeTool: 'select',
        isPanActive: true,
        isDragging: false,
      }),
    ).toBe(false);

    expect(
      shouldTokenUseTouchNone({
        canMove: false,
        activeTool: 'ruler',
        isPanActive: true,
        isDragging: true,
      }),
    ).toBe(true);
  });
});

describe('MapCanvas conditional touch-none markup', () => {
  it('sets touch-none on movable token buttons in select mode while keeping boardRef scrollable', () => {
    const ownedToken = makeToken({ id: 'tok_owned', name: 'Pikachu', ownerPlayerId: 'player_1' });
    const otherToken = makeToken({ id: 'tok_other', name: 'Eevee', ownerPlayerId: 'player_2' });
    const scene = makeScene({ tokens: [ownedToken, otherToken] });

    const html = renderToStaticMarkup(
      <MapCanvas
        scene={scene}
        isMaster={false}
        isRoomLive={true}
        currentPlayerId="player_1"
        activeTool="select"
        activeTerrainBrush="tree"
        fogBrushMode="cover"
        selectedTokenId={null}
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

    const boardMatch = html.match(/<div[^>]*role="application"[^>]*>/);
    expect(boardMatch?.[0]).toBeTruthy();
    expect(boardMatch?.[0]).not.toContain('touch-none');

    const ownedButton = html.match(/<button[^>]*aria-label="Pikachu[^"]*"[^>]*>/);
    expect(ownedButton?.[0]).toContain('touch-none');

    const otherButton = html.match(/<button[^>]*aria-label="Eevee[^"]*"[^>]*>/);
    expect(otherButton?.[0]).toBeTruthy();
    expect(otherButton?.[0]).not.toContain('touch-none');
  });

  it('omits touch-none on token buttons when activeTool is not select', () => {
    const token = makeToken({ id: 'tok_owned', name: 'Pikachu', ownerPlayerId: 'player_1' });
    const scene = makeScene({ tokens: [token] });

    const html = renderToStaticMarkup(
      <MapCanvas
        scene={scene}
        isMaster={true}
        isRoomLive={false}
        currentPlayerId="player_1"
        activeTool="ruler"
        activeTerrainBrush="tree"
        fogBrushMode="cover"
        selectedTokenId={null}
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

    const tokenButton = html.match(/<button[^>]*aria-label="Pikachu[^"]*"[^>]*>/);
    expect(tokenButton?.[0]).toBeTruthy();
    expect(tokenButton?.[0]).not.toContain('touch-none');
  });
});
