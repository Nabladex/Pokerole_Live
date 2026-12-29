import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../i18n';
import { enMessages } from '../i18n/en';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type { CampaignJournalEntry } from '../types';
import { CampaignJournalDialog } from './CampaignJournalDialog';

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
  type = '';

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
  const onClick = getReactProps(el).onClick as (() => void) | undefined;
  expect(onClick, `expected onClick handler on <${el.tagName}>`).toBeTypeOf(
    'function',
  );
  act(() => {
    onClick?.();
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

const ENTRIES: CampaignJournalEntry[] = [
  {
    id: 'dlg-1',
    title: 'Riassunto Sessione 4',
    body: 'Il gruppo ha attraversato il Bosco Smeraldo.',
    category: 'recap',
    updatedAt: 1700000001000,
  },
  {
    id: 'dlg-2',
    title: 'Bosco Smeraldo',
    body: 'Alberi fitti e sentieri pieni di Pokémon Coleottero.',
    category: 'location',
    updatedAt: 1700000002000,
  },
];

let activeDom: MountedDom | null = null;

afterEach(() => {
  activeDom?.unmount();
  activeDom = null;
  resetLanguageStoreForTests();
  resetEnMessagesForTests();
  vi.restoreAllMocks();
});

describe('CampaignJournalDialog category filter bar and read-only view', () => {
  it('filters entries by category pill and keyword search, resets empty filters, and remains strictly read-only for players', () => {
    useRoomStore.setState({
      roomCode: 'ROOM42',
      status: 'connected',
      role: 'player',
      roomDoc: {
        campaignJournal: {
          pinnedSummary: 'Accampamento nord',
          objectives: [],
          entries: ENTRIES,
          updatedAt: 1700000002000,
        },
      } as never,
    });
    useGameStore.setState({ uiRole: 'player' });

    activeDom = createDomHarness();
    activeDom.render(<CampaignJournalDialog open={true} onClose={vi.fn()} />);

    const buttons = findAllElements(
      activeDom.container,
      (el) => el.tagName === 'BUTTON',
    );
    const pillTexts = buttons.map((b) => b.textContent.trim());
    expect(pillTexts).toContain('Tutte (2)');
    expect(pillTexts).toContain('Nota (0)');
    expect(pillTexts).toContain('Recap (1)');
    expect(pillTexts).toContain('PNG (0)');
    expect(pillTexts).toContain('Luogo (1)');
    expect(pillTexts).toContain('Quest (0)');

    // Read-only: no edit or delete buttons anywhere in the shared dialog
    const writeButtons = buttons.filter((b) => {
      const label = b.getAttribute('aria-label') ?? '';
      return label.includes('Modifica') || label.includes('Elimina');
    });
    expect(writeButtons).toHaveLength(0);

    // Filter by Luogo
    const luogoBtn = buttons.find((b) => b.textContent.trim() === 'Luogo (1)');
    expect(luogoBtn).toBeDefined();
    clickElement(luogoBtn!);

    expect(activeDom.container.textContent).toContain('Bosco Smeraldo');
    expect(activeDom.container.textContent).not.toContain(
      'Riassunto Sessione 4',
    );
    expect(activeDom.container.textContent).toContain('1 di 2');

    // Search with non-matching keyword -> empty-filter state + reset
    const searchInput = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'INPUT' &&
        el.getAttribute('aria-label') === 'Cerca nelle voci del diario',
    )[0];
    expect(searchInput).toBeDefined();
    changeInputValue(searchInput!, 'inesistente');

    expect(activeDom.container.textContent).toContain(
      'Nessuna voce corrisponde ai filtri attivi.',
    );

    const resetBtn = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.textContent.trim() === 'Mostra tutte le voci',
    )[0];
    expect(resetBtn).toBeDefined();
    clickElement(resetBtn!);

    expect(activeDom.container.textContent).toContain('Riassunto Sessione 4');
    expect(activeDom.container.textContent).toContain('Bosco Smeraldo');
  });

  it('paginates large journals, expands via Show more, resets pagination on filter/search changes, and localizes the loadMore button', () => {
    const largeEntries: CampaignJournalEntry[] = Array.from(
      { length: 45 },
      (_, idx) => ({
        id: `bulk-${idx + 1}`,
        title: `Voce #${String(idx + 1).padStart(2, '0')}`,
        body: `Dettaglio cronaca numero ${idx + 1}.`,
        category: idx < 25 ? 'note' : 'quest',
        updatedAt: 1700000000000 + idx * 1000,
      }),
    );

    useRoomStore.setState({
      roomCode: 'ROOM42',
      status: 'connected',
      role: 'player',
      roomDoc: {
        campaignJournal: {
          pinnedSummary: 'Bacheca estesa',
          objectives: [],
          entries: largeEntries,
          updatedAt: 1700000045000,
        },
      } as never,
    });
    useGameStore.setState({ uiRole: 'player' });

    activeDom = createDomHarness();
    activeDom.render(<CampaignJournalDialog open={true} onClose={vi.fn()} />);

    const countArticles = () =>
      findAllElements(activeDom!.container, (el) => el.tagName === 'ARTICLE')
        .length;
    const findLoadMoreBtn = () =>
      findAllElements(
        activeDom!.container,
        (el) =>
          el.tagName === 'BUTTON' &&
          (el.textContent.includes('Mostra altri +') ||
            el.textContent.includes('Show +')),
      )[0];

    // Initial page renders 20 cards while totals stay bound to full 45 entries
    expect(countArticles()).toBe(20);
    expect(activeDom.container.textContent).toContain('Voci del Diario (45)');
    expect(activeDom.container.textContent).toContain('Tutte (45)');
    expect(activeDom.container.textContent).toContain('Nota (25)');
    expect(activeDom.container.textContent).toContain('Quest (20)');
    expect(activeDom.container.textContent).toContain('Voce #01');
    expect(activeDom.container.textContent).not.toContain('Voce #21');

    const loadMore1 = findLoadMoreBtn();
    expect(loadMore1?.textContent.trim()).toBe(
      'Mostra altri +20 (rimanenti: 25)',
    );

    // First expansion -> 40 cards, 5 remaining
    clickElement(loadMore1!);
    expect(countArticles()).toBe(40);
    expect(activeDom.container.textContent).toContain('Voce #40');
    expect(activeDom.container.textContent).not.toContain('Voce #41');

    const loadMore2 = findLoadMoreBtn();
    expect(loadMore2?.textContent.trim()).toBe(
      'Mostra altri +5 (rimanenti: 5)',
    );

    // Second expansion -> all 45 cards, button disappears
    clickElement(loadMore2!);
    expect(countArticles()).toBe(45);
    expect(activeDom.container.textContent).toContain('Voce #45');
    expect(findLoadMoreBtn()).toBeUndefined();

    // Switching category filter resets visibleCount back to 20 and preserves total filtered count
    const notePill = findAllElements(
      activeDom.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Nota (25)',
    )[0];
    expect(notePill).toBeDefined();
    clickElement(notePill!);

    expect(countArticles()).toBe(20);
    expect(activeDom.container.textContent).toContain('25 di 45');
    expect(findLoadMoreBtn()?.textContent.trim()).toBe(
      'Mostra altri +5 (rimanenti: 5)',
    );

    // Expand filtered results to 25, then type a matching search query -> resets back to 20
    clickElement(findLoadMoreBtn()!);
    expect(countArticles()).toBe(25);
    expect(findLoadMoreBtn()).toBeUndefined();

    const searchInput = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'INPUT' &&
        el.getAttribute('aria-label') === 'Cerca nelle voci del diario',
    )[0];
    expect(searchInput).toBeDefined();
    changeInputValue(searchInput!, 'Voce');
    expect(countArticles()).toBe(20);
    expect(findLoadMoreBtn()?.textContent.trim()).toBe(
      'Mostra altri +5 (rimanenti: 5)',
    );

    // English localization of the Show more button
    act(() => {
      setEnMessagesForTests(enMessages);
      setLanguage('en');
    });
    expect(findLoadMoreBtn()?.textContent.trim()).toBe(
      'Show +5 more (5 remaining)',
    );
  });
});
