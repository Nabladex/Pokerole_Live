import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  calculateDerivedStats,
  generateWildPokemon,
  rerollWildMoves,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import type { MoveData, PokemonInstance, PokemonSpecies } from '../../types';
import { WildManualPanel, type WildManualPanelProps } from './WildManualPanel';
import useMasterTabControllerSource from './useMasterTabController.ts?raw';

function makeMove(
  id: string,
  name: string,
  nameIt: string,
  type: MoveData['type'],
  power: number,
): MoveData {
  return {
    id,
    name,
    nameIt,
    type,
    category: power > 0 ? 'Special' : 'Support',
    power,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    target: 'single',
    effectIt: '',
  };
}

const MOVES_LIST: MoveData[] = [
  makeMove('shadow-ball', 'Shadow Ball', 'Palla Ombra', 'Ghost', 3),
  makeMove('sludge-bomb', 'Sludge Bomb', 'Fangobomba', 'Poison', 3),
  makeMove('hypnosis', 'Hypnosis', 'Ipnosi', 'Psychic', 0),
  makeMove('dream-eater', 'Dream Eater', 'Mangiasogni', 'Psychic', 4),
  makeMove('destiny-bond', 'Destiny Bond', 'Destinobbligato', 'Ghost', 0),
  makeMove('night-shade', 'Night Shade', 'Ombra Notturna', 'Ghost', 2),
  makeMove('hex', 'Hex', 'Sciagura', 'Ghost', 2),
  makeMove('thunderbolt', 'Thunderbolt', 'Fulmine', 'Electric', 3),
  makeMove('thunder-wave', 'Thunder Wave', 'Tuononda', 'Electric', 0),
];

const MOVES_MAP: Record<string, MoveData> = Object.fromEntries(
  MOVES_LIST.map((m) => [m.id, m]),
);

const GENGAR_SPECIES: PokemonSpecies = {
  id: 'gengar',
  dexNumber: 94,
  name: 'Gengar',
  types: ['Ghost', 'Poison'],
  baseHp: 4,
  attributes: {
    strength: { min: 2, max: 5 },
    dexterity: { min: 3, max: 6 },
    vitality: { min: 2, max: 5 },
    special: { min: 3, max: 7 },
    insight: { min: 2, max: 5 },
  },
  suggestedRank: 'expert',
  evolutiveStage: 'Final',
  evolutionInfoIt: '',
  heightM: 1.5,
  weightKg: 40.5,
  abilities: ['levitate', 'cursed-body'],
  descriptionIt: 'Test Gengar.',
  learnset: [
    { moveId: 'hypnosis', rank: 'starter' },
    { moveId: 'night-shade', rank: 'starter' },
    { moveId: 'hex', rank: 'standard' },
    { moveId: 'shadow-ball', rank: 'advanced' },
    { moveId: 'sludge-bomb', rank: 'advanced' },
    { moveId: 'dream-eater', rank: 'expert' },
    { moveId: 'destiny-bond', rank: 'expert' },
  ],
};

const TEST_GAME_DATA: GameData = {
  pokedex: [GENGAR_SPECIES],
  speciesMap: { gengar: GENGAR_SPECIES },
  moves: MOVES_LIST,
  movesMap: MOVES_MAP,
  typeChart: {
    Ghost: { nameIt: 'Spettro', color: '#705898', resistances: [], weaknesses: [], immunities: [] },
    Poison: { nameIt: 'Veleno', color: '#A040A0', resistances: [], weaknesses: [], immunities: [] },
    Psychic: { nameIt: 'Psico', color: '#F85888', resistances: [], weaknesses: [], immunities: [] },
    Electric: { nameIt: 'Elettro', color: '#F8D030', resistances: [], weaknesses: [], immunities: [] },
  } as unknown as GameData['typeChart'],
  abilities: [
    { id: 'levitate', name: 'Levitate', nameIt: 'Levitazione', descriptionIt: '', effectIt: '' },
    { id: 'cursed-body', name: 'Cursed Body', nameIt: 'Corpofunesto', descriptionIt: '', effectIt: '' },
  ],
  abilitiesMap: {
    levitate: { id: 'levitate', name: 'Levitate', nameIt: 'Levitazione', descriptionIt: '', effectIt: '' },
    'cursed-body': { id: 'cursed-body', name: 'Cursed Body', nameIt: 'Corpofunesto', descriptionIt: '', effectIt: '' },
  },
  items: [
    { id: 'black-sludge', nameIt: 'Fangopece', category: 'held', price: 1000, effectIt: '' },
  ],
  itemsMap: {
    'black-sludge': { id: 'black-sludge', nameIt: 'Fangopece', category: 'held', price: 1000, effectIt: '' },
  },
};

function makeWildPreview(): PokemonInstance {
  const wild = generateWildPokemon(
    GENGAR_SPECIES,
    'expert',
    MOVES_MAP,
    { archetype: 'special', nickname: 'Gengar Ombra', isAlpha: true },
    () => 0.25,
  );
  wild.attributes.insight = 2; // maxKnownMoves = 5
  wild.abilityId = 'levitate';
  wild.heldItem = 'black-sludge';
  wild.specialWildTag = 'boss';
  wild.knownMoveIds = [
    'shadow-ball',
    'sludge-bomb',
    'hypnosis',
    'dream-eater',
    'destiny-bond',
  ];
  return wild;
}

function makeProps(
  preview: PokemonInstance,
  overrides: Partial<WildManualPanelProps> = {},
): WildManualPanelProps {
  const previewDerived = calculateDerivedStats(preview, GENGAR_SPECIES, 'videogame');
  return {
    activeDefenseMode: 'videogame',
    archetype: 'special',
    data: TEST_GAME_DATA,
    handleGenerate: vi.fn(async () => {}),
    handleSaveWild: vi.fn(async () => true),
    handleSendWildToArena: vi.fn(async () => true),
    isActionBusy: () => false,
    isAlpha: true,
    nickname: 'Gengar Ombra',
    preview,
    previewDerived,
    previewSpecies: GENGAR_SPECIES,
    rank: 'expert',
    savedNotice: null,
    setArchetype: vi.fn(),
    setIsAlpha: vi.fn(),
    setNickname: vi.fn(),
    setPreview: vi.fn(),
    setRank: vi.fn(),
    setSpecialWildTag: vi.fn(),
    setSpeciesId: vi.fn(),
    specialWildTag: 'boss',
    speciesId: 'gengar',
    ...overrides,
  };
}

function createMiniDom() {
  class MiniNode {
    nodeType: number;
    nodeName: string;
    parentNode: MiniNode | null = null;
    childNodes: MiniNode[] = [];
    ownerDocument: MiniDocument;
    constructor(nodeType: number, nodeName: string, ownerDocument: MiniDocument) {
      this.nodeType = nodeType;
      this.nodeName = nodeName;
      this.ownerDocument = ownerDocument;
    }
    get firstChild(): MiniNode | null {
      return this.childNodes[0] ?? null;
    }
    get lastChild(): MiniNode | null {
      return this.childNodes[this.childNodes.length - 1] ?? null;
    }
    get nextSibling(): MiniNode | null {
      if (!this.parentNode) return null;
      const idx = this.parentNode.childNodes.indexOf(this);
      return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
    }
    appendChild(child: MiniNode): MiniNode {
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    insertBefore(child: MiniNode, before: MiniNode | null): MiniNode {
      if (!before) return this.appendChild(child);
      if (child.parentNode) child.parentNode.removeChild(child);
      const idx = this.childNodes.indexOf(before);
      child.parentNode = this;
      if (idx < 0) this.childNodes.push(child);
      else this.childNodes.splice(idx, 0, child);
      return child;
    }
    removeChild(child: MiniNode): MiniNode {
      const idx = this.childNodes.indexOf(child);
      if (idx >= 0) this.childNodes.splice(idx, 1);
      child.parentNode = null;
      return child;
    }
  }
  class MiniText extends MiniNode {
    nodeValue: string;
    constructor(text: string, ownerDocument: MiniDocument) {
      super(3, '#text', ownerDocument);
      this.nodeValue = text;
    }
  }
  class MiniComment extends MiniNode {
    nodeValue: string;
    constructor(text: string, ownerDocument: MiniDocument) {
      super(8, '#comment', ownerDocument);
      this.nodeValue = text;
    }
  }
  class MiniElement extends MiniNode {
    tagName: string;
    namespaceURI = 'http://www.w3.org/1999/xhtml';
    style: Record<string, string> = {};
    attributes = new Map<string, string>();
    value = '';
    checked = false;
    disabled = false;
    type = '';
    options: MiniElement[] = [];
    constructor(tagName: string, ownerDocument: MiniDocument) {
      super(1, tagName.toUpperCase(), ownerDocument);
      this.tagName = tagName.toUpperCase();
    }
    setAttribute(name: string, value: string): void {
      this.attributes.set(name, String(value));
    }
    setAttributeNS(_ns: string | null, name: string, value: string): void {
      this.attributes.set(name, String(value));
    }
    removeAttribute(name: string): void {
      this.attributes.delete(name);
    }
    getAttribute(name: string): string | null {
      return this.attributes.get(name) ?? null;
    }
    addEventListener(): void {}
    removeEventListener(): void {}
    focus(): void {}
    blur(): void {}
    scrollIntoView(): void {}
    set textContent(val: string) {
      this.childNodes = val
        ? [new MiniText(String(val), this.ownerDocument)]
        : [];
    }
    get textContent(): string {
      return this.childNodes
        .map((c) =>
          c instanceof MiniText
            ? c.nodeValue
            : c instanceof MiniElement
              ? c.textContent
              : '',
        )
        .join('');
    }
  }
  class MiniIFrameElement extends MiniElement {}
  class MiniDocument extends MiniNode {
    body: MiniElement;
    documentElement: MiniElement;
    defaultView: unknown = null;
    activeElement: MiniElement | null = null;
    constructor() {
      super(9, '#document', null as unknown as MiniDocument);
      this.ownerDocument = this;
      this.documentElement = new MiniElement('html', this);
      this.body = new MiniElement('body', this);
      this.documentElement.appendChild(this.body);
    }
    createElement(tag: string): MiniElement {
      return new MiniElement(tag, this);
    }
    createElementNS(_ns: string, tag: string): MiniElement {
      return new MiniElement(tag, this);
    }
    createTextNode(text: string): MiniText {
      return new MiniText(text, this);
    }
    createComment(text: string): MiniComment {
      return new MiniComment(text, this);
    }
    addEventListener(): void {}
    removeEventListener(): void {}
  }

  const doc = new MiniDocument();
  const win = {
    document: doc,
    addEventListener: () => {},
    removeEventListener: () => {},
    navigator: { userAgent: 'vitest' },
    HTMLIFrameElement: MiniIFrameElement,
  };
  doc.defaultView = win;

  const findElements = (
    root: MiniNode,
    predicate: (el: MiniElement) => boolean,
  ): MiniElement[] => {
    const out: MiniElement[] = [];
    const visit = (node: MiniNode) => {
      if (node instanceof MiniElement && predicate(node)) out.push(node);
      for (const child of node.childNodes) visit(child);
    };
    visit(root);
    return out;
  };

  const getReactProps = (el: MiniElement): Record<string, unknown> => {
    const propsKey = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
    if (!propsKey) return {};
    return (el as unknown as Record<string, Record<string, unknown>>)[propsKey] ?? {};
  };

  return {
    doc,
    win,
    MiniNode,
    MiniElement,
    MiniIFrameElement,
    findElements,
    getReactProps,
  };
}

describe('WildManualPanel inline move editor & reroll', () => {
  it('renders editable move rows with remove buttons, soft cap badge, Cambia Mosse, and Aggiungi Mossa', () => {
    const preview = makeWildPreview();
    const html = renderToStaticMarkup(<WildManualPanel {...makeProps(preview)} />);

    expect(html).toContain('Palla Ombra');
    expect(html).toContain('Fangobomba');
    expect(html).toContain('Ipnosi');
    expect(html).toContain('Pot 3');
    expect(html).toContain('Pot -');
    expect(html).toContain('5 / 5');
    expect(html).not.toContain('Override Master');
    expect(html).toContain('Cambia Mosse');
    expect(html).toContain('Aggiungi Mossa');
    expect(html).toContain('aria-label="Rimuovi Palla Ombra"');
  });

  it('displays non-blocking amber soft cap warning when knownMoveIds exceeds Insight + 3', () => {
    const preview = makeWildPreview();
    preview.knownMoveIds = [...preview.knownMoveIds, 'thunderbolt']; // 6 > 5
    const html = renderToStaticMarkup(<WildManualPanel {...makeProps(preview)} />);

    expect(html).toContain('6 / 5 (Override Master)');
    expect(html).toContain('Fulmine');
    expect(html).toContain('bg-[var(--pr-chip-gold-bg)]');
  });

  it('supports single-click remove, inline picker toggle/search (IT & EN), Master override cap, reroll, and downstream persistence', () => {
    const {
      doc,
      win,
      MiniNode,
      MiniElement,
      MiniIFrameElement,
      findElements,
      getReactProps,
    } = createMiniDom();

    const g = globalThis as Record<string, unknown>;
    const prev = {
      window: g.window,
      document: g.document,
      Node: g.Node,
      Element: g.Element,
      HTMLElement: g.HTMLElement,
      HTMLIFrameElement: g.HTMLIFrameElement,
      IS_REACT_ACT_ENVIRONMENT: g.IS_REACT_ACT_ENVIRONMENT,
    };
    g.window = win;
    g.document = doc;
    g.Node = MiniNode;
    g.Element = MiniElement;
    g.HTMLElement = MiniElement;
    g.HTMLIFrameElement = MiniIFrameElement;
    g.IS_REACT_ACT_ENVIRONMENT = true;

    const saveSpy = vi.fn(async (_pkmn: PokemonInstance) => true);
    const arenaSpy = vi.fn(async (_pkmn: PokemonInstance) => true);
    let latestPreview: PokemonInstance | null = null;

    function StatefulHarness() {
      const [preview, setPreview] = useState<PokemonInstance | null>(() =>
        makeWildPreview(),
      );
      latestPreview = preview;
      return (
        <WildManualPanel
          {...makeProps(preview ?? makeWildPreview(), {
            preview,
            previewDerived: preview
              ? calculateDerivedStats(preview, GENGAR_SPECIES, 'videogame')
              : null,
            setPreview,
            handleSaveWild: saveSpy,
            handleSendWildToArena: arenaSpy,
          })}
        />
      );
    }

    const container = doc.createElement('div');
    doc.body.appendChild(container);
    let root: Root | null = null;

    try {
      act(() => {
        root = createRoot(container as unknown as Element);
        root.render(<StatefulHarness />);
      });

      // 1. Single-click remove 'hypnosis'
      const removeHypnosisBtn = findElements(
        container,
        (el) =>
          el.tagName === 'BUTTON' &&
          el.getAttribute('aria-label') === 'Rimuovi Ipnosi',
      )[0];
      expect(removeHypnosisBtn).toBeDefined();
      act(() => {
        (getReactProps(removeHypnosisBtn!).onClick as () => void)();
      });
      expect(latestPreview!.knownMoveIds).not.toContain('hypnosis');
      expect(latestPreview!.knownMoveIds).toHaveLength(4);

      // 2. Open '+ Aggiungi Mossa' picker
      const openPickerBtn = findElements(
        container,
        (el) =>
          el.tagName === 'BUTTON' && el.textContent.includes('Aggiungi Mossa'),
      )[0];
      expect(openPickerBtn).toBeDefined();
      act(() => {
        (getReactProps(openPickerBtn!).onClick as () => void)();
      });

      // 3. Verify Lista Specie (7) vs Tutte le Mosse (9)
      const speciesBtn = findElements(
        container,
        (el) =>
          el.tagName === 'BUTTON' && el.textContent.includes('Lista Specie (7)'),
      )[0];
      const allBtn = findElements(
        container,
        (el) =>
          el.tagName === 'BUTTON' &&
          el.textContent.includes('Tutte le Mosse (9)'),
      )[0];
      expect(speciesBtn).toBeDefined();
      expect(allBtn).toBeDefined();
      expect(container.textContent).not.toContain('Fulmine');

      // 4. Switch to Tutte le Mosse and search by English name "Thunderbolt"
      act(() => {
        (getReactProps(allBtn!).onClick as () => void)();
      });
      const searchInput = findElements(
        container,
        (el) =>
          el.tagName === 'INPUT' &&
          (el.getAttribute('placeholder') ?? '').includes('Cerca mossa'),
      )[0];
      expect(searchInput).toBeDefined();
      act(() => {
        (
          getReactProps(searchInput!).onChange as (e: {
            target: { value: string };
          }) => void
        )({ target: { value: 'Thunderbolt' } });
      });

      const addFulmineBtn = findElements(
        container,
        (el) => el.tagName === 'BUTTON' && el.textContent.trim() === '+ Aggiungi',
      )[0];
      expect(addFulmineBtn).toBeDefined();
      expect(container.textContent).toContain('Fulmine');
      act(() => {
        (getReactProps(addFulmineBtn!).onClick as () => void)();
      });
      expect(latestPreview!.knownMoveIds).toContain('thunderbolt');

      // 5. Search by Italian name "Tuononda" and add it to exceed Insight + 3 (6 / 5)
      act(() => {
        (
          getReactProps(searchInput!).onChange as (e: {
            target: { value: string };
          }) => void
        )({ target: { value: 'Tuononda' } });
      });
      const addTuonondaBtn = findElements(
        container,
        (el) => el.tagName === 'BUTTON' && el.textContent.trim() === '+ Aggiungi',
      )[0];
      expect(addTuonondaBtn).toBeDefined();
      act(() => {
        (getReactProps(addTuonondaBtn!).onClick as () => void)();
      });
      expect(latestPreview!.knownMoveIds).toContain('thunder-wave');
      expect(latestPreview!.knownMoveIds).toHaveLength(6);
      expect(container.textContent).toContain('6 / 5 (Override Master)');

      // 6. Save and Send to Arena receive exact customized knownMoveIds
      const saveBtn = findElements(
        container,
        (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Salva',
      )[0];
      const arenaBtn = findElements(
        container,
        (el) =>
          el.tagName === 'BUTTON' &&
          el.textContent.includes("Invia nell'Arena come Nemico"),
      )[0];
      expect(saveBtn).toBeDefined();
      expect(arenaBtn).toBeDefined();
      act(() => {
        (getReactProps(saveBtn!).onClick as () => void)();
        (getReactProps(arenaBtn!).onClick as () => void)();
      });

      const expectedCustomMoves = [
        'shadow-ball',
        'sludge-bomb',
        'dream-eater',
        'destiny-bond',
        'thunderbolt',
        'thunder-wave',
      ];
      expect(saveSpy).toHaveBeenCalledWith(
        expect.objectContaining({ knownMoveIds: expectedCustomMoves }),
      );
      expect(arenaSpy).toHaveBeenCalledWith(
        expect.objectContaining({ knownMoveIds: expectedCustomMoves }),
      );

      // 7. Clicking 'Cambia Mosse' replaces knownMoveIds while preserving manual edits
      const rerollBtn = findElements(
        container,
        (el) =>
          el.tagName === 'BUTTON' && el.textContent.includes('Cambia Mosse'),
      )[0];
      expect(rerollBtn).toBeDefined();
      act(() => {
        (getReactProps(rerollBtn!).onClick as () => void)();
      });
      expect(latestPreview!.knownMoveIds).toHaveLength(5);
      expect(latestPreview!.abilityId).toBe('levitate');
      expect(latestPreview!.heldItem).toBe('black-sludge');
      expect(latestPreview!.isAlpha).toBe(true);
      expect(latestPreview!.specialWildTag).toBe('boss');
      expect(latestPreview!.attributes.insight).toBe(2);
    } finally {
      act(() => {
        root?.unmount();
      });
      g.window = prev.window;
      g.document = prev.document;
      g.Node = prev.Node;
      g.Element = prev.Element;
      g.HTMLElement = prev.HTMLElement;
      g.HTMLIFrameElement = prev.HTMLIFrameElement;
      g.IS_REACT_ACT_ENVIRONMENT = prev.IS_REACT_ACT_ENVIRONMENT;
    }
  });

  it('hydrates previewSpecies details in useMasterTabController using ensureSpeciesDetails and resolveSpeciesWithDetails', () => {
    expect(useMasterTabControllerSource).toContain('useSpeciesDetails(previewSpeciesId)');
    expect(useMasterTabControllerSource).toContain('ensureSpeciesDetails([previewSpeciesId])');
    expect(useMasterTabControllerSource).toContain('resolveSpeciesWithDetails(coreSp');
    expect(useMasterTabControllerSource).toContain('handleRerollPreviewMoves');
    expect(typeof rerollWildMoves).toBe('function');
  });
});
