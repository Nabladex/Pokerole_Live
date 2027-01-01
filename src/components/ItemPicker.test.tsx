import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnDataOverlayForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../i18n';
import { enMessages } from '../i18n/en';
import type { ItemData } from '../types';
import { ItemPicker } from './ItemPicker';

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
    if (value) {
      this.appendChild(new MinimalText(value));
    }
  }

  contains(other: MinimalNode | null): boolean {
    let cur = other;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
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
  value = '';
  disabled = false;
  type = '';
  listeners = new Map<string, Set<(...args: unknown[]) => void>>();

  constructor(tagName: string) {
    super(1, tagName.toUpperCase());
    this.tagName = tagName.toUpperCase();
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
    if (name === 'disabled') this.disabled = true;
    if (name === 'type') this.type = String(value);
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
    if (name === 'disabled') this.disabled = false;
  }

  addEventListener(type: string, fn: (...args: unknown[]) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: (...args: unknown[]) => void): void {
    this.listeners.get(type)?.delete(fn);
  }

  getBoundingClientRect() {
    return {
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
      width: 0,
      height: 0,
      x: 0,
      y: 0,
      toJSON: () => ({}),
    };
  }

  focus(): void {}
  blur(): void {}
}

class MinimalDocument extends MinimalNode {
  body: MinimalElement;
  documentElement: MinimalElement;
  defaultView: Record<string, unknown> | null = null;
  listeners = new Map<string, Set<(...args: unknown[]) => void>>();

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

  addEventListener(type: string, fn: (...args: unknown[]) => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: (...args: unknown[]) => void): void {
    this.listeners.get(type)?.delete(fn);
  }

  dispatchDocumentEvent(type: string, event: Record<string, unknown>): void {
    for (const fn of this.listeners.get(type) ?? []) {
      fn(event);
    }
  }
}

function createDomHarness() {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const prevAct = (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
  const prevRaf = (globalThis as Record<string, unknown>).requestAnimationFrame;
  const prevCaf = (globalThis as Record<string, unknown>).cancelAnimationFrame;

  const doc = new MinimalDocument();
  const fakeWindow: Record<string, unknown> = {
    document: doc,
    innerWidth: 1024,
    innerHeight: 768,
    addEventListener: () => {},
    removeEventListener: () => {},
    Node: MinimalNode,
    Element: MinimalElement,
    HTMLElement: MinimalElement,
    HTMLInputElement: MinimalElement,
    HTMLButtonElement: MinimalElement,
    HTMLIFrameElement: class {},
    SVGElement: MinimalElement,
    navigator: { userAgent: 'node' },
  };
  fakeWindow.window = fakeWindow;
  fakeWindow.self = fakeWindow;
  doc.defaultView = fakeWindow;

  (globalThis as Record<string, unknown>).window = fakeWindow;
  (globalThis as Record<string, unknown>).document = doc;
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as Record<string, unknown>).requestAnimationFrame = (
    cb: () => void,
  ) => {
    cb();
    return 1;
  };
  (globalThis as Record<string, unknown>).cancelAnimationFrame = () => {};

  const container = doc.createElement('div');
  doc.body.appendChild(container);
  let root: Root | null = createRoot(container as unknown as Element);

  return {
    container,
    doc,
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
      (globalThis as Record<string, unknown>).requestAnimationFrame = prevRaf;
      (globalThis as Record<string, unknown>).cancelAnimationFrame = prevCaf;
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

const SAMPLE_ITEMS: ItemData[] = [
  {
    id: 'pozione',
    nameIt: 'Pozione',
    category: 'healing',
    price: 300,
    effectIt: 'Cura 2 PS a un Pokémon.',
  },
  {
    id: 'avanzi',
    nameIt: 'Avanzi',
    category: 'held',
    price: 4000,
    effectIt: 'Recupera 1 PS a fine round.',
  },
  {
    id: 'scuro-ball',
    nameIt: 'Scuro Ball',
    category: 'pokeball',
    price: null,
    rarity: 'Non comune',
    effectIt: 'Sigillo 4 dadi (+5 di notte).',
  },
  {
    id: 'baccarancia',
    nameIt: 'Baccarancia',
    category: 'berry',
    price: 100,
    effectIt: 'Cura 1 PS.',
  },
  {
    id: 'pietratuono',
    nameIt: 'Pietratuono',
    category: 'evolution',
    price: 5000,
    effectIt: 'Fa evolvere alcuni Pokémon Elettro.',
  },
];

describe('ItemPicker', () => {
  let dom: ReturnType<typeof createDomHarness> | null = null;

  beforeEach(() => {
    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests({
      species: {},
      moves: {},
      abilities: {},
      items: {
        pozione: { name: 'Potion', effect: 'Heals 2 HP.' },
        avanzi: { name: 'Leftovers', effect: 'Restores 1 HP at end of round.' },
        'scuro-ball': {
          name: 'Dusk Ball',
          effect: '4 dice seal (+5 at nighttime).',
        },
        baccarancia: { name: 'Oran Berry', effect: 'Heals 1 HP.' },
        pietratuono: {
          name: 'Thunder Stone',
          effect: 'Evolves certain Electric Pokémon.',
        },
      },
    });
    setLanguage('it');
  });

  afterEach(() => {
    dom?.unmount();
    dom = null;
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
  });

  it('sorts items alphabetically in the active locale and filters by Italian or English names', () => {
    dom = createDomHarness();
    const onChange = vi.fn();
    dom.render(
      <ItemPicker
        id="test-item-picker"
        items={SAMPLE_ITEMS}
        value="pozione"
        onChange={onChange}
      />,
    );

    const trigger = findElements(
      dom.container,
      (el) => el.tagName === 'BUTTON' && el.getAttribute('id') === 'test-item-picker',
    )[0];
    expect(trigger).toBeDefined();
    expect(trigger.textContent).toContain('Pozione');

    // Open popover
    act(() => {
      (getReactProps(trigger).onClick as () => void)();
    });

    const initialOptions = findElements(
      dom.container,
      (el) => el.getAttribute('data-item-option') === 'true',
    );
    expect(initialOptions.map((o) => o.textContent)).toEqual([
      'AvanziStrumenti Tenuti',
      'BaccaranciaBacche',
      'PietratuonoEvolutivi',
      'PozioneCure PS',
      'Scuro BallPoké Ball',
    ]);

    // Search using English name while UI is in Italian
    const searchInput = findElements(
      dom.container,
      (el) => el.tagName === 'INPUT' && el.type === 'search',
    )[0];
    expect(searchInput).toBeDefined();

    act(() => {
      (
        getReactProps(searchInput).onChange as (e: {
          target: { value: string };
        }) => void
      )({ target: { value: 'Dusk Ball' } });
    });

    const filteredByEn = findElements(
      dom.container,
      (el) => el.getAttribute('data-item-option') === 'true',
    );
    expect(filteredByEn).toHaveLength(1);
    expect(filteredByEn[0].textContent).toContain('Scuro Ball');

    // Select the matched option
    act(() => {
      (getReactProps(filteredByEn[0]).onClick as () => void)();
    });
    expect(onChange).toHaveBeenCalledWith('scuro-ball');
  });

  it('filters by category chips and resets cleanly', () => {
    dom = createDomHarness();
    const onChange = vi.fn();
    dom.render(
      <ItemPicker
        items={SAMPLE_ITEMS}
        value="pozione"
        onChange={onChange}
        ariaLabel="Pick item"
      />,
    );

    const trigger = findElements(
      dom.container,
      (el) => el.tagName === 'BUTTON' && el.getAttribute('aria-expanded') === 'false',
    )[0];
    act(() => {
      (getReactProps(trigger).onClick as () => void)();
    });

    const berryChip = findElements(
      dom.container,
      (el) => el.tagName === 'BUTTON' && el.textContent === 'Bacche',
    )[0];
    expect(berryChip).toBeDefined();

    act(() => {
      (getReactProps(berryChip).onClick as () => void)();
    });

    const filteredOptions = findElements(
      dom.container,
      (el) => el.getAttribute('data-item-option') === 'true',
    );
    expect(filteredOptions).toHaveLength(1);
    expect(filteredOptions[0].textContent).toContain('Baccarancia');

    // Reset filters
    const resetBtn = findElements(
      dom.container,
      (el) => el.tagName === 'BUTTON' && el.getAttribute('aria-label') === 'Reimposta filtri',
    )[0];
    expect(resetBtn).toBeDefined();
    act(() => {
      (getReactProps(resetBtn).onClick as () => void)();
    });

    const allOptions = findElements(
      dom.container,
      (el) => el.getAttribute('data-item-option') === 'true',
    );
    expect(allOptions).toHaveLength(SAMPLE_ITEMS.length);
  });

  it('supports emptyOptionLabel, extraOption, formatOptionLabel, and English sorting', () => {
    setLanguage('en');
    dom = createDomHarness();
    const onChange = vi.fn();
    dom.render(
      <ItemPicker
        items={SAMPLE_ITEMS}
        value="legacy-stone"
        onChange={onChange}
        emptyOptionLabel="No item"
        extraOption={{ value: 'legacy-stone', label: 'Legacy Stone (legacy)' }}
        formatOptionLabel={(item, name) => `${name} (${item.id})`}
      />,
    );

    const trigger = findElements(
      dom.container,
      (el) => el.tagName === 'BUTTON' && el.getAttribute('aria-expanded') === 'false',
    )[0];
    expect(trigger.textContent).toContain('Legacy Stone (legacy)');

    act(() => {
      (getReactProps(trigger).onClick as () => void)();
    });

    const options = findElements(
      dom.container,
      (el) => el.getAttribute('data-item-option') === 'true',
    );
    expect(options[0].textContent).toBe('No item');
    expect(options[1].textContent).toBe('Legacy Stone (legacy)');
    // English alphabetical order: Dusk Ball, Leftovers, Oran Berry, Potion, Thunder Stone
    expect(options[2].textContent).toContain('Dusk Ball (scuro-ball)');
    expect(options[3].textContent).toContain('Leftovers (avanzi)');

    // Clicking empty option emits empty string
    act(() => {
      (getReactProps(options[0]).onClick as () => void)();
    });
    expect(onChange).toHaveBeenCalledWith('');
  });
});
