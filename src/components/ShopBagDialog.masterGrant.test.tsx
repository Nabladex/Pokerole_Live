import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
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

vi.mock('../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useGameStore')>();
  const bound = Object.assign(
    <T,>(
      selector?: (state: ReturnType<typeof actual.useGameStore.getState>) => T,
    ) => {
      const state = actual.useGameStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useGameStore,
  );
  return { ...actual, useGameStore: bound };
});

import { normalizeTrainer } from '../engine';
import type { GameData } from '../hooks/useGameData';
import {
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnDataOverlayForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../i18n';
import { enMessages } from '../i18n/en';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type { ItemData } from '../types';
import { ShopBagDialog } from './ShopBagDialog';

class MinimalNode {
  nodeType: number;
  nodeName: string;
  parentNode: MinimalNode | null = null;
  childNodes: MinimalNode[] = [];
  ownerDocument: MinimalDocument | null = null;

  constructor(nodeType: number, nodeName: string) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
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
    return this.childNodes.map((c) => c.textContent).join('');
  }

  set textContent(value: string) {
    this.childNodes = [];
    if (value) this.appendChild(new MinimalText(value));
  }

  appendChild<T extends MinimalNode>(child: T): T {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    child.ownerDocument = this.ownerDocument;
    this.childNodes.push(child);
    return child;
  }

  insertBefore<T extends MinimalNode>(child: T, ref: MinimalNode | null): T {
    if (!ref) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    const idx = this.childNodes.indexOf(ref);
    child.parentNode = this;
    child.ownerDocument = this.ownerDocument;
    if (idx === -1) this.childNodes.push(child);
    else this.childNodes.splice(idx, 0, child);
    return child;
  }

  removeChild<T extends MinimalNode>(child: T): T {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }
}

class MinimalText extends MinimalNode {
  data: string;
  constructor(data: string) {
    super(3, '#text');
    this.data = data;
  }
  override get textContent(): string {
    return this.data;
  }
  override set textContent(value: string) {
    this.data = value;
  }
  get nodeValue(): string {
    return this.data;
  }
  set nodeValue(value: string) {
    this.data = value;
  }
}

class MinimalComment extends MinimalNode {
  data: string;
  constructor(data: string) {
    super(8, '#comment');
    this.data = data;
  }
  override get textContent(): string {
    return '';
  }
}

class MinimalElement extends MinimalNode {
  tagName: string;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  attributes = new Map<string, string>();
  style: Record<string, string> = {};
  open = false;
  disabled = false;
  value = '';

  constructor(tagName: string) {
    super(1, tagName.toUpperCase());
    this.tagName = tagName.toUpperCase();
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
    if (name === 'disabled') this.disabled = true;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
    if (name === 'disabled') this.disabled = false;
  }

  addEventListener(): void {}
  removeEventListener(): void {}
  showModal(): void {
    this.open = true;
  }
  close(): void {
    this.open = false;
  }
  focus(): void {}
}

class MinimalDocument extends MinimalNode {
  body: MinimalElement;
  documentElement: MinimalElement;
  defaultView: Record<string, unknown> | null = null;

  constructor() {
    super(9, '#document');
    this.ownerDocument = this;
    this.documentElement = new MinimalElement('html');
    this.documentElement.ownerDocument = this;
    this.body = new MinimalElement('body');
    this.body.ownerDocument = this;
    this.documentElement.appendChild(this.body);
  }

  createElement(tag: string): MinimalElement {
    const el = new MinimalElement(tag);
    el.ownerDocument = this;
    return el;
  }

  createElementNS(_ns: string, tag: string): MinimalElement {
    return this.createElement(tag);
  }

  createTextNode(text: string): MinimalText {
    const t = new MinimalText(text);
    t.ownerDocument = this;
    return t;
  }

  createComment(text: string): MinimalComment {
    const c = new MinimalComment(text);
    c.ownerDocument = this;
    return c;
  }

  addEventListener(): void {}
  removeEventListener(): void {}
}

function createDomHarness() {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const prevAct = (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;

  const doc = new MinimalDocument();
  const fakeWindow: Record<string, unknown> = {
    document: doc,
    addEventListener: () => {},
    removeEventListener: () => {},
    Node: MinimalNode,
    Element: MinimalElement,
    HTMLElement: MinimalElement,
    HTMLInputElement: MinimalElement,
    HTMLButtonElement: MinimalElement,
    HTMLDialogElement: MinimalElement,
    HTMLIFrameElement: class {},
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
    },
  };
}

function findElements(
  root: MinimalNode,
  predicate: (el: MinimalElement) => boolean,
): MinimalElement[] {
  const out: MinimalElement[] = [];
  const walk = (node: MinimalNode) => {
    if (node instanceof MinimalElement && predicate(node)) {
      out.push(node);
    }
    for (const child of node.childNodes) walk(child);
  };
  walk(root);
  return out;
}

function getReactProps(el: MinimalElement): Record<string, unknown> {
  const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
  return key
    ? ((el as unknown as Record<string, Record<string, unknown>>)[key] ?? {})
    : {};
}

const SHOP_ITEMS: ItemData[] = [
  {
    id: 'poke-ball',
    nameIt: 'Poké Ball',
    category: 'pokeball',
    price: 200,
    effectIt: 'Sigillo 4 dadi.',
  },
  {
    id: 'scuro-ball',
    nameIt: 'Scuro Ball',
    category: 'pokeball',
    price: null,
    rarity: 'Non comune',
    effectIt: 'Sigillo 4 dadi (+5 di notte).',
  },
];

const GAME_DATA: GameData = {
  pokedex: [],
  speciesMap: {},
  moves: [],
  movesMap: {},
  abilities: [],
  abilitiesMap: {},
  items: SHOP_ITEMS,
  itemsMap: Object.fromEntries(SHOP_ITEMS.map((i) => [i.id, i])),
  typeChart: {} as GameData['typeChart'],
};

const initialGameState = useGameStore.getState();
const initialRoomState = useRoomStore.getState();

function makeLivePlayers() {
  return {
    master_1: {
      playerId: 'master_1',
      trainerName: 'Narratore',
      role: 'master' as const,
      trainer: normalizeTrainer({ name: 'Narratore' }),
      team: [],
      pcBox: [],
      online: true,
      lastSeen: 100,
    },
    p_marco: {
      playerId: 'p_marco',
      trainerName: 'Marco',
      role: 'player' as const,
      trainer: normalizeTrainer({ name: 'Marco' }),
      team: [],
      pcBox: [],
      online: true,
      lastSeen: 100,
    },
    p_julia: {
      playerId: 'p_julia',
      trainerName: 'Julia',
      role: 'player' as const,
      trainer: normalizeTrainer({ name: 'Julia' }),
      team: [],
      pcBox: [],
      online: true,
      lastSeen: 100,
    },
  };
}

describe('ShopBagDialog Master live recipient targeting and +5 grants', () => {
  let dom: ReturnType<typeof createDomHarness> | null = null;

  beforeEach(() => {
    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests({
      species: {},
      moves: {},
      abilities: {},
      items: {
        'poke-ball': { name: 'Poké Ball', effect: '4 dice seal.' },
        'scuro-ball': {
          name: 'Dusk Ball',
          effect: '4 dice seal (+5 at nighttime).',
        },
      },
    });
    setLanguage('en');
    useGameStore.setState(
      {
        ...initialGameState,
        uiRole: 'master',
        trainer: normalizeTrainer({ money: 2000, inventory: {} }),
        team: [],
      },
      true,
    );
    useRoomStore.setState(initialRoomState, true);
  });

  afterEach(() => {
    dom?.unmount();
    dom = null;
    useGameStore.setState(initialGameState, true);
    useRoomStore.setState(initialRoomState, true);
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
  });

  it('hides the Grant Target bar when offline and updates local trainer inventory on +1 and +5', async () => {
    dom = createDomHarness();
    dom.render(
      <ShopBagDialog
        open
        onClose={vi.fn()}
        data={GAME_DATA}
        initialTab="shop"
      />,
    );

    const targetBars = findElements(
      dom.container,
      (el) => el.getAttribute('data-master-grant-target-bar') === 'true',
    );
    expect(targetBars).toHaveLength(0);

    const grantPlusFiveBtn = findElements(
      dom.container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.getAttribute('aria-label') === 'Grant +5 Dusk Ball (Master)',
    )[0];
    expect(grantPlusFiveBtn).toBeDefined();

    await act(async () => {
      await (getReactProps(grantPlusFiveBtn).onClick as () => Promise<void>)();
    });

    expect(useGameStore.getState().trainer.inventory?.['scuro-ball']).toBe(5);
    const statusBanner = findElements(
      dom.container,
      (el) => el.getAttribute('role') === 'status',
    )[0];
    expect(statusBanner?.textContent).toContain('+5 Dusk Ball added to Bag (Master).');
  });

  it('hides the Grant Target bar and Master buttons for non-Master players in a Live Room', () => {
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'LIVE01',
      role: 'player',
      playerId: 'p_julia',
      roomDoc: {
        code: 'LIVE01',
        players: makeLivePlayers(),
      } as unknown as ReturnType<typeof useRoomStore.getState>['roomDoc'],
    });

    dom = createDomHarness();
    dom.render(
      <ShopBagDialog
        open
        onClose={vi.fn()}
        data={GAME_DATA}
        initialTab="shop"
      />,
    );

    expect(
      findElements(
        dom.container,
        (el) => el.getAttribute('data-master-grant-target-bar') === 'true',
      ),
    ).toHaveLength(0);
    expect(
      findElements(
        dom.container,
        (el) => el.tagName === 'BUTTON' && el.textContent.includes('Master +1'),
      ),
    ).toHaveLength(0);
  });

  it('grants to a selected live player via grantRoomPlayerReward and to All Players via grantRoomGroupReward', async () => {
    const grantRoomPlayerReward = vi.fn(async () => true);
    const grantRoomGroupReward = vi.fn(async () => ({
      affectedCount: 2,
      affectedNames: ['Julia', 'Marco'],
    }));

    useRoomStore.setState({
      status: 'connected',
      roomCode: 'LIVE01',
      role: 'master',
      playerId: 'master_1',
      grantRoomPlayerReward,
      grantRoomGroupReward,
      roomDoc: {
        code: 'LIVE01',
        players: makeLivePlayers(),
      } as unknown as ReturnType<typeof useRoomStore.getState>['roomDoc'],
    });

    dom = createDomHarness();
    dom.render(
      <ShopBagDialog
        open
        onClose={vi.fn()}
        data={GAME_DATA}
        initialTab="shop"
      />,
    );

    const targetBar = findElements(
      dom.container,
      (el) => el.getAttribute('data-master-grant-target-bar') === 'true',
    )[0];
    expect(targetBar).toBeDefined();
    expect(targetBar.textContent).toContain('Local Bag');
    expect(targetBar.textContent).toContain('Julia');
    expect(targetBar.textContent).toContain('Marco');
    expect(targetBar.textContent).toContain('All Players (2)');

    // Select Julia
    const juliaPill = findElements(
      dom.container,
      (el) => el.getAttribute('data-grant-target') === 'p_julia',
    )[0];
    act(() => {
      (getReactProps(juliaPill).onClick as () => void)();
    });

    // Click Master +1 on Dusk Ball (second card)
    const masterPlusOneButtons = findElements(
      dom.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Master +1'),
    );
    expect(masterPlusOneButtons).toHaveLength(2);
    await act(async () => {
      await (getReactProps(masterPlusOneButtons[1]).onClick as () => Promise<void>)();
    });

    expect(grantRoomPlayerReward).toHaveBeenCalledWith('p_julia', {
      itemId: 'scuro-ball',
      itemQty: 1,
    });
    expect(useGameStore.getState().trainer.inventory?.['scuro-ball']).toBeUndefined();
    const juliaNotice = findElements(
      dom.container,
      (el) => el.getAttribute('role') === 'status',
    )[0];
    expect(juliaNotice?.textContent).toContain(
      '+1 Dusk Ball granted to Julia (Master).',
    );

    // Select All Players (2) and click +5 on Poké Ball
    const allPill = findElements(
      dom.container,
      (el) => el.getAttribute('data-grant-target') === 'all',
    )[0];
    act(() => {
      (getReactProps(allPill).onClick as () => void)();
    });

    const pokeBallPlusFive = findElements(
      dom.container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.getAttribute('aria-label') === 'Grant +5 Poké Ball (Master)',
    )[0];
    await act(async () => {
      await (getReactProps(pokeBallPlusFive).onClick as () => Promise<void>)();
    });

    expect(grantRoomGroupReward).toHaveBeenCalledWith(['p_julia', 'p_marco'], {
      itemId: 'poke-ball',
      itemQty: 5,
    });
    const allNotice = findElements(
      dom.container,
      (el) => el.getAttribute('role') === 'status',
    )[0];
    expect(allNotice?.textContent).toContain(
      '+5 Poké Ball granted to Julia, Marco (Master).',
    );
  });
});
