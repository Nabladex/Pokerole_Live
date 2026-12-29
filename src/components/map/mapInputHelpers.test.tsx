import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { MapHotspot, MapToken, RoomMapScene } from '../../types';
import { HotspotPopover } from './HotspotPopover';
import { MapCanvas, type MapToolId } from './MapCanvas';
import {
  MAP_ZOOM_MAX,
  MAP_ZOOM_MIN,
  computeNextZoom,
  isElementFocusVisible,
  isMasterOnlyMapTool,
  sanitizeActiveMapTool,
  shouldActivateSpacePan,
  shouldMapEntityCapturePointer,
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

function makeHotspot(overrides: Partial<MapHotspot> = {}): MapHotspot {
  return {
    id: 'hs_market',
    label: 'Poké Market',
    kind: 'shop',
    x: 40,
    y: 45,
    description: 'Oggetti e Poké Ball per il viaggio.',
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

  it('allows map entities to capture pointer/click events only in select mode with primary button and pan inactive', () => {
    expect(
      shouldMapEntityCapturePointer({
        activeTool: 'select',
        isPanActive: false,
      }),
    ).toBe(true);
    expect(
      shouldMapEntityCapturePointer({
        activeTool: 'select',
        isPanActive: false,
        button: 0,
      }),
    ).toBe(true);

    // Middle and right mouse buttons always pass through for viewport panning
    expect(
      shouldMapEntityCapturePointer({
        activeTool: 'select',
        isPanActive: false,
        button: 1,
      }),
    ).toBe(false);
    expect(
      shouldMapEntityCapturePointer({
        activeTool: 'select',
        isPanActive: false,
        button: 2,
      }),
    ).toBe(false);

    // Pan mode / Spacebar pan always passes through
    expect(
      shouldMapEntityCapturePointer({
        activeTool: 'select',
        isPanActive: true,
      }),
    ).toBe(false);
    expect(
      shouldMapEntityCapturePointer({
        activeTool: 'select',
        isPanActive: true,
        button: 0,
      }),
    ).toBe(false);

    // All non-select tools pass through regardless of pan state or button
    const nonSelectTools: MapToolId[] = [
      'ruler',
      'aoe',
      'ping',
      'hotspot',
      'terrain',
      'fog',
    ];
    for (const tool of nonSelectTools) {
      expect(
        shouldMapEntityCapturePointer({
          activeTool: tool,
          isPanActive: false,
        }),
      ).toBe(false);
      expect(
        shouldMapEntityCapturePointer({
          activeTool: tool,
          isPanActive: false,
          button: 0,
        }),
      ).toBe(false);
      expect(
        shouldMapEntityCapturePointer({
          activeTool: tool,
          isPanActive: true,
          button: 0,
        }),
      ).toBe(false);
    }
  });

  it('identifies master-only map tools and sanitizes stale tools on role or fog state changes', () => {
    expect(isMasterOnlyMapTool('terrain')).toBe(true);
    expect(isMasterOnlyMapTool('fog')).toBe(true);
    expect(isMasterOnlyMapTool('hotspot')).toBe(true);

    const sharedTools: MapToolId[] = ['select', 'ruler', 'aoe', 'ping'];
    for (const tool of sharedTools) {
      expect(isMasterOnlyMapTool(tool)).toBe(false);
      expect(
        sanitizeActiveMapTool(tool, { isMaster: false, fogEnabled: false }),
      ).toBe(tool);
      expect(
        sanitizeActiveMapTool(tool, { isMaster: true, fogEnabled: false }),
      ).toBe(tool);
    }

    // Master-only tools reset to 'select' when isMaster is false
    expect(
      sanitizeActiveMapTool('terrain', { isMaster: false, fogEnabled: true }),
    ).toBe('select');
    expect(
      sanitizeActiveMapTool('hotspot', { isMaster: false, fogEnabled: true }),
    ).toBe('select');
    expect(
      sanitizeActiveMapTool('fog', { isMaster: false, fogEnabled: true }),
    ).toBe('select');

    // Fog tool resets to 'select' when fogEnabled is false even for Master
    expect(
      sanitizeActiveMapTool('fog', { isMaster: true, fogEnabled: false }),
    ).toBe('select');

    // Master retains master-only tools when valid
    expect(
      sanitizeActiveMapTool('fog', { isMaster: true, fogEnabled: true }),
    ).toBe('fog');
    expect(
      sanitizeActiveMapTool('terrain', { isMaster: true, fogEnabled: false }),
    ).toBe('terrain');
    expect(
      sanitizeActiveMapTool('hotspot', { isMaster: true, fogEnabled: false }),
    ).toBe('hotspot');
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

interface HookTestElement {
  type: unknown;
  props: Record<string, unknown>;
}

function isHookElement(node: unknown): node is HookTestElement {
  return (
    typeof node === 'object' &&
    node !== null &&
    'type' in node &&
    'props' in node &&
    typeof (node as HookTestElement).props === 'object' &&
    (node as HookTestElement).props !== null
  );
}

function findElement(
  node: unknown,
  predicate: (el: HookTestElement) => boolean,
): HookTestElement | null {
  if (!node) return null;
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findElement(child, predicate);
      if (found) return found;
    }
    return null;
  }
  if (!isHookElement(node)) return null;
  if (predicate(node)) return node;
  return findElement(node.props.children, predicate);
}

function depsChanged(
  prev: readonly unknown[] | undefined,
  next: readonly unknown[] | undefined,
): boolean {
  if (!prev || !next || prev.length !== next.length) return true;
  for (let i = 0; i < prev.length; i++) {
    if (!Object.is(prev[i], next[i])) return true;
  }
  return false;
}

async function mountMapCanvasHarness(
  initialProps: Parameters<typeof MapCanvas>[0],
) {
  vi.resetModules();

  const states: unknown[] = [];
  const refs: Array<{ current: unknown }> = [];
  const memos: Array<{ value: unknown; deps: readonly unknown[] | undefined }> = [];
  const effects: Array<{
    deps: readonly unknown[] | undefined;
    cleanup: (() => void) | void;
  }> = [];
  const pendingEffects: Array<{
    slot: number;
    fn: () => void | (() => void);
    deps: readonly unknown[] | undefined;
  }> = [];

  let stateIdx = 0;
  let refIdx = 0;
  let memoIdx = 0;
  let effectIdx = 0;
  let stateUpdates = 0;
  let totalSetStateCalls = 0;
  let dirty = false;

  const actualReact = await vi.importActual<typeof import('react')>('react');

  vi.doMock('react', () => ({
    ...actualReact,
    useId: () => ':test-id:',
    useState: <T,>(initial: T | (() => T)) => {
      const slot = stateIdx++;
      if (slot >= states.length) {
        states[slot] =
          typeof initial === 'function' ? (initial as () => T)() : initial;
      }
      const setState = (updater: T | ((prev: T) => T)) => {
        totalSetStateCalls++;
        const prev = states[slot] as T;
        const next =
          typeof updater === 'function'
            ? (updater as (p: T) => T)(prev)
            : updater;
        if (!Object.is(prev, next)) {
          states[slot] = next;
          stateUpdates++;
          dirty = true;
        }
      };
      return [states[slot] as T, setState] as const;
    },
    useRef: <T,>(initial: T) => {
      const slot = refIdx++;
      if (slot >= refs.length) {
        refs[slot] = { current: initial };
      }
      return refs[slot] as { current: T };
    },
    useMemo: <T,>(factory: () => T, deps?: readonly unknown[]) => {
      const slot = memoIdx++;
      const prev = memos[slot];
      if (!prev || depsChanged(prev.deps, deps)) {
        const value = factory();
        memos[slot] = { value, deps };
        return value;
      }
      return prev.value as T;
    },
    useCallback: <T extends (...args: never[]) => unknown>(
      fn: T,
      deps?: readonly unknown[],
    ) => {
      const slot = memoIdx++;
      const prev = memos[slot];
      if (!prev || depsChanged(prev.deps, deps)) {
        memos[slot] = { value: fn, deps };
        return fn;
      }
      return prev.value as T;
    },
    useEffect: (fn: () => void | (() => void), deps?: readonly unknown[]) => {
      const slot = effectIdx++;
      pendingEffects.push({ slot, fn, deps });
    },
  }));

  const { MapCanvas: MockedMapCanvas } = await import('./MapCanvas');
  const { MapPresetSvg: MockedMapPresetSvg } = await import('./MapPresetSvg');
  const rawFn = (
    MockedMapCanvas as unknown as {
      $$typeof?: symbol;
      type: (props: Parameters<typeof MapCanvas>[0]) => HookTestElement;
    }
  ).type;

  const rafQueue = new Map<number, FrameRequestCallback>();
  let nextRafId = 1;
  const requestAnimationFrameSpy = vi.fn((cb: FrameRequestCallback) => {
    const id = nextRafId++;
    rafQueue.set(id, cb);
    return id;
  });
  const cancelAnimationFrameSpy = vi.fn((id: number) => {
    rafQueue.delete(id);
  });

  const prevWindow = globalThis.window;
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    writable: true,
    value: {
      requestAnimationFrame: requestAnimationFrameSpy,
      cancelAnimationFrame: cancelAnimationFrameSpy,
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    },
  });

  const getBoundingClientRectSpy = vi.fn(
    () =>
      ({
        left: 0,
        top: 0,
        width: 320,
        height: 240,
        right: 320,
        bottom: 240,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect,
  );

  const mockBoardEl = {
    getBoundingClientRect: getBoundingClientRectSpy,
    setPointerCapture: vi.fn(),
    hasPointerCapture: vi.fn(() => true),
    releasePointerCapture: vi.fn(),
  } as unknown as HTMLDivElement;

  let currentProps = initialProps;
  let tree: HookTestElement;

  const flushEffects = () => {
    while (pendingEffects.length > 0) {
      const item = pendingEffects.shift()!;
      const prev = effects[item.slot];
      if (!prev || depsChanged(prev.deps, item.deps)) {
        if (prev?.cleanup) prev.cleanup();
        const cleanup = item.fn();
        effects[item.slot] = { deps: item.deps, cleanup };
      }
    }
  };

  const render = (nextProps: Parameters<typeof MapCanvas>[0] = currentProps) => {
    currentProps = nextProps;
    stateIdx = 0;
    refIdx = 0;
    memoIdx = 0;
    effectIdx = 0;
    dirty = false;
    tree = rawFn(currentProps);
    const board = findElement(tree, (el) => el.props.role === 'application');
    if (board && board.props.ref && typeof board.props.ref === 'object') {
      (board.props.ref as { current: HTMLDivElement | null }).current = mockBoardEl;
    }
    flushEffects();
    return tree;
  };

  const renderUntilSettled = (
    nextProps: Parameters<typeof MapCanvas>[0] = currentProps,
  ) => {
    render(nextProps);
    let guard = 0;
    while (dirty && guard < 10) {
      render(currentProps);
      guard++;
    }
    return tree;
  };

  renderUntilSettled(initialProps);

  const getBoard = () => {
    const board = findElement(tree, (el) => el.props.role === 'application');
    if (!board) throw new Error('Board element not found');
    return board;
  };

  const makePointerEvent = (overrides: {
    clientX: number;
    clientY: number;
    pointerId?: number;
    button?: number;
    pointerType?: string;
  }) =>
    ({
      clientX: overrides.clientX,
      clientY: overrides.clientY,
      pointerId: overrides.pointerId ?? 1,
      button: overrides.button ?? 0,
      pointerType: overrides.pointerType ?? 'mouse',
      currentTarget: mockBoardEl,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    }) as unknown as React.PointerEvent<HTMLDivElement>;

  const dispatchPointer = (
    handlerName:
      | 'onPointerDown'
      | 'onPointerMove'
      | 'onPointerUp'
      | 'onPointerCancel',
    coords: {
      clientX: number;
      clientY: number;
      pointerId?: number;
      button?: number;
    },
  ) => {
    const board = getBoard();
    const handler = board.props[handlerName] as (
      e: React.PointerEvent<HTMLDivElement>,
    ) => void;
    handler(makePointerEvent(coords));
    if (dirty) renderUntilSettled();
  };

  const flushNextRaf = () => {
    const entries = Array.from(rafQueue.entries());
    rafQueue.clear();
    for (const [, cb] of entries) {
      cb(16);
    }
    if (dirty) renderUntilSettled();
  };

  const unmount = () => {
    for (const effect of effects) {
      if (effect?.cleanup) effect.cleanup();
    }
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      writable: true,
      value: prevWindow,
    });
    vi.doUnmock('react');
    vi.resetModules();
  };

  return {
    MockedMapCanvas,
    MockedMapPresetSvg,
    getTree: () => tree,
    getBoard,
    rerender: renderUntilSettled,
    dispatchPointer,
    flushNextRaf,
    getPendingRafCount: () => rafQueue.size,
    getBoundingClientRectSpy,
    requestAnimationFrameSpy,
    cancelAnimationFrameSpy,
    getStateUpdates: () => stateUpdates,
    getTotalSetStateCalls: () => totalSetStateCalls,
    resetCounters: () => {
      stateUpdates = 0;
      totalSetStateCalls = 0;
      getBoundingClientRectSpy.mockClear();
      requestAnimationFrameSpy.mockClear();
      cancelAnimationFrameSpy.mockClear();
    },
    unmount,
  };
}

function makeDefaultCanvasProps(
  overrides: Partial<Parameters<typeof MapCanvas>[0]> = {},
): Parameters<typeof MapCanvas>[0] {
  return {
    scene: makeScene({
      gridCols: 32,
      gridRows: 24,
      showGrid: true,
      terrain: { '0_0': 'tree', '5_5': 'rock' },
      fogEnabled: true,
      fogCells: ['1_1', '2_2', '3_3'],
    }),
    isMaster: true,
    isRoomLive: false,
    currentPlayerId: 'player_1',
    activeTool: 'select',
    activeTerrainBrush: 'tree',
    fogBrushMode: 'cover',
    selectedTokenId: null,
    onSelectToken: vi.fn(),
    onMoveToken: vi.fn(),
    onClickHotspot: vi.fn(),
    onCreateHotspotAt: vi.fn(),
    onToggleTerrainCell: vi.fn(),
    onToggleFogCell: vi.fn(),
    onSendPing: vi.fn(),
    onToggleGrid: vi.fn(),
    ...overrides,
  };
}

describe('MapCanvas pointermove gating, rAF ruler throttling, and layer memoization', () => {
  it('does not call getBoundingClientRect() on 100 idle pointermove events across non-tracking modes', async () => {
    const idleTools = ['select', 'ping', 'hotspot', 'terrain', 'fog', 'ruler'] as const;

    for (const tool of idleTools) {
      const h = await mountMapCanvasHarness(
        makeDefaultCanvasProps({ activeTool: tool }),
      );
      try {
        h.resetCounters();
        for (let i = 0; i < 100; i++) {
          h.dispatchPointer('onPointerMove', {
            clientX: 10 + (i % 50),
            clientY: 10 + (i % 50),
          });
        }
        expect(h.getBoundingClientRectSpy).toHaveBeenCalledTimes(0);
        expect(h.getStateUpdates()).toBe(0);
      } finally {
        h.unmount();
      }
    }
  });

  it('skips redundant state updates on 100 repeated same-cell AoE pointermove events', async () => {
    const h = await mountMapCanvasHarness(
      makeDefaultCanvasProps({ activeTool: 'aoe' }),
    );
    try {
      h.resetCounters();
      // Board is 320x240 with 32x24 grid -> each cell is 10x10 px.
      // Cell (5, 4) spans x in [50, 60), y in [40, 50).
      for (let i = 0; i < 100; i++) {
        h.dispatchPointer('onPointerMove', {
          clientX: 52 + (i % 5),
          clientY: 42 + (i % 5),
        });
      }
      // Only the first move entering cell (5, 4) commits a state update
      expect(h.getStateUpdates()).toBe(1);

      // Moving into a different cell (6, 4) triggers one new state update
      h.dispatchPointer('onPointerMove', { clientX: 65, clientY: 45 });
      expect(h.getStateUpdates()).toBe(2);
    } finally {
      h.unmount();
    }
  });

  it('batches ruler pointermove updates into a single requestAnimationFrame and cancels pending rAF on pointerup, pointercancel, clear, anchored click, scene change, tool change, and unmount', async () => {
    // 1. Batching within one frame + exact lock on pointerup without stale overwrite
    {
      const h = await mountMapCanvasHarness(
        makeDefaultCanvasProps({ activeTool: 'ruler' }),
      );
      try {
        h.dispatchPointer('onPointerDown', { clientX: 20, clientY: 20 });
        h.resetCounters();

        // 10 rapid moves within the same frame -> only 1 rAF scheduled, 0 state updates until flush
        for (let i = 1; i <= 10; i++) {
          h.dispatchPointer('onPointerMove', {
            clientX: 20 + i * 10,
            clientY: 20 + i * 5,
          });
        }
        expect(h.requestAnimationFrameSpy).toHaveBeenCalledTimes(1);
        expect(h.getStateUpdates()).toBe(0);

        h.flushNextRaf();
        expect(h.getStateUpdates()).toBe(1);
        const lineAfterFlush = findElement(h.getTree(), (el) => el.type === 'line');
        expect(lineAfterFlush?.props.x2).toBeCloseTo((120 / 320) * 100, 2);
        expect(lineAfterFlush?.props.y2).toBeCloseTo((70 / 240) * 100, 2);

        // Queue another move, then pointerup before rAF fires -> rAF cancelled and locked at pointerup coords
        h.dispatchPointer('onPointerMove', { clientX: 160, clientY: 120 });
        expect(h.getPendingRafCount()).toBe(1);
        h.dispatchPointer('onPointerUp', { clientX: 200, clientY: 150 });
        expect(h.cancelAnimationFrameSpy).toHaveBeenCalledTimes(1);
        expect(h.getPendingRafCount()).toBe(0);

        const lockedLine = findElement(h.getTree(), (el) => el.type === 'line');
        expect(lockedLine?.props.x2).toBeCloseTo((200 / 320) * 100, 2);
        expect(lockedLine?.props.y2).toBeCloseTo((150 / 240) * 100, 2);

        // Idle hover after ruler is locked must not call getBoundingClientRect
        h.resetCounters();
        h.dispatchPointer('onPointerMove', { clientX: 250, clientY: 180 });
        expect(h.getBoundingClientRectSpy).toHaveBeenCalledTimes(0);
      } finally {
        h.unmount();
      }
    }

    // 2. Cancel on pointercancel
    {
      const h = await mountMapCanvasHarness(
        makeDefaultCanvasProps({ activeTool: 'ruler' }),
      );
      try {
        h.dispatchPointer('onPointerDown', { clientX: 20, clientY: 20 });
        h.dispatchPointer('onPointerMove', { clientX: 80, clientY: 80 });
        expect(h.getPendingRafCount()).toBe(1);
        h.dispatchPointer('onPointerCancel', { clientX: 80, clientY: 80 });
        expect(h.cancelAnimationFrameSpy).toHaveBeenCalledTimes(1);
        expect(h.getPendingRafCount()).toBe(0);
        expect(findElement(h.getTree(), (el) => el.type === 'line')).toBeNull();
      } finally {
        h.unmount();
      }
    }

    // 3. Cancel on clearRuler button click
    {
      const h = await mountMapCanvasHarness(
        makeDefaultCanvasProps({ activeTool: 'ruler' }),
      );
      try {
        h.dispatchPointer('onPointerDown', { clientX: 20, clientY: 20 });
        h.dispatchPointer('onPointerMove', { clientX: 80, clientY: 80 });
        expect(h.getPendingRafCount()).toBe(1);
        const clearBtn = findElement(
          h.getTree(),
          (el) => el.props['aria-label'] === 'Cancella misurazione righello',
        );
        expect(clearBtn).toBeTruthy();
        (clearBtn!.props.onClick as () => void)();
        expect(h.cancelAnimationFrameSpy).toHaveBeenCalledTimes(1);
        expect(h.getPendingRafCount()).toBe(0);
      } finally {
        h.unmount();
      }
    }

    // 4. Cancel on anchored second click (pointerdown)
    {
      const h = await mountMapCanvasHarness(
        makeDefaultCanvasProps({ activeTool: 'ruler' }),
      );
      try {
        // Short click anchors ruler
        h.dispatchPointer('onPointerDown', { clientX: 20, clientY: 20 });
        h.dispatchPointer('onPointerUp', { clientX: 20, clientY: 20 });
        h.resetCounters();
        // Hover in anchored mode queues rAF
        h.dispatchPointer('onPointerMove', { clientX: 100, clientY: 100 });
        expect(h.getPendingRafCount()).toBe(1);
        // Second click cancels queued rAF and locks at exact click coords
        h.dispatchPointer('onPointerDown', { clientX: 160, clientY: 120 });
        expect(h.cancelAnimationFrameSpy).toHaveBeenCalledTimes(1);
        expect(h.getPendingRafCount()).toBe(0);
        const lockedLine = findElement(h.getTree(), (el) => el.type === 'line');
        expect(lockedLine?.props.x2).toBeCloseTo((160 / 320) * 100, 4);
        expect(lockedLine?.props.y2).toBeCloseTo((120 / 240) * 100, 4);
      } finally {
        h.unmount();
      }
    }

    // 5. Cancel on scene change
    {
      const baseProps = makeDefaultCanvasProps({ activeTool: 'ruler' });
      const h = await mountMapCanvasHarness(baseProps);
      try {
        h.dispatchPointer('onPointerDown', { clientX: 20, clientY: 20 });
        h.dispatchPointer('onPointerMove', { clientX: 80, clientY: 80 });
        expect(h.getPendingRafCount()).toBe(1);
        h.rerender({
          ...baseProps,
          scene: makeScene({ id: 'map_scene_2', gridCols: 32, gridRows: 24 }),
        });
        expect(h.cancelAnimationFrameSpy).toHaveBeenCalledTimes(1);
        expect(h.getPendingRafCount()).toBe(0);
      } finally {
        h.unmount();
      }
    }

    // 6. Cancel on tool change
    {
      const baseProps = makeDefaultCanvasProps({ activeTool: 'ruler' });
      const h = await mountMapCanvasHarness(baseProps);
      try {
        h.dispatchPointer('onPointerDown', { clientX: 20, clientY: 20 });
        h.dispatchPointer('onPointerMove', { clientX: 80, clientY: 80 });
        expect(h.getPendingRafCount()).toBe(1);
        h.rerender({ ...baseProps, activeTool: 'select' });
        expect(h.cancelAnimationFrameSpy).toHaveBeenCalledTimes(1);
        expect(h.getPendingRafCount()).toBe(0);
      } finally {
        h.unmount();
      }
    }

    // 7. Cancel on unmount
    {
      const h = await mountMapCanvasHarness(
        makeDefaultCanvasProps({ activeTool: 'ruler' }),
      );
      h.dispatchPointer('onPointerDown', { clientX: 20, clientY: 20 });
      h.dispatchPointer('onPointerMove', { clientX: 80, clientY: 80 });
      expect(h.getPendingRafCount()).toBe(1);
      h.unmount();
      expect(h.cancelAnimationFrameSpy).toHaveBeenCalledTimes(1);
      expect(h.getPendingRafCount()).toBe(0);
    }
  });

  it('memoizes MapCanvas, MapPresetSvg, and static grid/terrain/fog layers across ruler updates on a 32x24 grid', async () => {
    const h = await mountMapCanvasHarness(
      makeDefaultCanvasProps({ activeTool: 'ruler' }),
    );
    try {
      expect(
        (h.MockedMapCanvas as unknown as { $$typeof?: symbol }).$$typeof,
      ).toBe(Symbol.for('react.memo'));
      expect(
        (h.MockedMapPresetSvg as unknown as { $$typeof?: symbol }).$$typeof,
      ).toBe(Symbol.for('react.memo'));

      const getBoardLayers = () => {
        const board = h.getBoard();
        const children = board.props.children as unknown[];
        // children[0] = background (MapPresetSvg), [1] = gridOverlay, [2] = terrainLayer, [7] = fogLayer
        const gridEl = children.find(
          (c) =>
            isHookElement(c) &&
            typeof c.props.className === 'string' &&
            c.props.className.includes('absolute inset-0 grid'),
        );
        const terrainEl = children.find(
          (c) =>
            isHookElement(c) &&
            c.props.className === 'pointer-events-none absolute inset-0',
        );
        const fogEl = children.find(
          (c) =>
            isHookElement(c) &&
            c.props.className === 'pointer-events-none absolute inset-0 z-30',
        );
        return { gridEl, terrainEl, fogEl };
      };

      const before = getBoardLayers();
      expect(before.gridEl).toBeTruthy();
      expect(before.terrainEl).toBeTruthy();
      expect(before.fogEl).toBeTruthy();

      // Trigger ruler drag + rAF flush to force MapCanvas re-render
      h.dispatchPointer('onPointerDown', { clientX: 20, clientY: 20 });
      h.dispatchPointer('onPointerMove', { clientX: 140, clientY: 100 });
      h.flushNextRaf();

      const after = getBoardLayers();
      // Static layers must keep identical object references across ruler updates
      expect(after.gridEl).toBe(before.gridEl);
      expect(after.terrainEl).toBe(before.terrainEl);
      expect(after.fogEl).toBe(before.fogEl);
    } finally {
      h.unmount();
    }
  });

  it('blocks pointer and keyboard fog strokes when scene.fogEnabled is false and aborts mid-drag strokes if fog turns off', async () => {
    const onPatchFogCells = vi.fn();
    const onToggleFogCell = vi.fn();
    const unfoggedProps = makeDefaultCanvasProps({
      scene: makeScene({
        gridCols: 12,
        gridRows: 8,
        fogEnabled: false,
        fogCells: [],
      }),
      isMaster: true,
      activeTool: 'fog',
      fogBrushMode: 'cover',
      onPatchFogCells,
      onToggleFogCell,
    });

    // 1. Pointer and keyboard fog interactions on an unfogged scene are no-ops
    {
      const h = await mountMapCanvasHarness(unfoggedProps);
      try {
        h.dispatchPointer('onPointerDown', { clientX: 40, clientY: 40 });
        h.dispatchPointer('onPointerMove', { clientX: 80, clientY: 40 });
        h.dispatchPointer('onPointerUp', { clientX: 80, clientY: 40 });

        const board = h.getBoard();
        const onKeyDown = board.props.onKeyDown as (e: unknown) => void;
        onKeyDown({
          key: 'Enter',
          shiftKey: false,
          preventDefault: vi.fn(),
          stopPropagation: vi.fn(),
        });

        expect(onPatchFogCells).not.toHaveBeenCalled();
        expect(onToggleFogCell).not.toHaveBeenCalled();
      } finally {
        h.unmount();
      }
    }

    // 2. Starting a fog stroke while fogEnabled=true then disabling fog mid-drag discards the stroke
    {
      const foggedScene = makeScene({
        gridCols: 12,
        gridRows: 8,
        fogEnabled: true,
        fogCells: [],
      });
      const foggedProps = makeDefaultCanvasProps({
        scene: foggedScene,
        isMaster: true,
        activeTool: 'fog',
        fogBrushMode: 'cover',
        onPatchFogCells,
        onToggleFogCell,
      });
      const h = await mountMapCanvasHarness(foggedProps);
      try {
        h.dispatchPointer('onPointerDown', {
          clientX: 40,
          clientY: 40,
          pointerId: 11,
        });
        h.dispatchPointer('onPointerMove', {
          clientX: 80,
          clientY: 40,
          pointerId: 11,
        });

        // Live update disables fog mid-drag
        h.rerender({
          ...foggedProps,
          scene: { ...foggedScene, fogEnabled: false },
        });

        h.dispatchPointer('onPointerUp', {
          clientX: 80,
          clientY: 40,
          pointerId: 11,
        });

        expect(onPatchFogCells).not.toHaveBeenCalled();
        expect(onToggleFogCell).not.toHaveBeenCalled();
      } finally {
        h.unmount();
      }
    }
  });
});

describe('MapCanvas token & hotspot pointer pass-through', () => {
  const nonSelectTools: MapToolId[] = [
    'ruler',
    'aoe',
    'ping',
    'hotspot',
    'terrain',
    'fog',
  ];

  it('sets pointer-events-auto in select mode and pointer-events-none for every non-select tool on token and hotspot buttons', () => {
    const token = makeToken({ id: 'tok_pika', name: 'Pikachu' });
    const hotspot = makeHotspot({ id: 'hs_shop', label: 'Poké Market' });
    const scene = makeScene({ tokens: [token], hotspots: [hotspot] });

    const selectHtml = renderToStaticMarkup(
      <MapCanvas
        scene={scene}
        isMaster={true}
        isRoomLive={false}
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

    const selectTokenBtn = selectHtml.match(/<button[^>]*aria-label="Pikachu[^"]*"[^>]*>/);
    const selectHotspotBtn = selectHtml.match(/<button[^>]*title="Poké Market"[^>]*>/);
    expect(selectTokenBtn?.[0]).toContain('pointer-events-auto');
    expect(selectTokenBtn?.[0]).not.toContain('pointer-events-none');
    expect(selectHotspotBtn?.[0]).toContain('pointer-events-auto');
    expect(selectHotspotBtn?.[0]).not.toContain('pointer-events-none');

    for (const tool of nonSelectTools) {
      const html = renderToStaticMarkup(
        <MapCanvas
          scene={scene}
          isMaster={true}
          isRoomLive={false}
          currentPlayerId="player_1"
          activeTool={tool}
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

      const tokenBtn = html.match(/<button[^>]*aria-label="Pikachu[^"]*"[^>]*>/);
      const hotspotBtn = html.match(/<button[^>]*title="Poké Market"[^>]*>/);
      expect(tokenBtn?.[0]).toContain('pointer-events-none');
      expect(tokenBtn?.[0]).not.toContain('pointer-events-auto');
      expect(hotspotBtn?.[0]).toContain('pointer-events-none');
      expect(hotspotBtn?.[0]).not.toContain('pointer-events-auto');
    }
  });

  it('passes through token and hotspot pointer/click events without stopping propagation for all non-select tools', async () => {
    const token = makeToken({ id: 'tok_pika', name: 'Pikachu' });
    const hotspot = makeHotspot({ id: 'hs_shop', label: 'Poké Market' });

    for (const tool of nonSelectTools) {
      const onSelectToken = vi.fn();
      const onClickHotspot = vi.fn();
      const h = await mountMapCanvasHarness(
        makeDefaultCanvasProps({
          scene: makeScene({ tokens: [token], hotspots: [hotspot] }),
          activeTool: tool,
          onSelectToken,
          onClickHotspot,
        }),
      );
      try {
        const tokenBtn = findElement(
          h.getTree(),
          (el) =>
            el.type === 'button' &&
            typeof el.props['aria-label'] === 'string' &&
            el.props['aria-label'].startsWith('Pikachu'),
        );
        const hotspotBtn = findElement(
          h.getTree(),
          (el) => el.type === 'button' && el.props.title === 'Poké Market',
        );
        expect(tokenBtn).toBeTruthy();
        expect(hotspotBtn).toBeTruthy();
        expect(String(tokenBtn!.props.className)).toContain('pointer-events-none');
        expect(String(hotspotBtn!.props.className)).toContain('pointer-events-none');

        const tokenDownStop = vi.fn();
        (
          tokenBtn!.props.onPointerDown as (e: unknown) => void
        )({
          button: 0,
          pointerId: 1,
          clientX: 40,
          clientY: 40,
          stopPropagation: tokenDownStop,
          preventDefault: vi.fn(),
          currentTarget: { setPointerCapture: vi.fn() },
        });
        const tokenClickStop = vi.fn();
        (
          tokenBtn!.props.onClick as (e: unknown) => void
        )({
          button: 0,
          detail: 1,
          stopPropagation: tokenClickStop,
        });

        const hsDownStop = vi.fn();
        (
          hotspotBtn!.props.onPointerDown as (e: unknown) => void
        )({
          button: 0,
          pointerId: 1,
          stopPropagation: hsDownStop,
        });
        const hsClickStop = vi.fn();
        (
          hotspotBtn!.props.onClick as (e: unknown) => void
        )({
          button: 0,
          stopPropagation: hsClickStop,
        });

        expect(tokenDownStop).not.toHaveBeenCalled();
        expect(tokenClickStop).not.toHaveBeenCalled();
        expect(hsDownStop).not.toHaveBeenCalled();
        expect(hsClickStop).not.toHaveBeenCalled();
        expect(onSelectToken).not.toHaveBeenCalled();
        expect(onClickHotspot).not.toHaveBeenCalled();
      } finally {
        h.unmount();
      }
    }
  });

  it('passes through token and hotspot events during pan mode and middle/right-click while preserving select and keyboard interactions', async () => {
    const token = makeToken({ id: 'tok_pika', name: 'Pikachu' });
    const hotspot = makeHotspot({ id: 'hs_shop', label: 'Poké Market' });
    const onSelectToken = vi.fn();
    const onMoveToken = vi.fn();
    const onClickHotspot = vi.fn();

    const h = await mountMapCanvasHarness(
      makeDefaultCanvasProps({
        scene: makeScene({ tokens: [token], hotspots: [hotspot] }),
        activeTool: 'select',
        onSelectToken,
        onMoveToken,
        onClickHotspot,
      }),
    );

    try {
      const getTokenBtn = () =>
        findElement(
          h.getTree(),
          (el) =>
            el.type === 'button' &&
            typeof el.props['aria-label'] === 'string' &&
            el.props['aria-label'].startsWith('Pikachu'),
        )!;
      const getHotspotBtn = () =>
        findElement(
          h.getTree(),
          (el) => el.type === 'button' && el.props.title === 'Poké Market',
        )!;

      // 1. Middle-click (1) and right-click (2) in select mode pass through to board panning
      for (const button of [1, 2]) {
        const tokenStop = vi.fn();
        (getTokenBtn().props.onPointerDown as (e: unknown) => void)({
          button,
          pointerId: 1,
          clientX: 40,
          clientY: 40,
          stopPropagation: tokenStop,
          preventDefault: vi.fn(),
        });
        const hsStop = vi.fn();
        (getHotspotBtn().props.onPointerDown as (e: unknown) => void)({
          button,
          pointerId: 1,
          stopPropagation: hsStop,
        });
        expect(tokenStop).not.toHaveBeenCalled();
        expect(hsStop).not.toHaveBeenCalled();
      }
      expect(onSelectToken).not.toHaveBeenCalled();
      expect(onClickHotspot).not.toHaveBeenCalled();

      // 2. Left-click in select mode selects token and opens hotspot
      const leftTokenStop = vi.fn();
      (getTokenBtn().props.onPointerDown as (e: unknown) => void)({
        button: 0,
        pointerId: 2,
        clientX: 40,
        clientY: 40,
        stopPropagation: leftTokenStop,
        preventDefault: vi.fn(),
        currentTarget: { setPointerCapture: vi.fn() },
      });
      expect(leftTokenStop).toHaveBeenCalledTimes(1);
      expect(onSelectToken).toHaveBeenCalledWith('tok_pika');

      const leftHsDownStop = vi.fn();
      (getHotspotBtn().props.onPointerDown as (e: unknown) => void)({
        button: 0,
        pointerId: 3,
        stopPropagation: leftHsDownStop,
      });
      const leftHsClickStop = vi.fn();
      (getHotspotBtn().props.onClick as (e: unknown) => void)({
        button: 0,
        stopPropagation: leftHsClickStop,
      });
      expect(leftHsDownStop).toHaveBeenCalledTimes(1);
      expect(leftHsClickStop).toHaveBeenCalledTimes(1);
      expect(onClickHotspot).toHaveBeenCalledWith(hotspot);

      // 3. Keyboard interactions (Enter click, ArrowRight move, Escape deselect) remain intact
      onSelectToken.mockClear();
      (getTokenBtn().props.onClick as (e: unknown) => void)({
        button: 0,
        detail: 0,
        stopPropagation: vi.fn(),
      });
      expect(onSelectToken).toHaveBeenCalledWith('tok_pika');

      (getTokenBtn().props.onKeyDown as (e: unknown) => void)({
        key: 'ArrowRight',
        shiftKey: false,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      });
      expect(onMoveToken).toHaveBeenCalledTimes(1);

      (getTokenBtn().props.onKeyDown as (e: unknown) => void)({
        key: 'Escape',
        shiftKey: false,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      });
      expect(onSelectToken).toHaveBeenLastCalledWith(null);

      // 4. Enabling Pan mode disables pointer hit-testing and blocks entity handlers
      onSelectToken.mockClear();
      onClickHotspot.mockClear();
      const panToggle = findElement(
        h.getTree(),
        (el) => el.props['aria-label'] === 'Mano (sposta mappa)',
      );
      expect(panToggle).toBeTruthy();
      (panToggle!.props.onClick as () => void)();
      h.rerender();

      expect(String(getTokenBtn().props.className)).toContain('pointer-events-none');
      expect(String(getHotspotBtn().props.className)).toContain('pointer-events-none');

      const panTokenStop = vi.fn();
      (getTokenBtn().props.onPointerDown as (e: unknown) => void)({
        button: 0,
        pointerId: 4,
        clientX: 40,
        clientY: 40,
        stopPropagation: panTokenStop,
        preventDefault: vi.fn(),
      });
      const panHsClickStop = vi.fn();
      (getHotspotBtn().props.onClick as (e: unknown) => void)({
        button: 0,
        stopPropagation: panHsClickStop,
      });
      expect(panTokenStop).not.toHaveBeenCalled();
      expect(panHsClickStop).not.toHaveBeenCalled();
      expect(onSelectToken).not.toHaveBeenCalled();
      expect(onClickHotspot).not.toHaveBeenCalled();
    } finally {
      h.unmount();
    }
  });
});

describe('HotspotPopover mobile scroll container markup', () => {
  it('wraps header and scrollable body in a max-h-[90dvh] flex column without putting flex on dialog', () => {
    const hotspot = makeHotspot({
      id: 'hs_long',
      label: 'Archivio Antico',
      kind: 'shop',
      shopTitle: 'Emporio',
      description: 'Descrizione molto lunga '.repeat(25),
      gmNotes: 'Note segrete del Master '.repeat(20),
    });

    const html = renderToStaticMarkup(
      <HotspotPopover
        hotspot={hotspot}
        maps={[]}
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

    const dialogTag = html.match(/<dialog[^>]*>/);
    expect(dialogTag?.[0]).toBeTruthy();
    expect(dialogTag?.[0]).not.toMatch(/\bflex\b/);

    expect(html).toContain('class="flex max-h-[90dvh] flex-col"');
    expect(html).toContain('shrink-0');
    expect(html).toContain('aria-label="Chiudi punto interattivo"');
    expect(html).toContain('overflow-y-auto');
    expect(html).toContain('overscroll-contain');
    expect(html).toContain('Apri Emporio');
    expect(html).toContain('Modifica Punto Interattivo');
  });
});
