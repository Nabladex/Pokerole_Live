import { act, memo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import mapSidebarSource from './map/MapSidebar.tsx?raw';
import { buildFreshRoomDocument } from '../services/roomService';
import {
  createDefaultRoomMapState,
  normalizeRoomMapState,
} from '../services/roomHelpers/map';
import { useGameStore } from '../store/useGameStore';
import { reconcileRoomDocument, useRoomStore } from '../store/useRoomStore';
import type { GameData } from '../hooks/useGameData';
import type { MapHotspot, MapToken, TypeChart } from '../types';
import type { ResolvedTokenView } from './map/tokenSheetResolver';

vi.mock('../services/roomHelpers/map', { spy: true });

const MINIMAL_GAME_DATA: GameData = {
  pokedex: [],
  speciesMap: {},
  moves: [],
  movesMap: {},
  typeChart: {} as TypeChart,
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
};

interface CapturedPanelState {
  canvasRenders: number;
  sidebarRenders: number;
  lastCanvasProps: Record<string, unknown> | null;
  lastSidebarProps: Record<string, unknown> | null;
  lastPopoverProps: Record<string, unknown> | null;
  lastMapEditorProps: Record<string, unknown> | null;
  lastHotspotEditorProps: Record<string, unknown> | null;
  lastInspectorProps: Record<string, unknown> | null;
  iconButtonHandlers: Map<string, () => void>;
}

const captured: CapturedPanelState = {
  canvasRenders: 0,
  sidebarRenders: 0,
  lastCanvasProps: null,
  lastSidebarProps: null,
  lastPopoverProps: null,
  lastMapEditorProps: null,
  lastHotspotEditorProps: null,
  lastInspectorProps: null,
  iconButtonHandlers: new Map(),
};

vi.mock('./map/MapCanvas', () => ({
  MapCanvas: memo(function MockMapCanvas(props: Record<string, unknown>) {
    captured.canvasRenders += 1;
    captured.lastCanvasProps = props;
    return <div data-testid="mock-map-canvas" />;
  }),
}));

vi.mock('./map/MapSidebar', () => ({
  MapSidebar: memo(function MockMapSidebar(props: Record<string, unknown>) {
    captured.sidebarRenders += 1;
    captured.lastSidebarProps = props;
    return <div data-testid="mock-map-sidebar" />;
  }),
}));

vi.mock('./map/HotspotPopover', () => ({
  HotspotPopover: function MockHotspotPopover(props: Record<string, unknown>) {
    captured.lastPopoverProps = props;
    return props.hotspot ? <div data-testid="mock-hotspot-popover" /> : null;
  },
}));

vi.mock('./map/MapEditorModal', () => ({
  MapEditorModal: function MockMapEditorModal(props: Record<string, unknown>) {
    captured.lastMapEditorProps = props;
    return props.open ? <div data-testid="mock-map-editor-modal" /> : null;
  },
}));

vi.mock('./map/HotspotEditorModal', () => ({
  HotspotEditorModal: function MockHotspotEditorModal(
    props: Record<string, unknown>,
  ) {
    captured.lastHotspotEditorProps = props;
    return props.open ? <div data-testid="mock-hotspot-editor-modal" /> : null;
  },
}));

vi.mock('./MasterPlayerInspectorDialog', () => ({
  MasterPlayerInspectorDialog: function MockMasterPlayerInspectorDialog(
    props: Record<string, unknown>,
  ) {
    captured.lastInspectorProps = props;
    return <div data-testid="mock-inspector-dialog" />;
  },
}));

vi.mock('./ui/IconButton', () => ({
  IconButton: function MockIconButton(props: {
    label: string;
    onClick?: () => void;
    icon?: ReactNode;
  }) {
    if (props.onClick) {
      captured.iconButtonHandlers.set(props.label, props.onClick);
    }
    return <button type="button" aria-label={props.label} />;
  },
}));

// Import MapTab after vi.mock declarations so mocked child panels are bound
import { MapTab } from './MapTab';

/**
 * Minimal Node DOM shim sufficient for react-dom/client createRoot + act
 * reconciliation without external DOM dependencies.
 */
class FakeNode {
  nodeType: number;
  nodeName: string;
  ownerDocument: FakeDocument | null;
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];
  nodeValue: string | null = null;

  constructor(
    nodeType: number,
    nodeName: string,
    ownerDocument: FakeDocument | null,
  ) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.ownerDocument = ownerDocument;
  }

  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }

  get lastChild(): FakeNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }

  get nextSibling(): FakeNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
  }

  get previousSibling(): FakeNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx > 0 ? (this.parentNode.childNodes[idx - 1] ?? null) : null;
  }

  get textContent(): string {
    if (this.nodeType === 3 || this.nodeType === 8) {
      return this.nodeValue ?? '';
    }
    return this.childNodes.map((c) => c.textContent).join('');
  }

  set textContent(val: string) {
    if (this.nodeType === 3 || this.nodeType === 8) {
      this.nodeValue = String(val ?? '');
      return;
    }
    for (const child of this.childNodes) {
      child.parentNode = null;
    }
    this.childNodes = [];
    if (val) {
      this.appendChild(new FakeText(String(val), this.ownerDocument));
    }
  }

  appendChild<T extends FakeNode>(child: T): T {
    if (child.parentNode) {
      child.parentNode.removeChild(child);
    }
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  insertBefore<T extends FakeNode>(child: T, ref: FakeNode | null): T {
    if (!ref) return this.appendChild(child);
    if (child.parentNode) {
      child.parentNode.removeChild(child);
    }
    const idx = this.childNodes.indexOf(ref);
    child.parentNode = this;
    if (idx === -1) {
      this.childNodes.push(child);
    } else {
      this.childNodes.splice(idx, 0, child);
    }
    return child;
  }

  removeChild<T extends FakeNode>(child: T): T {
    const idx = this.childNodes.indexOf(child);
    if (idx !== -1) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  addEventListener(): void {}
  removeEventListener(): void {}
}

class FakeText extends FakeNode {
  constructor(text: string, ownerDocument: FakeDocument | null) {
    super(3, '#text', ownerDocument);
    this.nodeValue = text;
  }
}

class FakeComment extends FakeNode {
  constructor(data: string, ownerDocument: FakeDocument | null) {
    super(8, '#comment', ownerDocument);
    this.nodeValue = data;
  }
}

class FakeElement extends FakeNode {
  tagName: string;
  namespaceURI: string;
  attributes = new Map<string, string>();
  style: Record<string, unknown> = {
    setProperty: () => {},
    removeProperty: () => {},
  };
  className = '';
  id = '';
  value = '';
  defaultValue = '';
  checked = false;
  defaultChecked = false;
  disabled = false;
  selected = false;
  type = '';
  name = '';

  constructor(
    tagName: string,
    ownerDocument: FakeDocument,
    namespaceURI = 'http://www.w3.org/1999/xhtml',
  ) {
    super(1, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
    this.namespaceURI = namespaceURI;
  }

  get children(): FakeElement[] {
    return this.childNodes.filter((n): n is FakeElement => n.nodeType === 1);
  }

  get options(): FakeElement[] {
    return this.children.filter((c) => c.tagName === 'OPTION');
  }

  setAttribute(key: string, value: string): void {
    this.attributes.set(key, String(value));
  }

  getAttribute(key: string): string | null {
    return this.attributes.get(key) ?? null;
  }

  removeAttribute(key: string): void {
    this.attributes.delete(key);
  }

  hasAttribute(key: string): boolean {
    return this.attributes.has(key);
  }

  focus(): void {}
  blur(): void {}
}

class FakeDocument extends FakeNode {
  defaultView: Record<string, unknown>;
  body: FakeElement;
  documentElement: FakeElement;
  activeElement: FakeElement | null = null;

  constructor(defaultView: Record<string, unknown>) {
    super(9, '#document', null);
    this.defaultView = defaultView;
    this.documentElement = new FakeElement('html', this);
    this.body = new FakeElement('body', this);
    this.documentElement.appendChild(this.body);
  }

  createElement(tag: string): FakeElement {
    return new FakeElement(tag, this);
  }

  createElementNS(ns: string, tag: string): FakeElement {
    return new FakeElement(tag, this, ns);
  }

  createTextNode(text: string): FakeText {
    return new FakeText(text, this);
  }

  createComment(data: string): FakeComment {
    return new FakeComment(data, this);
  }
}

function installFakeDom(): {
  container: FakeElement;
  dispatchWindowKeyDown: (key: string) => void;
  cleanup: () => void;
} {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevNode = globalThis.Node;
  const prevElement = globalThis.Element;
  const prevHTMLElement = globalThis.HTMLElement;
  const prevActEnv = (globalThis as Record<string, unknown>)
    .IS_REACT_ACT_ENVIRONMENT;

  const windowListeners = new Map<string, Set<(event: unknown) => void>>();

  const fakeWindow: Record<string, unknown> = {
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      let set = windowListeners.get(type);
      if (!set) {
        set = new Set();
        windowListeners.set(type, set);
      }
      set.add(listener);
    },
    removeEventListener: (type: string, listener: (event: unknown) => void) => {
      windowListeners.get(type)?.delete(listener);
    },
    dispatchEvent: (event: { type: string }) => {
      const listeners = windowListeners.get(event.type);
      if (listeners) {
        for (const listener of [...listeners]) {
          listener(event);
        }
      }
      return true;
    },
    setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    Node: FakeNode,
    Element: FakeElement,
    HTMLElement: FakeElement,
    HTMLIFrameElement: class FakeIFrameElement {},
    SVGElement: FakeElement,
    navigator: { userAgent: 'node' },
  };
  const fakeDoc = new FakeDocument(fakeWindow);
  fakeWindow.document = fakeDoc;
  fakeWindow.window = fakeWindow;
  fakeWindow.self = fakeWindow;

  Object.defineProperty(globalThis, 'window', {
    value: fakeWindow,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'document', {
    value: fakeDoc,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'Node', {
    value: FakeNode,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'Element', {
    value: FakeElement,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'HTMLElement', {
    value: FakeElement,
    configurable: true,
    writable: true,
  });
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

  const container = fakeDoc.createElement('div');
  fakeDoc.body.appendChild(container);

  return {
    container,
    dispatchWindowKeyDown: (key: string) => {
      const dispatch = fakeWindow.dispatchEvent as (event: unknown) => boolean;
      dispatch({
        type: 'keydown',
        key,
        target: fakeDoc.body,
        defaultPrevented: false,
        preventDefault: () => {},
      });
    },
    cleanup: () => {
      Object.defineProperty(globalThis, 'window', {
        value: prevWindow,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'document', {
        value: prevDocument,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'Node', {
        value: prevNode,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'Element', {
        value: prevElement,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'HTMLElement', {
        value: prevHTMLElement,
        configurable: true,
        writable: true,
      });
      (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT =
        prevActEnv;
    },
  };
}

const CANVAS_CALLBACK_KEYS = [
  'onSelectToken',
  'onMoveToken',
  'onClickHotspot',
  'onCreateHotspotAt',
  'onToggleTerrainCell',
  'onToggleFogCell',
  'onPatchFogCells',
  'onSendPing',
  'onToggleGrid',
] as const;

const SIDEBAR_CALLBACK_KEYS = [
  'onSelectToken',
  'onPatchToken',
  'onDuplicateToken',
  'onAdjustTokenHp',
  'onAdjustTokenWill',
  'onToggleTokenStatus',
  'onClearTokenStatuses',
  'onUploadTokenAvatar',
  'onLinkTokenToSheet',
  'onOpenLinkedSheet',
  'onDeleteToken',
  'onAddTokenFromPokemon',
  'onAddTokenFromTrainer',
  'onAddGenericToken',
  'onClickHotspot',
  'onAddHotspot',
  'onEditHotspot',
] as const;

function makeLiveMapRoomDoc() {
  const doc = buildFreshRoomDocument({
    roomCode: 'CB-STAB',
    hostId: 'host-1',
    masterUid: 'host-uid',
    trainerName: 'Master',
    trainerRank: 'starter',
    defenseMode: 'videogame',
    patchId: 'patch-1',
    now: 1000,
  });

  doc.players['player-1'] = {
    ...doc.players['host-1']!,
    playerId: 'player-1',
    authUid: 'player-1-uid',
    trainerName: 'Brock',
    role: 'player',
    trainerSheet: {
      ...doc.players['host-1']!.trainerSheet,
      currentHp: 5,
    },
    lastPatchId: 'patch-p1',
  };

  doc.players['player-2'] = {
    ...doc.players['host-1']!,
    playerId: 'player-2',
    authUid: 'player-2-uid',
    trainerName: 'Misty',
    role: 'player',
    trainerSheet: {
      ...doc.players['host-1']!.trainerSheet,
      currentHp: 5,
    },
    lastPatchId: 'patch-p2',
  };

  const mapState = createDefaultRoomMapState(1000);
  const linkedToken: MapToken = {
    id: 'tok-player-1',
    kind: 'trainer',
    affiliation: 'ally',
    name: 'Brock',
    x: 20,
    y: 20,
    size: 1,
    currentHp: 5,
    maxHp: 5,
    movementCells: 3,
    initiative: 3,
    statuses: [],
    ownerPlayerId: 'player-1',
    linkedTrainerPlayerId: 'player-1',
  };
  const unlinkedToken: MapToken = {
    id: 'tok-unlinked',
    kind: 'marker',
    affiliation: 'npc',
    name: 'Guardia',
    x: 60,
    y: 40,
    size: 1,
    currentHp: 4,
    maxHp: 4,
    movementCells: 3,
    initiative: 2,
    statuses: [],
  };
  const hotspot: MapHotspot = {
    id: 'hs-1',
    label: 'Centro Pokémon',
    kind: 'pokecenter',
    x: 50,
    y: 50,
  };

  mapState.maps[0] = {
    ...mapState.maps[0],
    id: 'map-1',
    tokens: [linkedToken, unlinkedToken],
    hotspots: [hotspot],
  };
  mapState.activeMapId = 'map-1';
  mapState.maps.push({
    ...mapState.maps[0],
    id: 'map-2',
    name: 'Grotta',
    tokens: [],
    hotspots: [],
  });
  doc.mapState = mapState;

  return { doc, linkedToken, unlinkedToken, hotspot };
}

function walkElements(
  rootEl: FakeElement,
  visitor: (el: FakeElement) => void,
): void {
  visitor(rootEl);
  for (const child of rootEl.children) {
    walkElements(child, visitor);
  }
}

function findButtonByText(
  rootEl: FakeElement,
  exactText: string,
): FakeElement | null {
  let match: FakeElement | null = null;
  walkElements(rootEl, (el) => {
    if (!match && el.tagName === 'BUTTON' && el.textContent.trim() === exactText) {
      match = el;
    }
  });
  return match;
}

function findToolbarByLabel(
  rootEl: FakeElement,
  ariaLabel: string,
): FakeElement | null {
  let match: FakeElement | null = null;
  walkElements(rootEl, (el) => {
    if (
      !match &&
      el.getAttribute('role') === 'toolbar' &&
      el.getAttribute('aria-label') === ariaLabel
    ) {
      match = el;
    }
  });
  return match;
}

function clickFakeElement(el: FakeElement): void {
  const reactPropsKey = Object.keys(el).find((k) =>
    k.startsWith('__reactProps$'),
  );
  if (!reactPropsKey) {
    throw new Error(`No React props found on <${el.tagName}>`);
  }
  const props = (el as unknown as Record<string, { onClick?: () => void }>)[
    reactPropsKey
  ];
  if (typeof props?.onClick !== 'function') {
    throw new Error(`No onClick handler found on <${el.tagName}>`);
  }
  props.onClick();
}

describe('MapTab callback stability, resolvedById preservation, and MapSidebar memoization', () => {
  let dom: ReturnType<typeof installFakeDom>;
  let root: Root | null = null;
  const origMoveRoomMapToken = useRoomStore.getState().moveRoomMapToken;
  const origSetRoomMapFogEnabled = useRoomStore.getState().setRoomMapFogEnabled;

  beforeEach(() => {
    vi.clearAllMocks();
    captured.canvasRenders = 0;
    captured.sidebarRenders = 0;
    captured.lastCanvasProps = null;
    captured.lastSidebarProps = null;
    captured.lastPopoverProps = null;
    captured.lastMapEditorProps = null;
    captured.lastHotspotEditorProps = null;
    captured.lastInspectorProps = null;
    captured.iconButtonHandlers.clear();

    useGameStore.getState().resetLocalSession();
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      playerId: 'host-1',
      roomDoc: null,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      errorMessage: null,
      moveRoomMapToken: origMoveRoomMapToken,
      setRoomMapFogEnabled: origSetRoomMapFogEnabled,
    });

    dom = installFakeDom();
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    vi.useRealTimers();
    useRoomStore.setState({
      moveRoomMapToken: origMoveRoomMapToken,
      setRoomMapFogEnabled: origSetRoomMapFogEnabled,
    });
    dom.cleanup();
  });

  it('causes 0 MapCanvas and MapSidebar re-renders during transient MapTab UI state changes and keeps all 9 + 17 callback references stable', async () => {
    vi.useFakeTimers();
    const { doc, hotspot, linkedToken } = makeLiveMapRoomDoc();
    const moveSpy = vi.fn(async () => false);

    useRoomStore.setState({
      status: 'connected',
      roomCode: doc.roomCode,
      role: 'master',
      playerId: 'host-1',
      roomDoc: doc,
      isOnline: true,
      moveRoomMapToken: moveSpy,
    });

    await act(async () => {
      root = createRoot(dom.container as unknown as HTMLElement);
      root.render(<MapTab data={MINIMAL_GAME_DATA} />);
    });

    expect(captured.canvasRenders).toBe(1);
    expect(captured.sidebarRenders).toBe(1);

    const initialCanvasCallbacks = Object.fromEntries(
      CANVAS_CALLBACK_KEYS.map((k) => [k, captured.lastCanvasProps![k]]),
    );
    const initialSidebarCallbacks = Object.fromEntries(
      SIDEBAR_CALLBACK_KEYS.map((k) => [k, captured.lastSidebarProps![k]]),
    );

    // 1. Open and close HotspotPopover (activeHotspot state)
    await act(async () => {
      (
        captured.lastCanvasProps!.onClickHotspot as (h: MapHotspot) => void
      )(hotspot);
    });
    expect(
      (captured.lastPopoverProps?.hotspot as MapHotspot | null)?.id,
    ).toBe(hotspot.id);
    await act(async () => {
      (captured.lastPopoverProps!.onClose as () => void)();
    });
    expect(captured.lastPopoverProps?.hotspot).toBeNull();

    // 2. Open and close HotspotEditorModal (hotspotEditorOpen state)
    await act(async () => {
      (
        captured.lastCanvasProps!.onCreateHotspotAt as (
          x: number,
          y: number,
        ) => void
      )(25, 35);
    });
    expect(captured.lastHotspotEditorProps?.open).toBe(true);
    await act(async () => {
      (captured.lastHotspotEditorProps!.onClose as () => void)();
    });
    expect(captured.lastHotspotEditorProps?.open).toBe(false);

    // 3. Open and close MapEditorModal (mapEditorOpen state)
    const openMapEditor = captured.iconButtonHandlers.get('Crea nuova mappa');
    expect(openMapEditor).toBeTypeOf('function');
    await act(async () => {
      openMapEditor!();
    });
    expect(captured.lastMapEditorProps?.open).toBe(true);
    await act(async () => {
      (captured.lastMapEditorProps!.onClose as () => void)();
    });

    // 4. Open and close MasterPlayerInspectorDialog (inspectorState)
    const resolvedById = captured.lastCanvasProps!.resolvedById as Record<
      string,
      ResolvedTokenView
    >;
    await act(async () => {
      (
        captured.lastSidebarProps!.onOpenLinkedSheet as (
          rv: ResolvedTokenView,
        ) => void
      )(resolvedById[linkedToken.id]);
    });
    expect(captured.lastInspectorProps).not.toBeNull();
    await act(async () => {
      (captured.lastInspectorProps!.onClose as () => void)();
    });

    // 5. Trigger showNotice (toast show + 3500ms auto-dismiss)
    await act(async () => {
      (
        captured.lastCanvasProps!.onMoveToken as (
          id: string,
          x: number,
          y: number,
        ) => void
      )(linkedToken.id, 40, 45);
      await Promise.resolve();
    });
    expect(moveSpy).toHaveBeenCalledTimes(1);
    expect(dom.container.textContent).toContain('Impossibile spostare il token.');
    await act(async () => {
      vi.advanceTimersByTime(3500);
    });
    expect(dom.container.textContent).not.toContain(
      'Impossibile spostare il token.',
    );

    // Baseline without callback stabilization: 10 transient UI state transitions
    // (open/close HotspotPopover, HotspotEditorModal, MapEditorModal,
    // MasterPlayerInspectorDialog, plus show/auto-dismiss toast) each re-rendered
    // both MapCanvas and MapSidebar (10 unnecessary re-renders each).
    // Post-fix: 0 re-renders of both memoized panels.
    const baselineTransientReRenders = 10;
    const postTransientCanvasReRenders = captured.canvasRenders - 1;
    const postTransientSidebarReRenders = captured.sidebarRenders - 1;
    console.info(
      `[MapTab perf] Transient UI transitions: MapCanvas re-renders baseline=${baselineTransientReRenders} -> post-fix=${postTransientCanvasReRenders}; MapSidebar re-renders baseline=${baselineTransientReRenders} -> post-fix=${postTransientSidebarReRenders}`,
    );
    expect(postTransientCanvasReRenders).toBe(0);
    expect(postTransientSidebarReRenders).toBe(0);

    // Force a real scene update so both panels re-render once, then verify all 9 + 17 callback identities
    const nextRaw = structuredClone(doc);
    nextRaw.updatedAt = 2000;
    nextRaw.mapState!.maps[0].showGrid = true;
    const reconciled = reconcileRoomDocument(doc, nextRaw)!;

    await act(async () => {
      useRoomStore.setState({ roomDoc: reconciled });
    });

    expect(captured.canvasRenders).toBe(2);
    expect(captured.sidebarRenders).toBe(2);

    for (const key of CANVAS_CALLBACK_KEYS) {
      expect(
        captured.lastCanvasProps![key],
        `MapCanvas.${key} must remain referentially stable`,
      ).toBe(initialCanvasCallbacks[key]);
    }
    for (const key of SIDEBAR_CALLBACK_KEYS) {
      expect(
        captured.lastSidebarProps![key],
        `MapSidebar.${key} must remain referentially stable`,
      ).toBe(initialSidebarCallbacks[key]);
    }
  });

  it('preserves resolvedById reference and causes 0 MapCanvas re-renders on unrelated roomDoc.players edits, while updating on linked player edits', async () => {
    const { doc, linkedToken, unlinkedToken } = makeLiveMapRoomDoc();

    useRoomStore.setState({
      status: 'connected',
      roomCode: doc.roomCode,
      role: 'master',
      playerId: 'host-1',
      roomDoc: doc,
      isOnline: true,
    });

    await act(async () => {
      root = createRoot(dom.container as unknown as HTMLElement);
      root.render(<MapTab data={null} />);
    });

    expect(captured.canvasRenders).toBe(1);
    const initialResolvedById = captured.lastCanvasProps!
      .resolvedById as Record<string, ResolvedTokenView>;

    // Edit unlinked player (player-2 / Misty) in roomDoc.players
    const unlinkedEditRaw = structuredClone(doc);
    unlinkedEditRaw.updatedAt = 2000;
    unlinkedEditRaw.players['player-2']!.trainerName = 'Misty Aggiornata';
    unlinkedEditRaw.players['player-2']!.trainerSheet!.currentHp = 3;
    const docAfterUnlinkedEdit = reconcileRoomDocument(doc, unlinkedEditRaw)!;

    await act(async () => {
      useRoomStore.setState({ roomDoc: docAfterUnlinkedEdit });
    });

    // MapCanvas must not re-render and resolvedById reference must be preserved
    expect(captured.canvasRenders).toBe(1);
    expect(captured.lastCanvasProps!.resolvedById).toBe(initialResolvedById);

    // Edit linked player (player-1 / Brock) whose token IS on activeScene
    const linkedEditRaw = structuredClone(docAfterUnlinkedEdit);
    linkedEditRaw.updatedAt = 3000;
    linkedEditRaw.players['player-1']!.trainerName = 'Brock Capopalestra';
    const docAfterLinkedEdit = reconcileRoomDocument(
      docAfterUnlinkedEdit,
      linkedEditRaw,
    )!;

    await act(async () => {
      useRoomStore.setState({ roomDoc: docAfterLinkedEdit });
    });

    expect(captured.canvasRenders).toBe(2);
    const updatedResolvedById = captured.lastCanvasProps!
      .resolvedById as Record<string, ResolvedTokenView>;
    expect(updatedResolvedById).not.toBe(initialResolvedById);
    expect(updatedResolvedById[linkedToken.id]?.name).toBe('Brock Capopalestra');
    // Unchanged token entry preserves its reference
    expect(updatedResolvedById[unlinkedToken.id]).toBe(
      initialResolvedById[unlinkedToken.id],
    );
  });

  it('reads the latest activeScene inside stable callbacks without stale closures', async () => {
    const { doc } = makeLiveMapRoomDoc();
    const moveSpy = vi.fn(async () => true);

    useRoomStore.setState({
      status: 'connected',
      roomCode: doc.roomCode,
      role: 'master',
      playerId: 'host-1',
      roomDoc: doc,
      isOnline: true,
      moveRoomMapToken: moveSpy,
    });

    await act(async () => {
      root = createRoot(dom.container as unknown as HTMLElement);
      root.render(<MapTab data={null} />);
    });

    const stableOnMoveToken = captured.lastCanvasProps!.onMoveToken as (
      tokenId: string,
      x: number,
      y: number,
    ) => void;

    // Switch activeMapId to map-2
    const nextRaw = structuredClone(doc);
    nextRaw.updatedAt = 2000;
    nextRaw.mapState!.activeMapId = 'map-2';
    const reconciled = reconcileRoomDocument(doc, nextRaw)!;

    await act(async () => {
      useRoomStore.setState({ roomDoc: reconciled });
    });

    // Invoke the original callback reference captured on render 1
    await act(async () => {
      stableOnMoveToken('tok-x', 55, 65);
      await Promise.resolve();
    });

    expect(moveSpy).toHaveBeenCalledWith('map-2', 'tok-x', 55, 65);
  });

  it('memoizes sortedInitiative and visibleHotspots in MapSidebar keyed on [scene, isMaster, fogSet]', () => {
    expect(mapSidebarSource).toMatch(
      /const\s+sortedInitiative\s*=\s*useMemo\(\s*\(\)\s*=>\s*getVisibleSortedInitiativeTokens\(\s*scene,\s*isMaster,\s*fogSet\s*\),\s*\[\s*scene,\s*isMaster,\s*fogSet\s*\],?\s*\)/,
    );
    expect(mapSidebarSource).toMatch(
      /const\s+visibleHotspots\s*=\s*useMemo\(\s*\(\)\s*=>\s*getVisibleMapHotspots\(\s*scene,\s*isMaster,\s*fogSet\s*\),\s*\[\s*scene,\s*isMaster,\s*fogSet\s*\],?\s*\)/,
    );
  });

  it('allows a Master to reselect the fog brush after switching tools or pressing Escape without calling setRoomMapFogEnabled with false', async () => {
    const { doc } = makeLiveMapRoomDoc();
    let currentDoc = doc;
    const setFogEnabledSpy = vi.fn(async (mapId: string, enabled: boolean) => {
      const nextRaw = structuredClone(currentDoc);
      nextRaw.updatedAt = currentDoc.updatedAt + 1000;
      const target = nextRaw.mapState!.maps.find((m) => m.id === mapId);
      if (target) {
        target.fogEnabled = enabled;
      }
      currentDoc = reconcileRoomDocument(currentDoc, nextRaw)!;
      useRoomStore.setState({ roomDoc: currentDoc });
      return true;
    });

    useRoomStore.setState({
      status: 'connected',
      roomCode: doc.roomCode,
      role: 'master',
      playerId: 'host-1',
      roomDoc: currentDoc,
      isOnline: true,
      setRoomMapFogEnabled: setFogEnabledSpy,
    });

    await act(async () => {
      root = createRoot(dom.container as unknown as HTMLElement);
      root.render(<MapTab data={MINIMAL_GAME_DATA} />);
    });

    // Initially fog is disabled: fog brush button and sub-toolbar are hidden
    expect(findButtonByText(dom.container, 'Pennello Nebbia')).toBeNull();
    expect(findToolbarByLabel(dom.container, 'Pennello Nebbia')).toBeNull();

    // Enable fog via Nebbia: Off
    const fogToggleOff = findButtonByText(dom.container, 'Nebbia: Off');
    expect(fogToggleOff).not.toBeNull();
    await act(async () => {
      clickFakeElement(fogToggleOff!);
      await Promise.resolve();
    });

    expect(setFogEnabledSpy).toHaveBeenCalledTimes(1);
    expect(setFogEnabledSpy).toHaveBeenCalledWith('map-1', true);
    expect(captured.lastCanvasProps?.activeTool).toBe('fog');

    const fogBrushBtnAfterEnable = findButtonByText(
      dom.container,
      'Pennello Nebbia',
    );
    expect(fogBrushBtnAfterEnable).not.toBeNull();
    expect(fogBrushBtnAfterEnable?.getAttribute('aria-pressed')).toBe('true');
    expect(findToolbarByLabel(dom.container, 'Pennello Nebbia')).not.toBeNull();

    // Switch to another tool (Righello)
    const rulerBtn = findButtonByText(dom.container, 'Righello');
    expect(rulerBtn).not.toBeNull();
    await act(async () => {
      clickFakeElement(rulerBtn!);
    });

    expect(captured.lastCanvasProps?.activeTool).toBe('ruler');
    expect(findToolbarByLabel(dom.container, 'Pennello Nebbia')).toBeNull();
    const fogBrushBtnAfterSwitch = findButtonByText(
      dom.container,
      'Pennello Nebbia',
    );
    expect(fogBrushBtnAfterSwitch).not.toBeNull();
    expect(fogBrushBtnAfterSwitch?.getAttribute('aria-pressed')).toBe('false');

    // Reselect fog brush without touching Nebbia: On/Off
    await act(async () => {
      clickFakeElement(fogBrushBtnAfterSwitch!);
    });

    expect(captured.lastCanvasProps?.activeTool).toBe('fog');
    expect(
      findButtonByText(dom.container, 'Pennello Nebbia')?.getAttribute(
        'aria-pressed',
      ),
    ).toBe('true');
    expect(findToolbarByLabel(dom.container, 'Pennello Nebbia')).not.toBeNull();
    expect(setFogEnabledSpy).toHaveBeenCalledTimes(1);
    expect(setFogEnabledSpy).not.toHaveBeenCalledWith('map-1', false);

    // Press Escape to reset activeTool to 'select'
    await act(async () => {
      dom.dispatchWindowKeyDown('Escape');
    });

    expect(captured.lastCanvasProps?.activeTool).toBe('select');
    expect(findToolbarByLabel(dom.container, 'Pennello Nebbia')).toBeNull();
    const fogBrushBtnAfterEscape = findButtonByText(
      dom.container,
      'Pennello Nebbia',
    );
    expect(fogBrushBtnAfterEscape).not.toBeNull();
    expect(fogBrushBtnAfterEscape?.getAttribute('aria-pressed')).toBe('false');

    // Reselect fog brush again after Escape
    await act(async () => {
      clickFakeElement(fogBrushBtnAfterEscape!);
    });

    expect(captured.lastCanvasProps?.activeTool).toBe('fog');
    expect(
      findButtonByText(dom.container, 'Pennello Nebbia')?.getAttribute(
        'aria-pressed',
      ),
    ).toBe('true');
    expect(findToolbarByLabel(dom.container, 'Pennello Nebbia')).not.toBeNull();
    expect(setFogEnabledSpy).toHaveBeenCalledTimes(1);
    expect(setFogEnabledSpy).not.toHaveBeenCalledWith('map-1', false);

    // Disabling fog resets activeTool to 'select' and hides both controls
    const fogToggleOn = findButtonByText(dom.container, 'Nebbia: On');
    expect(fogToggleOn).not.toBeNull();
    await act(async () => {
      clickFakeElement(fogToggleOn!);
      await Promise.resolve();
    });

    expect(setFogEnabledSpy).toHaveBeenCalledTimes(2);
    expect(setFogEnabledSpy).toHaveBeenLastCalledWith('map-1', false);
    expect(captured.lastCanvasProps?.activeTool).toBe('select');
    expect(findButtonByText(dom.container, 'Pennello Nebbia')).toBeNull();
    expect(findToolbarByLabel(dom.container, 'Pennello Nebbia')).toBeNull();
  });

  it('keeps the fog brush button hidden for non-Master users and when activeScene.fogEnabled is false', async () => {
    const { doc } = makeLiveMapRoomDoc();
    doc.mapState!.maps[0].fogEnabled = true;
    doc.mapState!.maps[1].fogEnabled = false;

    // 1. Non-Master player in a Live Room with fog enabled on the active scene
    useRoomStore.setState({
      status: 'connected',
      roomCode: doc.roomCode,
      role: 'player',
      playerId: 'player-1',
      roomDoc: doc,
      isOnline: true,
    });

    await act(async () => {
      root = createRoot(dom.container as unknown as HTMLElement);
      root.render(<MapTab data={MINIMAL_GAME_DATA} />);
    });

    expect(findButtonByText(dom.container, 'Pennello Nebbia')).toBeNull();
    expect(findButtonByText(dom.container, 'Nebbia: On')).toBeNull();

    // 2. Master on a fog-enabled scene sees the button, then switching to a fog-disabled scene hides it
    await act(async () => {
      useRoomStore.setState({
        role: 'master',
        playerId: 'host-1',
      });
    });

    expect(findButtonByText(dom.container, 'Pennello Nebbia')).not.toBeNull();

    const nextRaw = structuredClone(doc);
    nextRaw.updatedAt = doc.updatedAt + 1000;
    nextRaw.mapState!.activeMapId = 'map-2';
    const reconciled = reconcileRoomDocument(doc, nextRaw)!;

    await act(async () => {
      useRoomStore.setState({ roomDoc: reconciled });
    });

    expect(findButtonByText(dom.container, 'Pennello Nebbia')).toBeNull();
  });

  it('does not call normalizeRoomMapState when rendering live roomMapState updates, while still normalizing localMapState offline', async () => {
    const { doc } = makeLiveMapRoomDoc();
    const normalizeSpy = vi.mocked(normalizeRoomMapState);

    useRoomStore.setState({
      status: 'connected',
      roomCode: doc.roomCode,
      role: 'master',
      playerId: 'host-1',
      roomDoc: doc,
      isOnline: true,
    });

    normalizeSpy.mockClear();
    await act(async () => {
      root = createRoot(dom.container as unknown as HTMLElement);
      root.render(<MapTab data={MINIMAL_GAME_DATA} />);
    });
    expect(normalizeSpy).not.toHaveBeenCalled();

    // Update live roomMapState -> still 0 calls to normalizeRoomMapState
    const nextRaw = structuredClone(doc);
    nextRaw.updatedAt = doc.updatedAt + 1000;
    nextRaw.mapState!.updatedAt = doc.updatedAt + 1000;
    nextRaw.mapState!.maps[0]!.fogCells = ['0_0'];
    const reconciled = reconcileRoomDocument(doc, nextRaw)!;

    await act(async () => {
      useRoomStore.setState({ roomDoc: reconciled });
    });
    expect(normalizeSpy).not.toHaveBeenCalled();

    // Switch to offline localMapState -> normalizeRoomMapState IS called
    await act(async () => {
      useGameStore.setState({ mapState: createDefaultRoomMapState(3000) });
      useRoomStore.setState({
        status: 'disconnected',
        roomCode: null,
        role: null,
        roomDoc: null,
      });
    });
    expect(normalizeSpy).toHaveBeenCalled();
  });

  it('resets activeTool from fog to select when switching to a fog-disabled scene and does not resurrect fog when returning', async () => {
    const { doc } = makeLiveMapRoomDoc();
    doc.mapState!.maps[0].fogEnabled = true;
    doc.mapState!.maps[1].fogEnabled = false;

    useRoomStore.setState({
      status: 'connected',
      roomCode: doc.roomCode,
      role: 'master',
      playerId: 'host-1',
      roomDoc: doc,
      isOnline: true,
    });

    await act(async () => {
      root = createRoot(dom.container as unknown as HTMLElement);
      root.render(<MapTab data={MINIMAL_GAME_DATA} />);
    });

    // Activate Pennello Nebbia on fog-enabled scene (map-1)
    const fogBrushBtn = findButtonByText(dom.container, 'Pennello Nebbia');
    expect(fogBrushBtn).not.toBeNull();
    await act(async () => {
      clickFakeElement(fogBrushBtn!);
    });
    expect(captured.lastCanvasProps?.activeTool).toBe('fog');
    expect(findToolbarByLabel(dom.container, 'Pennello Nebbia')).not.toBeNull();

    // Switch to fog-disabled scene (map-2)
    const toUnfoggedRaw = structuredClone(doc);
    toUnfoggedRaw.updatedAt = doc.updatedAt + 1000;
    toUnfoggedRaw.mapState!.activeMapId = 'map-2';
    const docOnUnfogged = reconcileRoomDocument(doc, toUnfoggedRaw)!;

    await act(async () => {
      useRoomStore.setState({ roomDoc: docOnUnfogged });
    });

    expect(captured.lastCanvasProps?.activeTool).toBe('select');
    expect(findButtonByText(dom.container, 'Pennello Nebbia')).toBeNull();
    expect(findToolbarByLabel(dom.container, 'Pennello Nebbia')).toBeNull();

    // Switch back to fog-enabled scene (map-1): stale fog tool must not resurrect
    const backToFoggedRaw = structuredClone(docOnUnfogged);
    backToFoggedRaw.updatedAt = docOnUnfogged.updatedAt + 1000;
    backToFoggedRaw.mapState!.activeMapId = 'map-1';
    const docBackOnFogged = reconcileRoomDocument(docOnUnfogged, backToFoggedRaw)!;

    await act(async () => {
      useRoomStore.setState({ roomDoc: docBackOnFogged });
    });

    expect(captured.lastCanvasProps?.activeTool).toBe('select');
    expect(findToolbarByLabel(dom.container, 'Pennello Nebbia')).toBeNull();
    expect(
      findButtonByText(dom.container, 'Pennello Nebbia')?.getAttribute(
        'aria-pressed',
      ),
    ).toBe('false');
  });

  it('resets Master-only tools to select when switching from Master to Player while preserving shared tools', async () => {
    const { doc } = makeLiveMapRoomDoc();
    doc.mapState!.maps[0].fogEnabled = true;

    useRoomStore.setState({
      status: 'connected',
      roomCode: doc.roomCode,
      role: 'master',
      playerId: 'host-1',
      roomDoc: doc,
      isOnline: true,
    });

    await act(async () => {
      root = createRoot(dom.container as unknown as HTMLElement);
      root.render(<MapTab data={MINIMAL_GAME_DATA} />);
    });

    // 1. Activate Master-only 'terrain' tool, then switch to Player
    const terrainHandler = captured.iconButtonHandlers.get('Terreno');
    expect(terrainHandler).toBeTypeOf('function');
    await act(async () => {
      terrainHandler!();
    });
    expect(captured.lastCanvasProps?.activeTool).toBe('terrain');
    expect(findToolbarByLabel(dom.container, 'Pennello Terreno')).not.toBeNull();

    await act(async () => {
      useRoomStore.setState({ role: 'player', playerId: 'player-1' });
    });
    expect(captured.lastCanvasProps?.activeTool).toBe('select');
    expect(findToolbarByLabel(dom.container, 'Pennello Terreno')).toBeNull();

    // Switching back to Master must not restore stale 'terrain' tool
    await act(async () => {
      useRoomStore.setState({ role: 'master', playerId: 'host-1' });
    });
    expect(captured.lastCanvasProps?.activeTool).toBe('select');
    expect(findToolbarByLabel(dom.container, 'Pennello Terreno')).toBeNull();

    // 2. Activate Master-only 'hotspot' tool, then switch to Player
    const hotspotHandler = captured.iconButtonHandlers.get('+ Punto');
    expect(hotspotHandler).toBeTypeOf('function');
    await act(async () => {
      hotspotHandler!();
    });
    expect(captured.lastCanvasProps?.activeTool).toBe('hotspot');

    await act(async () => {
      useRoomStore.setState({ role: 'player', playerId: 'player-1' });
    });
    expect(captured.lastCanvasProps?.activeTool).toBe('select');

    // 3. Shared tool ('ruler') is preserved across Master -> Player switch
    await act(async () => {
      useRoomStore.setState({ role: 'master', playerId: 'host-1' });
    });
    const rulerBtn = findButtonByText(dom.container, 'Righello');
    expect(rulerBtn).not.toBeNull();
    await act(async () => {
      clickFakeElement(rulerBtn!);
    });
    expect(captured.lastCanvasProps?.activeTool).toBe('ruler');

    await act(async () => {
      useRoomStore.setState({ role: 'player', playerId: 'player-1' });
    });
    expect(captured.lastCanvasProps?.activeTool).toBe('ruler');
  });
});
