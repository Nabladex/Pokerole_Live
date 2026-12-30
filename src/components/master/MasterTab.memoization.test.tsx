import {
  Profiler,
  act,
  memo,
  type ComponentType,
  type ProfilerOnRenderCallback,
} from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { GameData } from '../../hooks/useGameData';
import { resetLanguageStoreForTests } from '../../i18n';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type { PokemonSpecies } from '../../types';
import masterTabSource from '../MasterTab.tsx?raw';

const renderCounts = {
  MasterStickyHeader: 0,
  SceneClockPanel: 0,
  SceneJournalPanel: 0,
  WildManualPanel: 0,
  NpcRosterPanel: 0,
  ToolkitRequestsPanel: 0,
  PlayersRosterPanel: 0,
};

function instrumentPanel<P extends object>(
  name: keyof typeof renderCounts,
  comp: unknown,
): ComponentType<P> {
  const maybeMemo = comp as {
    $$typeof?: symbol;
    type?: ComponentType<P>;
  };
  if (maybeMemo?.$$typeof === Symbol.for('react.memo') && maybeMemo.type) {
    const Inner = maybeMemo.type;
    const Wrapped = memo(function InstrumentedMemoPanel(props: P) {
      renderCounts[name] += 1;
      return <Inner {...props} />;
    });
    return Wrapped as unknown as ComponentType<P>;
  }
  const Plain = comp as ComponentType<P>;
  return function InstrumentedPlainPanel(props: P) {
    renderCounts[name] += 1;
    return <Plain {...props} />;
  };
}

vi.mock('./MasterStickyHeader', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./MasterStickyHeader')>();
  return {
    ...actual,
    MasterStickyHeader: instrumentPanel(
      'MasterStickyHeader',
      actual.MasterStickyHeader,
    ),
  };
});

vi.mock('./SceneClockPanel', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./SceneClockPanel')>();
  return {
    ...actual,
    SceneClockPanel: instrumentPanel('SceneClockPanel', actual.SceneClockPanel),
  };
});

vi.mock('./SceneJournalPanel', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./SceneJournalPanel')>();
  return {
    ...actual,
    SceneJournalPanel: instrumentPanel(
      'SceneJournalPanel',
      actual.SceneJournalPanel,
    ),
  };
});

vi.mock('./WildManualPanel', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./WildManualPanel')>();
  return {
    ...actual,
    WildManualPanel: instrumentPanel('WildManualPanel', actual.WildManualPanel),
  };
});

vi.mock('./NpcRosterPanel', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./NpcRosterPanel')>();
  const actualRecord = actual as Record<string, unknown>;
  return {
    ...actual,
    NpcRosterPanel: instrumentPanel('NpcRosterPanel', actual.NpcRosterPanel),
    ...(actualRecord.MemoNpcRosterPanel
      ? {
          MemoNpcRosterPanel: instrumentPanel(
            'NpcRosterPanel',
            actualRecord.MemoNpcRosterPanel,
          ),
        }
      : {}),
  };
});

vi.mock('./ToolkitRequestsPanel', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./ToolkitRequestsPanel')>();
  return {
    ...actual,
    ToolkitRequestsPanel: instrumentPanel(
      'ToolkitRequestsPanel',
      actual.ToolkitRequestsPanel,
    ),
  };
});

vi.mock('./PlayersRosterPanel', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./PlayersRosterPanel')>();
  const actualRecord = actual as Record<string, unknown>;
  return {
    ...actual,
    PlayersRosterPanel: instrumentPanel(
      'PlayersRosterPanel',
      actual.PlayersRosterPanel,
    ),
    ...(actualRecord.MemoPlayersRosterPanel
      ? {
          MemoPlayersRosterPanel: instrumentPanel(
            'PlayersRosterPanel',
            actualRecord.MemoPlayersRosterPanel,
          ),
        }
      : {}),
  };
});

import { MasterTab } from '../MasterTab';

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

  set textContent(value: string) {
    if (this.nodeType === 3) {
      this.nodeValue = value;
      return;
    }
    for (const child of this.childNodes) {
      child.parentNode = null;
    }
    this.childNodes = [];
    if (value !== '') {
      this.appendChild(new MinimalText(value, this.ownerDocument));
    }
  }

  appendChild<T extends MinimalNode>(child: T): T {
    if (child.parentNode) {
      child.parentNode.removeChild(child);
    }
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  insertBefore<T extends MinimalNode>(
    newNode: T,
    refNode: MinimalNode | null,
  ): T {
    if (!refNode) return this.appendChild(newNode);
    if (newNode.parentNode) {
      newNode.parentNode.removeChild(newNode);
    }
    const idx = this.childNodes.indexOf(refNode);
    if (idx < 0) return this.appendChild(newNode);
    newNode.parentNode = this;
    this.childNodes.splice(idx, 0, newNode);
    return newNode;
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
  constructor(data: string, ownerDocument: MinimalDocument | null) {
    super(3, '#text', ownerDocument);
    this.nodeValue = data;
  }
}

class MinimalElement extends MinimalNode {
  tagName: string;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  attributes = new Map<string, string>();
  style: Record<string, string> = {};
  value = '';
  defaultValue = '';
  checked = false;
  selected = false;
  disabled = false;
  type = '';
  className = '';
  id = '';
  listeners = new Map<string, Set<(...args: unknown[]) => void>>();

  get options(): MinimalElement[] {
    const out: MinimalElement[] = [];
    const walk = (node: MinimalNode) => {
      for (const child of node.childNodes) {
        if (child instanceof MinimalElement) {
          if (child.tagName === 'OPTION') out.push(child);
          else if (child.tagName === 'OPTGROUP') walk(child);
        }
      }
    };
    walk(this);
    return out;
  }

  constructor(tagName: string, ownerDocument: MinimalDocument | null) {
    super(1, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
  }

  setAttribute(name: string, value: string): void {
    const str = String(value);
    this.attributes.set(name, str);
    if (name === 'id') this.id = str;
    if (name === 'class') this.className = str;
    if (name === 'value') this.value = str;
    if (name === 'type') this.type = str;
    if (name === 'disabled') this.disabled = true;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
    if (name === 'disabled') this.disabled = false;
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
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

  focus(): void {
    // no-op
  }

  scrollIntoView(): void {
    // no-op
  }
}

class MinimalDocument extends MinimalNode {
  documentElement: MinimalElement;
  body: MinimalElement;
  defaultView: unknown;

  constructor() {
    super(9, '#document', null);
    this.ownerDocument = this;
    this.documentElement = new MinimalElement('html', this);
    this.body = new MinimalElement('body', this);
    this.documentElement.appendChild(this.body);
    this.appendChild(this.documentElement);
  }

  createElement(tagName: string): MinimalElement {
    return new MinimalElement(tagName, this);
  }

  createElementNS(_ns: string, tagName: string): MinimalElement {
    return new MinimalElement(tagName, this);
  }

  createTextNode(text: string): MinimalText {
    return new MinimalText(text, this);
  }

  createComment(text: string): MinimalNode {
    const node = new MinimalNode(8, '#comment', this);
    node.nodeValue = text;
    return node;
  }

  getElementById(id: string): MinimalElement | null {
    const walk = (node: MinimalNode): MinimalElement | null => {
      if (node instanceof MinimalElement && node.id === id) return node;
      for (const child of node.childNodes) {
        const hit = walk(child);
        if (hit) return hit;
      }
      return null;
    };
    return walk(this.body);
  }

  addEventListener(): void {
    // no-op
  }

  removeEventListener(): void {
    // no-op
  }
}

function installMinimalDom() {
  const doc = new MinimalDocument();
  const win: Record<string, unknown> = {
    document: doc,
    navigator: { userAgent: 'node-test', clipboard: { writeText: vi.fn() } },
    Element: MinimalElement,
    HTMLElement: MinimalElement,
    HTMLIFrameElement: class MinimalIFrameElement {},
    SVGElement: MinimalElement,
    HTMLInputElement: MinimalElement,
    HTMLTextAreaElement: MinimalElement,
    HTMLSelectElement: MinimalElement,
    Node: MinimalNode,
    Event: class Event {
      type: string;
      constructor(type: string) {
        this.type = type;
      }
    },
    CustomEvent: class CustomEvent {
      type: string;
      detail: unknown;
      constructor(type: string, init?: { detail?: unknown }) {
        this.type = type;
        this.detail = init?.detail;
      }
    },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(() => true),
    requestAnimationFrame: (cb: () => void) => {
      cb();
      return 1;
    },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  };
  win.window = win;
  win.self = win;
  doc.defaultView = win;

  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const prevAct = (globalThis as Record<string, unknown>)
    .IS_REACT_ACT_ENVIRONMENT;

  (globalThis as Record<string, unknown>).window = win;
  (globalThis as Record<string, unknown>).document = doc;
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

  const container = doc.createElement('div');
  doc.body.appendChild(container);
  let root: Root | null = null;

  return {
    container,
    async mount(element: React.ReactNode) {
      root = createRoot(container as unknown as Element);
      await act(async () => {
        root?.render(element);
      });
      // Flush lazy-loaded panels inside Suspense
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    },
    cleanup() {
      if (root) {
        act(() => {
          root?.unmount();
        });
        root = null;
      }
      (globalThis as Record<string, unknown>).window = prevWindow;
      (globalThis as Record<string, unknown>).document = prevDocument;
      (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT =
        prevAct;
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

async function flushSuspense(rounds = 4): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 25));
    });
  }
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
  await flushSuspense();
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

const PIKACHU_SPECIES: PokemonSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 3,
  attributes: {
    strength: { min: 1, max: 4 },
    dexterity: { min: 2, max: 5 },
    vitality: { min: 1, max: 4 },
    special: { min: 2, max: 5 },
    insight: { min: 1, max: 4 },
  },
  suggestedRank: 'starter',
  evolutiveStage: 'First',
  evolutionInfoIt: '',
  heightM: 0.4,
  weightKg: 6.0,
  abilities: ['static'],
  descriptionIt: 'Test species.',
  learnset: [],
};

const TEST_GAME_DATA: GameData = {
  pokedex: [PIKACHU_SPECIES],
  speciesMap: { pikachu: PIKACHU_SPECIES },
  moves: [],
  movesMap: {},
  typeChart: {} as GameData['typeChart'],
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
};

const initialGameState = useGameStore.getState();
const initialRoomState = useRoomStore.getState();

afterEach(() => {
  useGameStore.setState(initialGameState, true);
  useRoomStore.setState(initialRoomState, true);
  resetLanguageStoreForTests();
  for (const key of Object.keys(renderCounts) as Array<
    keyof typeof renderCounts
  >) {
    renderCounts[key] = 0;
  }
});

describe('MasterTab memoized panel render isolation', () => {
  it('eliminates {...ctrl} spreads and ctrl={ctrl} full-context bindings in MasterTab.tsx', () => {
    expect(masterTabSource).not.toMatch(/\{\.\.\.ctrl\}/);
    expect(masterTabSource).not.toMatch(/ctrl=\{ctrl\}/);
  });

  it('wraps all 16 Master panel components and all 3 live bridges in React.memo', async () => {
    const REACT_MEMO_TYPE = Symbol.for('react.memo');
    const [
      stickyHeaderMod,
      sceneClockMod,
      sceneExtendedMod,
      sceneJournalMod,
      wildManualMod,
      wildHabitatMod,
      wildSavedMod,
      npcRosterMod,
      npcEditorMod,
      toolkitRequestsMod,
      toolkitGeneratorsMod,
      toolkitBackupMod,
      playersRosterMod,
      playersGiftMod,
      playersRewardsMod,
      liveTradeMod,
    ] = await Promise.all([
      import('./MasterStickyHeader'),
      import('./SceneClockPanel'),
      import('./SceneExtendedPanel'),
      import('./SceneJournalPanel'),
      import('./WildManualPanel'),
      import('./WildHabitatPanel'),
      import('./WildSavedPanel'),
      import('./NpcRosterPanel'),
      import('./NpcEditorPanel'),
      import('./ToolkitRequestsPanel'),
      import('./ToolkitGeneratorsPanel'),
      import('./ToolkitBackupPanel'),
      import('./PlayersRosterPanel'),
      import('./PlayersGiftPanel'),
      import('./PlayersRewardsPanel'),
      import('./LiveTradeSection'),
    ]);

    const memoizedPanels: Array<[string, unknown]> = [
      ['MasterStickyHeader', stickyHeaderMod.MasterStickyHeader],
      ['SceneClockPanel', sceneClockMod.SceneClockPanel],
      ['SceneExtendedPanel', sceneExtendedMod.SceneExtendedPanel],
      ['SceneJournalPanel', sceneJournalMod.SceneJournalPanel],
      ['WildManualPanel', wildManualMod.WildManualPanel],
      ['WildHabitatPanel', wildHabitatMod.WildHabitatPanel],
      ['WildSavedPanel', wildSavedMod.WildSavedPanel],
      ['MemoNpcRosterPanel', npcRosterMod.MemoNpcRosterPanel],
      ['NpcEditorPanel', npcEditorMod.NpcEditorPanel],
      ['ToolkitRequestsPanel', toolkitRequestsMod.ToolkitRequestsPanel],
      ['MemoToolkitGeneratorsPanel', toolkitGeneratorsMod.MemoToolkitGeneratorsPanel],
      ['ToolkitBackupPanel', toolkitBackupMod.ToolkitBackupPanel],
      ['MemoPlayersRosterPanel', playersRosterMod.MemoPlayersRosterPanel],
      ['PlayersGiftPanel', playersGiftMod.PlayersGiftPanel],
      ['PlayersRewardsPanel', playersRewardsMod.PlayersRewardsPanel],
      ['LiveTradeSection', liveTradeMod.LiveTradeSection],
    ];

    for (const [name, comp] of memoizedPanels) {
      expect(
        (comp as { $$typeof?: symbol }).$$typeof,
        `${name} must be wrapped in React.memo`,
      ).toBe(REACT_MEMO_TYPE);
    }

    expect(masterTabSource).toMatch(
      /const LivePlayersRosterPanel = memo\(/,
    );
    expect(masterTabSource).toMatch(
      /const LivePlayersGiftPanel = memo\(/,
    );
    expect(masterTabSource).toMatch(
      /const LiveTradeSectionBridge = memo\(/,
    );
  });

  it('isolates keystrokes in SceneJournalPanel so MasterStickyHeader and sibling open panels skip re-rendering (50 keystrokes)', async () => {
    const dom = installMinimalDom();
    let profilerCommits = 0;
    let totalActualDurationMs = 0;
    let measuring = false;

    const onRender: ProfilerOnRenderCallback = (
      _id,
      _phase,
      actualDuration,
    ) => {
      if (measuring) {
        profilerCommits += 1;
        totalActualDurationMs += actualDuration;
      }
    };

    try {
      await dom.mount(
        <Profiler id="MasterTab" onRender={onRender}>
          <MasterTab data={TEST_GAME_DATA} />
        </Profiler>,
      );

      // Expand all 5 accordions via MasterStickyHeader's expandAllAccordions button
      const expandAllBtn = findAllElements(
        dom.container,
        (el) =>
          el.tagName === 'BUTTON' &&
          (el.textContent.includes('Espandi') ||
            el.textContent.includes('Expand')),
      )[0];
      expect(expandAllBtn).toBeDefined();
      await clickElementAsync(expandAllBtn!);

      // Switch Scene accordion sub-tab to Journal so SceneJournalPanel is mounted
      const journalTabBtn = findAllElements(
        dom.container,
        (el) =>
          el.tagName === 'BUTTON' &&
          el.getAttribute('role') === 'tab' &&
          (el.textContent.includes('Diario') ||
            el.textContent.includes('Journal')),
      )[0];
      expect(journalTabBtn).toBeDefined();
      await clickElementAsync(journalTabBtn!);

      // Confirm all 5 accordion panels + sticky header are mounted
      expect(renderCounts.MasterStickyHeader).toBeGreaterThan(0);
      expect(renderCounts.SceneJournalPanel).toBeGreaterThan(0);
      expect(renderCounts.WildManualPanel).toBeGreaterThan(0);
      expect(renderCounts.NpcRosterPanel).toBeGreaterThan(0);
      expect(renderCounts.ToolkitRequestsPanel).toBeGreaterThan(0);
      expect(renderCounts.PlayersRosterPanel).toBeGreaterThan(0);

      // Locate the SceneJournalPanel new entry title input
      const titleInput = findAllElements(
        dom.container,
        (el) =>
          el.tagName === 'INPUT' &&
          (el.getAttribute('placeholder')?.includes('Titolo') ||
            el.getAttribute('placeholder')?.includes('Title') ||
            el.getAttribute('aria-label')?.includes('Titolo') ||
            el.getAttribute('aria-label')?.includes('Title') ||
            false),
      )[0];
      expect(titleInput).toBeDefined();

      // Snapshot render counts before typing
      const before = { ...renderCounts };
      measuring = true;

      for (let i = 1; i <= 50; i += 1) {
        changeInputValue(titleInput!, `Session note ${i}`);
      }

      measuring = false;
      const deltas = {
        MasterStickyHeader:
          renderCounts.MasterStickyHeader - before.MasterStickyHeader,
        SceneJournalPanel:
          renderCounts.SceneJournalPanel - before.SceneJournalPanel,
        WildManualPanel: renderCounts.WildManualPanel - before.WildManualPanel,
        NpcRosterPanel: renderCounts.NpcRosterPanel - before.NpcRosterPanel,
        ToolkitRequestsPanel:
          renderCounts.ToolkitRequestsPanel - before.ToolkitRequestsPanel,
        PlayersRosterPanel:
          renderCounts.PlayersRosterPanel - before.PlayersRosterPanel,
      };

      // Only SceneJournalPanel should re-render across the 50 keystrokes
      expect(profilerCommits).toBe(50);
      expect(totalActualDurationMs).toBeGreaterThanOrEqual(0);
      expect(deltas.SceneJournalPanel).toBe(50);
      expect(deltas.MasterStickyHeader).toBe(0);
      expect(deltas.WildManualPanel).toBe(0);
      expect(deltas.NpcRosterPanel).toBe(0);
      expect(deltas.ToolkitRequestsPanel).toBe(0);
      expect(deltas.PlayersRosterPanel).toBe(0);
    } finally {
      dom.cleanup();
    }
  });
});
