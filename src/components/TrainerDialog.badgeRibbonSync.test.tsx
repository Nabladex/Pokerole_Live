import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setLanguage,
  translate,
} from '../i18n';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import { TrainerDialog } from './TrainerDialog';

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
  open = false;
  value = '';
  defaultValue = '';
  type = '';
  selected = false;
  checked = false;

  get options(): MinimalElement[] {
    return this.childNodes.filter(
      (child): child is MinimalElement =>
        child instanceof MinimalElement && child.tagName === 'OPTION',
    );
  }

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

  showModal(): void {
    this.open = true;
  }

  close(): void {
    this.open = false;
  }

  focus(): void {}
}

class MinimalDocument extends MinimalNode {
  defaultView: Record<string, unknown> | null = null;
  activeElement: unknown = null;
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

interface MountedDom {
  container: MinimalElement;
  render: (node: ReactNode) => void;
  unmount: () => void;
}

function createDomHarness(): MountedDom {
  resetLanguageStoreForTests();
  setLanguage('it');
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevAct = (globalThis as Record<string, unknown>)
    .IS_REACT_ACT_ENVIRONMENT;

  const doc = new MinimalDocument();
  const fakeWindow: Record<string, unknown> = {
    document: doc,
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
      (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = prevAct;
      resetLanguageStoreForTests();
    },
  };
}

function findAllElements(
  root: MinimalNode,
  predicate: (el: MinimalElement) => boolean,
): MinimalElement[] {
  const out: MinimalElement[] = [];
  const walk = (node: MinimalNode) => {
    if (node instanceof MinimalElement && predicate(node)) {
      out.push(node);
    }
    for (const child of node.childNodes) {
      walk(child);
    }
  };
  walk(root);
  return out;
}

function getReactProps(el: MinimalElement): Record<string, unknown> {
  const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
  if (!key) return {};
  return (
    ((el as unknown as Record<string, unknown>)[key] as Record<
      string,
      unknown
    >) ?? {}
  );
}

function clickElement(el: MinimalElement): void {
  const onClick = getReactProps(el).onClick as (() => unknown) | undefined;
  expect(onClick, `expected onClick handler on <${el.tagName}>`).toBeTypeOf(
    'function',
  );
  act(() => {
    onClick?.();
  });
}

async function clickElementAsync(el: MinimalElement): Promise<void> {
  const onClick = getReactProps(el).onClick as
    | (() => unknown | Promise<unknown>)
    | undefined;
  expect(onClick, `expected onClick handler on <${el.tagName}>`).toBeTypeOf(
    'function',
  );
  await act(async () => {
    await onClick?.();
  });
}

function changeInputValue(el: MinimalElement, value: string): void {
  const onChange = getReactProps(el).onChange as
    | ((event: { target: { value: string } }) => void)
    | undefined;
  expect(onChange, `expected onChange handler on <${el.tagName}>`).toBeTypeOf(
    'function',
  );
  el.value = value;
  act(() => {
    onChange?.({ target: { value } });
  });
}

function openMilestonesTab(container: MinimalElement): void {
  const tabs = findAllElements(
    container,
    (el) => el.tagName === 'BUTTON' && el.getAttribute('role') === 'tab',
  );
  const milestonesTab = tabs[2];
  expect(milestonesTab, 'expected milestones tab button').toBeDefined();
  if (milestonesTab) {
    clickElement(milestonesTab);
  }
}

function findInputByAriaLabel(
  container: MinimalElement,
  ariaLabel: string,
): MinimalElement {
  const matches = findAllElements(
    container,
    (el) => el.tagName === 'INPUT' && el.getAttribute('aria-label') === ariaLabel,
  );
  const input = matches[0];
  expect(input, `expected input with aria-label "${ariaLabel}"`).toBeDefined();
  return input!;
}

function findSiblingButton(input: MinimalElement): MinimalElement {
  const parent = input.parentNode;
  expect(parent, 'expected input parent node').toBeTruthy();
  const buttons = findAllElements(
    parent!,
    (el) => el.tagName === 'BUTTON',
  );
  const button = buttons[0];
  expect(button, 'expected add button next to input').toBeDefined();
  return button!;
}

const initialGameState = useGameStore.getState();
const initialRoomState = useRoomStore.getState();

let activeDom: MountedDom | null = null;

beforeEach(() => {
  useGameStore.setState(initialGameState, true);
  useRoomStore.setState(initialRoomState, true);
});

afterEach(() => {
  activeDom?.unmount();
  activeDom = null;
  useGameStore.setState(initialGameState, true);
  useRoomStore.setState(initialRoomState, true);
  resetLanguageStoreForTests();
  resetEnMessagesForTests();
  vi.restoreAllMocks();
});

describe('TrainerDialog live room badge and ribbon sync', () => {
  it('routes live room player badge additions through awardLocalBadge and renders immediately without waiting for roomDoc', async () => {
    const awardRoomPlayerBadge = vi.fn<
      (
        targetPlayerId: string,
        badgeName: string,
      ) => Promise<{ ok: boolean; added: boolean; totalBadges: number }>
    >(async () => ({ ok: false, added: false, totalBadges: 0 }));

    useGameStore.setState({
      ...initialGameState,
      uiRole: 'player',
      trainer: {
        ...initialGameState.trainer,
        name: 'Red',
        badges: 0,
        badgeList: [],
        ribbons: [],
      },
    });
    useRoomStore.setState({
      ...initialRoomState,
      roomCode: 'LIVE-ROOM-1',
      status: 'connected',
      role: 'player',
      playerId: 'player-1',
      awardRoomPlayerBadge,
      roomDoc: {
        players: {
          'player-1': {
            badges: 0,
            badgeList: [],
            ribbons: [],
          },
        },
      } as never,
    });

    activeDom = createDomHarness();
    activeDom.render(<TrainerDialog open={true} onClose={vi.fn()} />);
    openMilestonesTab(activeDom.container);

    const badgeInput = findInputByAriaLabel(
      activeDom.container,
      translate('trainer.newBadgeAria', undefined, 'it'),
    );
    changeInputValue(badgeInput, 'Medaglia Sasso');
    await clickElementAsync(findSiblingButton(badgeInput));

    expect(awardRoomPlayerBadge).not.toHaveBeenCalled();
    expect(useGameStore.getState().trainer.badges).toBe(1);
    expect(useGameStore.getState().trainer.badgeList?.map((b) => b.name)).toEqual([
      'Medaglia Sasso',
    ]);
    // roomDoc is still stale (0 badges), yet the UI reflects rawTrainer immediately
    expect(activeDom.container.textContent).toContain('Medaglia Sasso');
    expect(badgeInput.value).toBe('');
  });

  it('routes live room player ribbon additions through awardLocalRibbon and renders immediately without waiting for roomDoc', async () => {
    const awardRoomPlayerRibbon = vi.fn<
      (
        targetPlayerId: string,
        ribbonName: string,
      ) => Promise<{ ok: boolean; added: boolean; totalRibbons: number }>
    >(async () => ({ ok: false, added: false, totalRibbons: 0 }));

    useGameStore.setState({
      ...initialGameState,
      uiRole: 'player',
      trainer: {
        ...initialGameState.trainer,
        name: 'May',
        badges: 0,
        badgeList: [],
        ribbons: [],
      },
    });
    useRoomStore.setState({
      ...initialRoomState,
      roomCode: 'LIVE-ROOM-2',
      status: 'connected',
      role: 'player',
      playerId: 'player-2',
      awardRoomPlayerRibbon,
      roomDoc: {
        players: {
          'player-2': {
            badges: 0,
            badgeList: [],
            ribbons: [],
          },
        },
      } as never,
    });

    activeDom = createDomHarness();
    activeDom.render(<TrainerDialog open={true} onClose={vi.fn()} />);
    openMilestonesTab(activeDom.container);

    const ribbonInput = findInputByAriaLabel(
      activeDom.container,
      translate('trainer.newRibbonAria', undefined, 'it'),
    );
    changeInputValue(ribbonInput, 'Fiocco Bellezza');
    await clickElementAsync(findSiblingButton(ribbonInput));

    expect(awardRoomPlayerRibbon).not.toHaveBeenCalled();
    expect(useGameStore.getState().trainer.ribbons).toEqual([
      'Fiocco Bellezza',
    ]);
    // roomDoc is still stale (empty ribbons), yet the UI reflects rawTrainer immediately
    expect(activeDom.container.textContent).toContain('Fiocco Bellezza');
    expect(ribbonInput.value).toBe('');
  });

  it('preserves consecutive player badge edits and removals while roomDoc snapshot is stale during debounce or reconnect', async () => {
    useGameStore.setState({
      ...initialGameState,
      uiRole: 'player',
      trainer: {
        ...initialGameState.trainer,
        badges: 1,
        badgeList: [
          {
            id: 'badge-1',
            name: 'Medaglia Sasso',
          },
        ],
        ribbons: ['Fiocco Classe'],
      },
    });
    useRoomStore.setState({
      ...initialRoomState,
      roomCode: 'LIVE-ROOM-3',
      status: 'reconnecting',
      role: 'player',
      playerId: 'player-3',
      roomDoc: {
        players: {
          'player-3': {
            badges: 0,
            badgeList: [],
            ribbons: [],
          },
        },
      } as never,
    });

    activeDom = createDomHarness();
    activeDom.render(<TrainerDialog open={true} onClose={vi.fn()} />);
    openMilestonesTab(activeDom.container);

    expect(activeDom.container.textContent).toContain('Medaglia Sasso');
    expect(activeDom.container.textContent).toContain('Fiocco Classe');

    const badgeInput = findInputByAriaLabel(
      activeDom.container,
      translate('trainer.newBadgeAria', undefined, 'it'),
    );
    changeInputValue(badgeInput, 'Medaglia Cascata');
    await clickElementAsync(findSiblingButton(badgeInput));

    expect(useGameStore.getState().trainer.badges).toBe(2);
    expect(
      useGameStore.getState().trainer.badgeList?.map((b) => b.name),
    ).toEqual(['Medaglia Sasso', 'Medaglia Cascata']);
    expect(activeDom.container.textContent).toContain('Medaglia Cascata');

    const removeFirstBadgeBtn = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.getAttribute('aria-label') ===
          translate('trainer.removeItemAria', { name: 'Medaglia Sasso' }, 'it'),
    )[0];
    expect(removeFirstBadgeBtn).toBeDefined();
    clickElement(removeFirstBadgeBtn!);

    expect(useGameStore.getState().trainer.badges).toBe(1);
    expect(
      useGameStore.getState().trainer.badgeList?.map((b) => b.name),
    ).toEqual(['Medaglia Cascata']);
    expect(activeDom.container.textContent).not.toContain('Medaglia Sasso');
    expect(activeDom.container.textContent).toContain('Medaglia Cascata');
  });

  it('keeps live room master badge and ribbon additions on the room transaction path', async () => {
    const awardRoomPlayerBadge = vi.fn<
      (
        targetPlayerId: string,
        badgeName: string,
      ) => Promise<{ ok: boolean; added: boolean; totalBadges: number }>
    >(async () => ({ ok: true, added: true, totalBadges: 1 }));
    const awardRoomPlayerRibbon = vi.fn<
      (
        targetPlayerId: string,
        ribbonName: string,
      ) => Promise<{ ok: boolean; added: boolean; totalRibbons: number }>
    >(async () => ({ ok: false, added: false, totalRibbons: 0 }));

    const awardLocalBadge = vi.fn<
      (badgeName: string) => { added: boolean; totalBadges: number }
    >(() => ({ added: true, totalBadges: 1 }));
    const awardLocalRibbon = vi.fn<
      (ribbonName: string) => { added: boolean; totalRibbons: number }
    >(() => ({ added: true, totalRibbons: 1 }));

    useGameStore.setState({
      ...initialGameState,
      uiRole: 'master',
      awardLocalBadge,
      awardLocalRibbon,
    });
    useRoomStore.setState({
      ...initialRoomState,
      roomCode: 'MASTER-ROOM',
      status: 'connected',
      role: 'master',
      playerId: 'master-1',
      awardRoomPlayerBadge,
      awardRoomPlayerRibbon,
      roomDoc: {
        players: {
          'master-1': {
            badges: 0,
            badgeList: [],
            ribbons: [],
          },
        },
      } as never,
    });

    activeDom = createDomHarness();
    activeDom.render(<TrainerDialog open={true} onClose={vi.fn()} />);
    openMilestonesTab(activeDom.container);

    const badgeInput = findInputByAriaLabel(
      activeDom.container,
      translate('trainer.newBadgeAria', undefined, 'it'),
    );
    changeInputValue(badgeInput, 'Medaglia Tuono');
    await clickElementAsync(findSiblingButton(badgeInput));

    expect(awardRoomPlayerBadge).toHaveBeenCalledWith(
      'master-1',
      'Medaglia Tuono',
    );
    expect(awardLocalBadge).not.toHaveBeenCalled();
    expect(badgeInput.value).toBe('');

    const ribbonInput = findInputByAriaLabel(
      activeDom.container,
      translate('trainer.newRibbonAria', undefined, 'it'),
    );
    changeInputValue(ribbonInput, 'Fiocco Grinta');
    await clickElementAsync(findSiblingButton(ribbonInput));

    expect(awardRoomPlayerRibbon).toHaveBeenCalledWith(
      'master-1',
      'Fiocco Grinta',
    );
    expect(awardLocalRibbon).not.toHaveBeenCalled();
    // Failed transaction keeps the draft so the master can retry
    expect(ribbonInput.value).toBe('Fiocco Grinta');
  });

  it('continues to use awardLocalBadge and awardLocalRibbon when offline', async () => {
    const awardRoomPlayerBadge = vi.fn<
      (
        targetPlayerId: string,
        badgeName: string,
      ) => Promise<{ ok: boolean; added: boolean; totalBadges: number }>
    >(async () => ({ ok: true, added: true, totalBadges: 1 }));
    const awardRoomPlayerRibbon = vi.fn<
      (
        targetPlayerId: string,
        ribbonName: string,
      ) => Promise<{ ok: boolean; added: boolean; totalRibbons: number }>
    >(async () => ({ ok: true, added: true, totalRibbons: 1 }));

    useGameStore.setState({
      ...initialGameState,
      uiRole: 'master',
      trainer: {
        ...initialGameState.trainer,
        badges: 0,
        badgeList: [],
        ribbons: [],
      },
    });
    useRoomStore.setState({
      ...initialRoomState,
      roomCode: null,
      status: 'disconnected',
      role: null,
      roomDoc: null,
      awardRoomPlayerBadge,
      awardRoomPlayerRibbon,
    });

    activeDom = createDomHarness();
    activeDom.render(<TrainerDialog open={true} onClose={vi.fn()} />);
    openMilestonesTab(activeDom.container);

    const badgeInput = findInputByAriaLabel(
      activeDom.container,
      translate('trainer.newBadgeAria', undefined, 'it'),
    );
    changeInputValue(badgeInput, 'Medaglia Arcobaleno');
    await clickElementAsync(findSiblingButton(badgeInput));

    const ribbonInput = findInputByAriaLabel(
      activeDom.container,
      translate('trainer.newRibbonAria', undefined, 'it'),
    );
    changeInputValue(ribbonInput, 'Fiocco Acume');
    await clickElementAsync(findSiblingButton(ribbonInput));

    expect(awardRoomPlayerBadge).not.toHaveBeenCalled();
    expect(awardRoomPlayerRibbon).not.toHaveBeenCalled();
    expect(
      useGameStore.getState().trainer.badgeList?.map((b) => b.name),
    ).toEqual(['Medaglia Arcobaleno']);
    expect(useGameStore.getState().trainer.ribbons).toEqual(['Fiocco Acume']);
    expect(activeDom.container.textContent).toContain('Medaglia Arcobaleno');
    expect(activeDom.container.textContent).toContain('Fiocco Acume');
  });
});
