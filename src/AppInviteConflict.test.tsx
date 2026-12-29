import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetLanguageStoreForTests, setLanguage } from './i18n';
import { useGameStore } from './store/useGameStore';
import { useRoomStore } from './store/useRoomStore';

vi.mock('./hooks/useGameData', () => ({
  useGameData: () => ({
    data: null,
    loading: false,
    error: null,
    reload: vi.fn(),
  }),
}));

vi.mock('./components/Navbar', () => ({
  Navbar: () => createElement('nav', { 'data-testid': 'mock-navbar' }),
}));

vi.mock('./components/WelcomeRoleScreen', () => ({
  WelcomeRoleScreen: () =>
    createElement('div', { 'data-testid': 'mock-welcome' }),
}));

vi.mock('./components/ThemeSwitch', () => ({
  ThemeSwitch: () =>
    createElement('div', { 'data-testid': 'mock-theme-switch' }),
}));

import { App } from './App';

// ---------------------------------------------------------------------------
// Minimal pure-Node DOM harness for React 19 createRoot tests
// ---------------------------------------------------------------------------

class MinimalNode {
  nodeType: number;
  nodeName: string;
  nodeValue: string | null = null;
  parentNode: MinimalNode | null = null;
  childNodes: MinimalNode[] = [];
  ownerDocument: MinimalDocument | null;

  constructor(
    nodeType: number,
    nodeName: string,
    ownerDocument: MinimalDocument | null,
  ) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.ownerDocument = ownerDocument;
  }

  get firstChild(): MinimalNode | null {
    return this.childNodes[0] ?? null;
  }

  get lastChild(): MinimalNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }

  get nextSibling(): MinimalNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
  }

  get textContent(): string {
    if (this.nodeType === 3) return this.nodeValue ?? '';
    return this.childNodes.map((c) => c.textContent).join('');
  }

  set textContent(val: string) {
    for (const c of this.childNodes) c.parentNode = null;
    this.childNodes = [];
    if (val !== '' && this.ownerDocument) {
      this.appendChild(this.ownerDocument.createTextNode(val));
    }
  }

  appendChild(child: MinimalNode): MinimalNode {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  insertBefore(child: MinimalNode, before: MinimalNode | null): MinimalNode {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    if (!before) {
      this.childNodes.push(child);
      return child;
    }
    const idx = this.childNodes.indexOf(before);
    if (idx === -1) this.childNodes.push(child);
    else this.childNodes.splice(idx, 0, child);
    return child;
  }

  removeChild(child: MinimalNode): MinimalNode {
    const idx = this.childNodes.indexOf(child);
    if (idx !== -1) this.childNodes.splice(idx, 1);
    child.parentNode = null;
    return child;
  }

  addEventListener(): void {}
  removeEventListener(): void {}
}

class MinimalElement extends MinimalNode {
  tagName: string;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  style: Record<string, unknown> = {};
  attributesMap = new Map<string, string>();
  disabled = false;
  checked = false;
  value = '';
  type = '';
  options: MinimalElement[] = [];

  constructor(tagName: string, ownerDocument: MinimalDocument) {
    super(1, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
  }

  setAttribute(name: string, value: string): void {
    this.attributesMap.set(name, String(value));
    if (name === 'disabled') this.disabled = true;
    if (name === 'type') this.type = String(value);
  }

  removeAttribute(name: string): void {
    this.attributesMap.delete(name);
    if (name === 'disabled') this.disabled = false;
  }

  getAttribute(name: string): string | null {
    return this.attributesMap.get(name) ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attributesMap.has(name);
  }

  focus(): void {}
}

class MinimalDocument extends MinimalNode {
  defaultView: Record<string, unknown> | null = null;
  activeElement: unknown = null;
  visibilityState = 'visible';
  body: MinimalElement;
  documentElement: MinimalElement;

  constructor() {
    super(9, '#document', null);
    this.documentElement = new MinimalElement('html', this);
    this.body = new MinimalElement('body', this);
  }

  createElement(tag: string): MinimalElement {
    return new MinimalElement(tag, this);
  }

  createElementNS(_ns: string, tag: string): MinimalElement {
    return new MinimalElement(tag, this);
  }

  createTextNode(text: string): MinimalNode {
    const node = new MinimalNode(3, '#text', this);
    node.nodeValue = text;
    return node;
  }

  createComment(text: string): MinimalNode {
    const node = new MinimalNode(8, '#comment', this);
    node.nodeValue = text;
    return node;
  }
}

function collectElements(
  root: MinimalNode,
  predicate: (el: MinimalElement) => boolean,
  out: MinimalElement[] = [],
): MinimalElement[] {
  if (root instanceof MinimalElement && predicate(root)) {
    out.push(root);
  }
  for (const child of root.childNodes) {
    collectElements(child, predicate, out);
  }
  return out;
}

function clickElement(el: MinimalElement): void {
  const propsKey = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
  if (!propsKey) {
    throw new Error(`No React props attached to <${el.tagName.toLowerCase()}>`);
  }
  const props = (el as unknown as Record<string, unknown>)[propsKey] as
    | { onClick?: () => void }
    | undefined;
  if (typeof props?.onClick !== 'function') {
    throw new Error(`No onClick handler on <${el.tagName.toLowerCase()}>`);
  }
  act(() => {
    props.onClick?.();
  });
}

interface MountedHarness {
  container: MinimalElement;
  replaceState: ReturnType<typeof vi.fn>;
  render: (node: ReactNode) => void;
  unmount: () => void;
}

function mountAppHarness(
  url: string,
  lang: 'it' | 'en' = 'it',
): MountedHarness {
  resetLanguageStoreForTests();
  setLanguage(lang);

  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevAct = (globalThis as Record<string, unknown>)
    .IS_REACT_ACT_ENVIRONMENT;

  const parsed = new URL(url);
  const replaceState = vi.fn();
  const doc = new MinimalDocument();
  const fakeWindow: Record<string, unknown> = {
    document: doc,
    location: {
      href: parsed.href,
      pathname: parsed.pathname,
      search: parsed.search,
      hash: parsed.hash,
      reload: vi.fn(),
    },
    history: {
      state: null,
      replaceState,
    },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener: () => {},
    removeEventListener: () => {},
    Node: MinimalNode,
    Element: MinimalElement,
    HTMLElement: MinimalElement,
    HTMLIFrameElement: class MinimalIFrameElement {},
    SVGElement: MinimalElement,
    navigator: { userAgent: 'node' },
    matchMedia: () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  };
  fakeWindow.window = fakeWindow;
  fakeWindow.self = fakeWindow;
  doc.defaultView = fakeWindow;

  (globalThis as Record<string, unknown>).window = fakeWindow;
  (globalThis as Record<string, unknown>).document = doc;
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

  const container = doc.createElement('div');
  doc.body.appendChild(container);
  let root: Root | null = createRoot(container as unknown as Element);

  return {
    container,
    replaceState,
    render(node: ReactNode) {
      act(() => {
        root?.render(node);
      });
    },
    unmount() {
      act(() => {
        root?.unmount();
      });
      root = null;
      (globalThis as Record<string, unknown>).window = prevWindow;
      (globalThis as Record<string, unknown>).document = prevDocument;
      (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT =
        prevAct;
    },
  };
}

function getConflictBanners(container: MinimalElement): MinimalElement[] {
  return collectElements(
    container,
    (el) =>
      el.tagName === 'OUTPUT' &&
      (el.textContent.includes('Sei già nella stanza') ||
        el.textContent.includes('You are already in room')),
  );
}

describe('AppShell invite conflict fallback and promotion', () => {
  const originalReconnect = useRoomStore.getState().reconnectSavedRoom;
  let harness: MountedHarness | null = null;

  beforeEach(() => {
    useGameStore.getState().resetToDefaults();
    useGameStore.setState({
      uiRole: 'player',
      pendingInviteRoomCode: null,
      roomDialogOpen: false,
      roomDialogIntent: null,
    });
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      savedRoomCode: null,
      savedRole: null,
      savedRoomTrainerName: null,
      roomDoc: null,
      hasHydratedRemoteSelf: false,
      hostAuthMismatch: false,
      errorMessage: null,
      pendingNameConflict: null,
      reconnectSavedRoom: vi.fn(async () => {}),
    });
  });

  afterEach(() => {
    harness?.unmount();
    harness = null;
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      savedRoomCode: null,
      savedRole: null,
      savedRoomTrainerName: null,
      roomDoc: null,
      reconnectSavedRoom: originalReconnect,
    });
    useGameStore.getState().resetToDefaults();
    resetLanguageStoreForTests();
  });

  it('displays savedRoomCode fallback in Italian on cold load before reconnect completes', () => {
    useRoomStore.setState({
      roomCode: null,
      savedRoomCode: 'OLD999',
    });

    harness = mountAppHarness('https://example.test/?room=NEW123', 'it');
    harness.render(createElement(App));

    expect(harness.replaceState).toHaveBeenCalledWith(null, '', '/');
    const banners = getConflictBanners(harness.container);
    expect(banners).toHaveLength(1);
    expect(banners[0]?.textContent).toContain(
      'Sei già nella stanza OLD999. Esci prima dalla stanza attiva per unirti a NEW123.',
    );
    expect(useGameStore.getState().pendingInviteRoomCode).toBeNull();
  });

  it('displays savedRoomCode fallback in English on cold load and keeps it on transient reconnect failure', () => {
    useRoomStore.setState({
      roomCode: null,
      savedRoomCode: 'OLD999',
      reconnectSavedRoom: vi.fn(async () => {
        useRoomStore.setState({
          status: 'error',
          roomCode: null,
          savedRoomCode: 'OLD999',
        });
      }),
    });

    harness = mountAppHarness('https://example.test/?room=NEW123', 'en');
    harness.render(createElement(App));

    const banners = getConflictBanners(harness.container);
    expect(banners).toHaveLength(1);
    expect(banners[0]?.textContent).toContain(
      'You are already in room OLD999. Leave it first to join NEW123.',
    );
    expect(useGameStore.getState().pendingInviteRoomCode).toBeNull();
  });

  it('clears the banner and promotes inviteConflictCode after leaveRoom() when uiRole is set', async () => {
    useRoomStore.setState({
      roomCode: null,
      savedRoomCode: 'OLD999',
    });

    harness = mountAppHarness('https://example.test/?room=NEW123', 'it');
    harness.render(createElement(App));
    expect(getConflictBanners(harness.container)).toHaveLength(1);

    await act(async () => {
      await useRoomStore.getState().leaveRoom();
    });

    expect(getConflictBanners(harness.container)).toHaveLength(0);
    const gameState = useGameStore.getState();
    expect(gameState.pendingInviteRoomCode).toBe('NEW123');
    expect(gameState.roomDialogIntent).toBe('join');
    expect(gameState.roomDialogOpen).toBe(true);
  });

  it('promotes inviteConflictCode without opening the dialog when uiRole is null', async () => {
    useGameStore.setState({ uiRole: null });
    useRoomStore.setState({
      roomCode: null,
      savedRoomCode: 'OLD999',
    });

    harness = mountAppHarness('https://example.test/?room=NEW123', 'en');
    harness.render(createElement(App));
    expect(getConflictBanners(harness.container)).toHaveLength(1);

    await act(async () => {
      await useRoomStore.getState().leaveRoom();
    });

    expect(getConflictBanners(harness.container)).toHaveLength(0);
    const gameState = useGameStore.getState();
    expect(gameState.pendingInviteRoomCode).toBe('NEW123');
    expect(gameState.roomDialogOpen).toBe(false);
    expect(gameState.roomDialogIntent).toBeNull();
  });

  it('promotes inviteConflictCode after deleted-room reconnect cleanup resets both codes to null', async () => {
    let finishDeletedRoomCleanup: (() => void) | null = null;
    useRoomStore.setState({
      roomCode: null,
      savedRoomCode: 'OLD999',
      reconnectSavedRoom: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finishDeletedRoomCleanup = () => {
              useRoomStore.setState({
                status: 'disconnected',
                roomCode: null,
                savedRoomCode: null,
                savedRole: null,
              });
              resolve();
            };
          }),
      ),
    });

    harness = mountAppHarness('https://example.test/?room=NEW123', 'it');
    harness.render(createElement(App));

    // Before cleanup completes, banner shows persisted room fallback
    expect(getConflictBanners(harness.container)[0]?.textContent).toContain(
      'OLD999',
    );

    await act(async () => {
      finishDeletedRoomCleanup?.();
    });

    expect(getConflictBanners(harness.container)).toHaveLength(0);
    const gameState = useGameStore.getState();
    expect(gameState.pendingInviteRoomCode).toBe('NEW123');
    expect(gameState.roomDialogIntent).toBe('join');
    expect(gameState.roomDialogOpen).toBe(true);
  });

  it('clears inviteConflictCode without reopening dialog when activeRoomCode matches the invited room', () => {
    useRoomStore.setState({
      roomCode: null,
      savedRoomCode: 'OLD999',
    });

    harness = mountAppHarness('https://example.test/?room=NEW123', 'it');
    harness.render(createElement(App));
    expect(getConflictBanners(harness.container)).toHaveLength(1);

    act(() => {
      useRoomStore.setState({
        roomCode: 'new123',
        savedRoomCode: 'new123',
        status: 'connected',
      });
    });

    expect(getConflictBanners(harness.container)).toHaveLength(0);
    const gameState = useGameStore.getState();
    expect(gameState.pendingInviteRoomCode).toBeNull();
    expect(gameState.roomDialogOpen).toBe(false);
    expect(gameState.roomDialogIntent).toBeNull();
  });

  it('does not promote or open the join dialog after manual banner dismissal', async () => {
    useRoomStore.setState({
      roomCode: null,
      savedRoomCode: 'OLD999',
    });

    harness = mountAppHarness('https://example.test/?room=NEW123', 'it');
    harness.render(createElement(App));

    const banner = getConflictBanners(harness.container)[0];
    expect(banner).toBeDefined();
    const closeButton = banner
      ? collectElements(
          banner,
          (el) => el.tagName === 'BUTTON' && el.getAttribute('aria-label') === 'Chiudi',
        )[0]
      : undefined;
    expect(closeButton).toBeDefined();

    clickElement(closeButton!);
    expect(getConflictBanners(harness.container)).toHaveLength(0);

    await act(async () => {
      await useRoomStore.getState().leaveRoom();
    });

    const gameState = useGameStore.getState();
    expect(gameState.pendingInviteRoomCode).toBeNull();
    expect(gameState.roomDialogOpen).toBe(false);
    expect(gameState.roomDialogIntent).toBeNull();
  });
});
