import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameData } from '../../hooks/useGameData';
import {
  formatLocalizedDate,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type { CampaignJournalEntry, CampaignJournalState } from '../../types';
import {
  SceneJournalPanel,
  type SceneJournalPanelProps,
} from './SceneJournalPanel';
import { useMasterTabController } from './useMasterTabController';

// ---------------------------------------------------------------------------
// Minimal pure-Node DOM harness for React 19 createRoot interactive tests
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

async function clickElementAsync(el: MinimalElement): Promise<void> {
  const onClick = getReactProps(el).onClick as
    | (() => void | Promise<void>)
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

const SAMPLE_ENTRIES: CampaignJournalEntry[] = [
  {
    id: 'jrn-1',
    title: 'Prof. Quercia',
    body: 'Ha consegnato atlante e chiesto notizie sulle rovine a nord.',
    category: 'npc',
    updatedAt: 1700000001000,
  },
  {
    id: 'jrn-2',
    title: 'Sfida alla Torre di Pietra',
    body: 'Recuperare il sigillo antico prima della gilda rivale.',
    category: 'quest',
    updatedAt: 1700000002000,
  },
  {
    id: 'jrn-3',
    title: 'Rovine di Pietra',
    body: 'Ingresso nascosto dietro la cascata di Plumbeopoli.',
    category: 'location',
    updatedAt: 1700000003000,
  },
];

function makeJournalState(
  entries: CampaignJournalEntry[] = SAMPLE_ENTRIES,
): CampaignJournalState {
  return {
    pinnedSummary: 'Locanda del Cervo Bianco',
    objectives: [],
    entries,
    updatedAt: 1700000003000,
  };
}

function makeProps(
  overrides: Partial<SceneJournalPanelProps> = {},
): SceneJournalPanelProps {
  return {
    activeCampaignJournal: makeJournalState(),
    effectivePinnedSummary: 'Locanda del Cervo Bianco',
    handleAddJournalEntry: vi.fn(async () => {}),
    handleAddObjective: vi.fn(async () => {}),
    handleRemoveJournalEntry: vi.fn(async () => {}),
    handleRemoveObjective: vi.fn(async () => {}),
    handleSavePinnedSummary: vi.fn(async () => {}),
    handleToggleObjective: vi.fn(async () => {}),
    handleUpdateJournalEntry: vi.fn(async () => true),
    isActionBusy: () => false,
    isLive: false,
    newEntryBody: '',
    newEntryCategory: 'note',
    newEntryTitle: '',
    newObjectiveText: '',
    pinnedDraft: null,
    setNewEntryBody: vi.fn(),
    setNewEntryCategory: vi.fn(),
    setNewEntryTitle: vi.fn(),
    setNewObjectiveText: vi.fn(),
    setPinnedDraft: vi.fn(),
    ...overrides,
  };
}

const EMPTY_GAME_DATA: GameData = {
  pokedex: [],
  speciesMap: {},
  moves: [],
  movesMap: {},
  typeChart: {} as GameData['typeChart'],
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
};

let activeDom: MountedDom | null = null;

afterEach(() => {
  activeDom?.unmount();
  activeDom = null;
  resetLanguageStoreForTests();
  resetEnMessagesForTests();
  vi.restoreAllMocks();
});

describe('SceneJournalPanel inline editing and category filter bar', () => {
  it('renders category filter pills with counts, filters by category and keyword, and resets empty-filter state', () => {
    activeDom = createDomHarness();
    activeDom.render(<SceneJournalPanel {...makeProps()} />);

    const buttons = findAllElements(
      activeDom.container,
      (el) => el.tagName === 'BUTTON',
    );
    const pillTexts = buttons.map((b) => b.textContent.trim());
    expect(pillTexts).toContain('Tutte (3)');
    expect(pillTexts).toContain('Nota (0)');
    expect(pillTexts).toContain('Recap (0)');
    expect(pillTexts).toContain('PNG (1)');
    expect(pillTexts).toContain('Luogo (1)');
    expect(pillTexts).toContain('Quest (1)');

    // Click PNG filter pill
    const pngBtn = buttons.find((b) => b.textContent.trim() === 'PNG (1)');
    expect(pngBtn).toBeDefined();
    clickElement(pngBtn!);

    expect(activeDom.container.textContent).toContain('Prof. Quercia');
    expect(activeDom.container.textContent).not.toContain(
      'Sfida alla Torre di Pietra',
    );
    expect(activeDom.container.textContent).toContain('1 di 3');

    // Click Nota (0) -> empty-filter message and one-click reset
    const notaBtn = findAllElements(
      activeDom.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Nota (0)',
    )[0];
    expect(notaBtn).toBeDefined();
    clickElement(notaBtn!);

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

    expect(activeDom.container.textContent).toContain('Prof. Quercia');
    expect(activeDom.container.textContent).toContain(
      'Sfida alla Torre di Pietra',
    );
    expect(activeDom.container.textContent).toContain('Rovine di Pietra');

    // Case-insensitive keyword search matching body text
    const searchInput = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'INPUT' &&
        el.getAttribute('aria-label') === 'Cerca nelle voci del diario',
    )[0];
    expect(searchInput).toBeDefined();
    changeInputValue(searchInput!, 'CASCATA');

    expect(activeDom.container.textContent).toContain('Rovine di Pietra');
    expect(activeDom.container.textContent).not.toContain('Prof. Quercia');
    expect(activeDom.container.textContent).toContain('1 di 3');
  });

  it('opens inline edit mode pre-filled, enforces single active edit card, supports cancel, and saves via handleUpdateJournalEntry', async () => {
    const handleUpdateJournalEntry = vi.fn(async () => true);
    activeDom = createDomHarness();
    activeDom.render(
      <SceneJournalPanel
        {...makeProps({ handleUpdateJournalEntry })}
      />,
    );

    // Click edit on first entry
    const editBtn1 = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.getAttribute('aria-label') === 'Modifica voce Prof. Quercia',
    )[0];
    expect(editBtn1).toBeDefined();
    clickElement(editBtn1!);

    const titleInput = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'INPUT' &&
        el.getAttribute('aria-label') === 'Modifica titolo voce diario',
    );
    expect(titleInput).toHaveLength(1);
    expect(titleInput[0]!.value).toBe('Prof. Quercia');

    // Clicking edit on second entry switches active card (only one at a time)
    const editBtn2 = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.getAttribute('aria-label') ===
          'Modifica voce Sfida alla Torre di Pietra',
    )[0];
    expect(editBtn2).toBeDefined();
    clickElement(editBtn2!);

    const activeTitleInputs = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'INPUT' &&
        el.getAttribute('aria-label') === 'Modifica titolo voce diario',
    );
    expect(activeTitleInputs).toHaveLength(1);
    expect(activeTitleInputs[0]!.value).toBe('Sfida alla Torre di Pietra');

    // Edit draft then cancel -> does not call save
    changeInputValue(activeTitleInputs[0]!, 'Titolo scartato');
    const cancelBtn = findAllElements(
      activeDom.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Annulla',
    )[0];
    expect(cancelBtn).toBeDefined();
    clickElement(cancelBtn!);

    expect(handleUpdateJournalEntry).not.toHaveBeenCalled();
    expect(
      findAllElements(
        activeDom.container,
        (el) =>
          el.tagName === 'INPUT' &&
          el.getAttribute('aria-label') === 'Modifica titolo voce diario',
      ),
    ).toHaveLength(0);

    // Re-open edit on first entry, modify all fields, and save
    const editBtn1Again = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.getAttribute('aria-label') === 'Modifica voce Prof. Quercia',
    )[0];
    clickElement(editBtn1Again!);

    const editTitle = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'INPUT' &&
        el.getAttribute('aria-label') === 'Modifica titolo voce diario',
    )[0]!;
    const editCat = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'SELECT' &&
        el.getAttribute('aria-label') === 'Modifica categoria voce diario',
    )[0]!;
    const editBody = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'TEXTAREA' &&
        el.getAttribute('aria-label') === 'Modifica testo voce diario',
    )[0]!;

    changeInputValue(editTitle, 'Prof. Quercia (Aggiornato)');
    changeInputValue(editCat, 'recap');
    changeInputValue(editBody, 'Ci aspetta al laboratorio domani mattina.');

    const saveBtn = findAllElements(
      activeDom.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Salva',
    )[0];
    expect(saveBtn).toBeDefined();
    await clickElementAsync(saveBtn!);

    expect(handleUpdateJournalEntry).toHaveBeenCalledTimes(1);
    expect(handleUpdateJournalEntry).toHaveBeenCalledWith('jrn-1', {
      title: 'Prof. Quercia (Aggiornato)',
      category: 'recap',
      body: 'Ci aspetta al laboratorio domani mattina.',
    });
    // Closes inline editor after successful save
    expect(
      findAllElements(
        activeDom.container,
        (el) =>
          el.tagName === 'INPUT' &&
          el.getAttribute('aria-label') === 'Modifica titolo voce diario',
      ),
    ).toHaveLength(0);
  });

  it('disables Salva and Elimina controls on the active entry while busy', () => {
    activeDom = createDomHarness();
    activeDom.render(
      <SceneJournalPanel
        {...makeProps({
          isActionBusy: (key: string) => key === 'journal-entry-del:jrn-2',
        })}
      />,
    );

    const deleteBtn2 = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.getAttribute('aria-label') ===
          'Elimina voce Sfida alla Torre di Pietra',
    )[0];
    expect(deleteBtn2?.disabled).toBe(true);

    // Open edit on jrn-1 and then simulate busy edit on jrn-1
    const editBtn1 = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.getAttribute('aria-label') === 'Modifica voce Prof. Quercia',
    )[0];
    clickElement(editBtn1!);

    activeDom.render(
      <SceneJournalPanel
        {...makeProps({
          isActionBusy: (key: string) => key === 'journal-entry-edit:jrn-1',
        })}
      />,
    );

    const saveBtn = findAllElements(
      activeDom.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Salva',
    )[0];
    expect(saveBtn?.disabled).toBe(true);
  });

  it('renders English labels, category pills, and en-US formatted dates when language is "en", and preserves Italian in "it"', () => {
    setEnMessagesForTests(enMessages);
    activeDom = createDomHarness();
    setLanguage('en');
    activeDom.render(<SceneJournalPanel {...makeProps({ isLive: true })} />);

    const enText = activeDom.container.textContent;
    expect(enText).toContain('Session Journal & Board');
    expect(enText).toContain('Visible to all players in Live Room');
    expect(enText).toContain('Pinned Summary / Current Location');
    expect(enText).toContain('Save Board');
    expect(enText).toContain('Active Objectives (0)');
    expect(enText).toContain('No active objectives right now.');
    expect(enText).toContain('Journal Entries (3)');
    expect(enText).toContain('All (3)');
    expect(enText).toContain('Note (0)');
    expect(enText).toContain('NPC (1)');
    expect(enText).toContain('Location (1)');
    expect(enText).toContain(
      formatLocalizedDate(SAMPLE_ENTRIES[0]!.updatedAt, undefined, 'en'),
    );
    expect(enText).not.toContain('Diario & Bacheca di Sessione');
    expect(enText).not.toContain('Tutte (3)');

    act(() => {
      setLanguage('it');
    });
    activeDom.render(<SceneJournalPanel {...makeProps({ isLive: false })} />);
    const itText = activeDom.container.textContent;
    expect(itText).toContain('Diario & Bacheca di Sessione');
    expect(itText).toContain('Salvato nella sessione locale');
    expect(itText).toContain('Tutte (3)');
    expect(itText).toContain('PNG (1)');
    expect(itText).toContain(
      formatLocalizedDate(SAMPLE_ENTRIES[0]!.updatedAt, undefined, 'it'),
    );
  });

  it('paginates large journals, expands via Show more, resets pagination on filter/search changes, and localizes loadMore', () => {
    const largeEntries: CampaignJournalEntry[] = Array.from(
      { length: 45 },
      (_, idx) => ({
        id: `m-bulk-${idx + 1}`,
        title: `Cronaca #${String(idx + 1).padStart(2, '0')}`,
        body: `Appunto di sessione ${idx + 1}.`,
        category: idx < 25 ? 'note' : 'quest',
        updatedAt: 1700000000000 + idx * 1000,
      }),
    );

    activeDom = createDomHarness();
    activeDom.render(
      <SceneJournalPanel
        {...makeProps({ activeCampaignJournal: makeJournalState(largeEntries) })}
      />,
    );

    const countEntryItems = () =>
      findAllElements(activeDom!.container, (el) => el.tagName === 'LI').length;
    const findLoadMoreBtn = () =>
      findAllElements(
        activeDom!.container,
        (el) =>
          el.tagName === 'BUTTON' &&
          (el.textContent.includes('Mostra altri +') ||
            el.textContent.includes('Show +')),
      )[0];

    expect(countEntryItems()).toBe(20);
    expect(activeDom.container.textContent).toContain('Voci del Diario (45)');
    expect(activeDom.container.textContent).toContain('Tutte (45)');
    expect(activeDom.container.textContent).toContain('Nota (25)');
    expect(activeDom.container.textContent).toContain('Quest (20)');
    expect(activeDom.container.textContent).toContain('Cronaca #01');
    expect(activeDom.container.textContent).not.toContain('Cronaca #21');

    const loadMore1 = findLoadMoreBtn();
    expect(loadMore1?.textContent.trim()).toBe(
      'Mostra altri +20 (rimanenti: 25)',
    );

    clickElement(loadMore1!);
    expect(countEntryItems()).toBe(40);
    expect(activeDom.container.textContent).toContain('Cronaca #40');
    expect(activeDom.container.textContent).not.toContain('Cronaca #41');

    const loadMore2 = findLoadMoreBtn();
    expect(loadMore2?.textContent.trim()).toBe(
      'Mostra altri +5 (rimanenti: 5)',
    );

    clickElement(loadMore2!);
    expect(countEntryItems()).toBe(45);
    expect(findLoadMoreBtn()).toBeUndefined();

    // Category filter resets visibleCount to 20 while filteredCount badge stays at 25 of 45
    const notePill = findAllElements(
      activeDom.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Nota (25)',
    )[0];
    expect(notePill).toBeDefined();
    clickElement(notePill!);

    expect(countEntryItems()).toBe(20);
    expect(activeDom.container.textContent).toContain('25 di 45');
    expect(findLoadMoreBtn()?.textContent.trim()).toBe(
      'Mostra altri +5 (rimanenti: 5)',
    );

    // Expand to 25 then type search query -> resets back to 20
    clickElement(findLoadMoreBtn()!);
    expect(countEntryItems()).toBe(25);

    const searchInput = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'INPUT' &&
        el.getAttribute('aria-label') === 'Cerca nelle voci del diario',
    )[0];
    expect(searchInput).toBeDefined();
    changeInputValue(searchInput!, 'Cronaca');
    expect(countEntryItems()).toBe(20);
    expect(findLoadMoreBtn()?.textContent.trim()).toBe(
      'Mostra altri +5 (rimanenti: 5)',
    );

    // Verify English loadMore label
    act(() => {
      setEnMessagesForTests(enMessages);
      setLanguage('en');
    });
    expect(findLoadMoreBtn()?.textContent.trim()).toBe(
      'Show +5 more (5 remaining)',
    );
  });

  it('preserves inline editing on entries revealed after Show more expansion across unrelated prop updates', async () => {
    const handleUpdateJournalEntry = vi.fn(async () => true);
    const largeEntries: CampaignJournalEntry[] = Array.from(
      { length: 25 },
      (_, idx) => ({
        id: `exp-${idx + 1}`,
        title: `Voce Espansa #${idx + 1}`,
        body: `Corpo voce ${idx + 1}`,
        category: 'recap',
        updatedAt: 1700000000000 + idx * 1000,
      }),
    );
    const journalState = makeJournalState(largeEntries);

    activeDom = createDomHarness();
    activeDom.render(
      <SceneJournalPanel
        {...makeProps({
          activeCampaignJournal: journalState,
          handleUpdateJournalEntry,
        })}
      />,
    );

    // Entry #22 is initially hidden behind pagination
    expect(activeDom.container.textContent).not.toContain('Voce Espansa #22');

    const loadMoreBtn = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'BUTTON' && el.textContent.includes('Mostra altri +'),
    )[0];
    expect(loadMoreBtn).toBeDefined();
    clickElement(loadMoreBtn!);

    // Open inline editor on revealed entry #22
    const editBtn22 = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.getAttribute('aria-label') === 'Modifica voce Voce Espansa #22',
    )[0];
    expect(editBtn22).toBeDefined();
    clickElement(editBtn22!);

    const editTitle = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'INPUT' &&
        el.getAttribute('aria-label') === 'Modifica titolo voce diario',
    )[0]!;
    changeInputValue(editTitle, 'Voce Espansa #22 (Modificata)');

    // Re-render with unrelated MasterTab form draft updates
    activeDom.render(
      <SceneJournalPanel
        {...makeProps({
          activeCampaignJournal: journalState,
          handleUpdateJournalEntry,
          newEntryTitle: 'Bozza non correlata',
          pinnedDraft: 'Nuova bacheca bozza',
        })}
      />,
    );

    const stillOpenTitle = findAllElements(
      activeDom.container,
      (el) =>
        el.tagName === 'INPUT' &&
        el.getAttribute('aria-label') === 'Modifica titolo voce diario',
    )[0];
    expect(stillOpenTitle?.value).toBe('Voce Espansa #22 (Modificata)');

    const saveBtn = findAllElements(
      activeDom.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Salva',
    )[0];
    expect(saveBtn).toBeDefined();
    await clickElementAsync(saveBtn!);

    expect(handleUpdateJournalEntry).toHaveBeenCalledTimes(1);
    expect(handleUpdateJournalEntry).toHaveBeenCalledWith('exp-22', {
      title: 'Voce Espansa #22 (Modificata)',
      category: 'recap',
      body: 'Corpo voce 22',
    });
  });
});

describe('useMasterTabController.handleUpdateJournalEntry', () => {
  it('updates an existing entry in place preserving id and order, defaults empty title, and rejects empty title+body', async () => {
    useRoomStore.setState({
      roomCode: null,
      status: 'disconnected',
      role: null,
      roomDoc: null,
    });
    useGameStore.setState({
      uiRole: 'master',
      campaignJournal: makeJournalState(),
    });

    let latestCtrl: ReturnType<typeof useMasterTabController> | null = null;
    function Harness() {
      latestCtrl = useMasterTabController(EMPTY_GAME_DATA);
      return null;
    }

    activeDom = createDomHarness();
    activeDom.render(<Harness />);
    expect(latestCtrl).not.toBeNull();

    // Empty title and body rejected without mutating entries
    const emptyResult = await act(async () =>
      latestCtrl!.handleUpdateJournalEntry('jrn-2', {
        title: '   ',
        body: '   ',
        category: 'note',
      }),
    );
    expect(emptyResult).toBe(false);
    expect(useGameStore.getState().campaignJournal.entries[1]?.title).toBe(
      'Sfida alla Torre di Pietra',
    );
    expect(latestCtrl!.masterToast?.kind).toBe('error');

    // Valid update with empty title defaults to 'Nota di sessione' and preserves order & id
    const beforeUpdatedAt =
      useGameStore.getState().campaignJournal.entries[1]!.updatedAt;
    const okResult = await act(async () =>
      latestCtrl!.handleUpdateJournalEntry('jrn-2', {
        title: '   ',
        body: 'Aggiornamento dettagli torre.',
        category: 'recap',
      }),
    );
    expect(okResult).toBe(true);

    const updatedEntries = useGameStore.getState().campaignJournal.entries;
    expect(updatedEntries.map((e) => e.id)).toEqual(['jrn-1', 'jrn-2', 'jrn-3']);
    expect(updatedEntries[1]).toMatchObject({
      id: 'jrn-2',
      title: 'Nota di sessione',
      body: 'Aggiornamento dettagli torre.',
      category: 'recap',
    });
    expect(updatedEntries[1]!.updatedAt).toBeGreaterThanOrEqual(beforeUpdatedAt);
    expect(latestCtrl!.masterToast?.kind).toBe('ok');
  });
});
