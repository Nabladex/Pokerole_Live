import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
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

import {
  STATUS_LABELS_IT,
  calculateDerivedStats,
  normalizeTrainer,
} from '../engine';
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
import { itMessages } from '../i18n/it';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type { ItemData, PokemonInstance, PokemonSpecies } from '../types';
import { ShopBagDialog } from './ShopBagDialog';
import shopBagDialogSource from './ShopBagDialog.tsx?raw';
import { EditorIdentitySection } from './team/EditorIdentitySection';
import type { TeamTabCtx } from './team/useTeamTabController';

function createDefaultTrainer() {
  return normalizeTrainer({});
}

function isPartyChipSelected(html: string, pokemonId: string): boolean {
  const re = new RegExp(
    `<button[^>]*aria-pressed="true"[^>]*data-party-chip-id="${pokemonId}"|<button[^>]*data-party-chip-id="${pokemonId}"[^>]*aria-pressed="true"`,
  );
  return re.test(html);
}

const SPECIES_PIKACHU: PokemonSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 4,
  attributes: {
    strength: { min: 1, max: 4 },
    dexterity: { min: 2, max: 5 },
    vitality: { min: 1, max: 4 },
    special: { min: 2, max: 5 },
    insight: { min: 1, max: 4 },
  },
  abilities: ['static'],
  suggestedRank: 'starter',
  evolutiveStage: 'Second',
  descriptionIt: 'Pokémon Topo Elettrico.',
  heightM: 0.4,
  weightKg: 6,
  evolutionInfoIt: 'Evolve con Pietratuono',
  learnset: [],
};

const SPECIES_RAICHU: PokemonSpecies = {
  ...SPECIES_PIKACHU,
  id: 'raichu',
  dexNumber: 26,
  name: 'Raichu',
  baseHp: 5,
  evolutiveStage: 'Final',
  evolutionInfoIt: '',
};

const SPECIES_BULBASAUR: PokemonSpecies = {
  ...SPECIES_PIKACHU,
  id: 'bulbasaur',
  dexNumber: 1,
  name: 'Bulbasaur',
  types: ['Grass', 'Poison'],
  evolutiveStage: 'First',
  evolutionInfoIt: 'Medio',
};

const ITEMS: ItemData[] = [
  {
    id: 'pozione',
    nameIt: 'Pozione',
    category: 'healing',
    price: 300,
    effectIt: 'Cura 2 PS a un Pokémon.',
    healHp: 2,
  },
  {
    id: 'poke-ball',
    nameIt: 'Poké Ball',
    category: 'pokeball',
    price: 200,
    effectIt: 'Sigillo 4 dadi.',
  },
  {
    id: 'pietratuono',
    nameIt: 'Pietratuono',
    category: 'evolution',
    price: 5000,
    effectIt: 'Fa evolvere alcuni Pokémon di tipo Elettro.',
  },
  {
    id: 'avanzi',
    nameIt: 'Avanzi',
    category: 'held',
    price: 4000,
    effectIt: 'Recupera 1 PS a fine round.',
    isHeldUsable: true,
  },
  {
    id: 'calamita',
    nameIt: 'Calamita',
    category: 'held',
    price: 2000,
    effectIt: '+1 dado danno Elettro.',
    isHeldUsable: true,
  },
  {
    id: 'caramella-rara',
    nameIt: 'Caramella Rara',
    category: 'vitamin',
    price: null,
    effectIt: '+1 permanente a un Attributo.',
    isRareCandy: true,
  },
  {
    id: 'baccarancia',
    nameIt: 'Baccarancia',
    category: 'berry',
    price: 100,
    effectIt: 'Cura 1 PS.',
    healHp: 1,
  },
  {
    id: 'mt-fulmine',
    nameIt: 'MT Fulmine',
    category: 'tm',
    price: 3000,
    effectIt: 'Insegna Fulmine a un Pokémon compatibile.',
    teachMoveId: 'fulmine',
    isSingleUse: false,
  },
];

const MOCK_DATA = {
  pokedex: [SPECIES_PIKACHU, SPECIES_RAICHU, SPECIES_BULBASAUR],
  speciesMap: {
    pikachu: SPECIES_PIKACHU,
    raichu: SPECIES_RAICHU,
    bulbasaur: SPECIES_BULBASAUR,
  },
  moves: [],
  movesMap: {},
  abilities: [{ id: 'static', nameIt: 'Statico', effectIt: 'Può paralizzare.' }],
  abilitiesMap: {
    static: { id: 'static', nameIt: 'Statico', effectIt: 'Può paralizzare.' },
  },
  items: ITEMS,
  itemsMap: Object.fromEntries(ITEMS.map((i) => [i.id, i])),
  natures: [],
  naturesMap: {},
} as unknown as GameData;

function makePokemon(
  instanceId: string,
  nickname: string,
  overrides?: Partial<PokemonInstance>,
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'pikachu',
    nickname,
    rank: 'starter',
    currentHp: 3,
    currentWill: 3,
    lethalDamage: 0,
    statuses: [],
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: {
      tough: 1,
      cool: 1,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 0,
      stealth: 1,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    abilityId: 'static',
    nature: 'hardy',
    knownMoveIds: [],
    ...overrides,
  };
}

const initialGameState = useGameStore.getState();

describe('ShopBagDialog streamlined UX and sticky target bar', () => {
  beforeEach(() => {
    setEnMessagesForTests(enMessages);
    setLanguage('it');
    useGameStore.setState(initialGameState, true);
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      playerId: 'player-1',
      roomDoc: null,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      errorMessage: null,
    });
  });

  afterEach(() => {
    resetEnDataOverlayForTests();
    resetEnMessagesForTests();
    resetLanguageStoreForTests();
  });

  it('initializes target from selectedTeamId, shows maxHp/statuses/heldItem + Rimuovi, and keeps Spesa Libera collapsed by default', () => {
    const p1 = makePokemon('pkmn-1', 'Alpha', { currentHp: 5 });
    const p2 = makePokemon('pkmn-2', 'Sparky', {
      currentHp: 3,
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
      heldItem: 'avanzi',
    });
    const maxHp2 = calculateDerivedStats(
      p2,
      SPECIES_PIKACHU,
      'videogame',
      MOCK_DATA.itemsMap,
    ).maxHp;

    useGameStore.setState({
      team: [p1, p2],
      selectedTeamId: 'pkmn-2',
      trainer: {
        ...createDefaultTrainer(),
        money: 2500,
        inventory: { pozione: 2, calamita: 1 },
      },
    });

    const html = renderToStaticMarkup(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'bag',
        openToken: 1,
      }),
    );

    // Preselects selectedTeamId instead of team[0] via inline party chips (no native select)
    expect(html).not.toContain('id="bag-target-pkmn"');
    expect(isPartyChipSelected(html, 'pkmn-2')).toBe(true);
    expect(isPartyChipSelected(html, 'pkmn-1')).toBe(false);
    // Shows currentHp/maxHp, active status chip, held item, and Rimuovi button
    expect(html).toContain(`3/${maxHp2}`);
    expect(html).toContain(STATUS_LABELS_IT.paralysis);
    expect(html).toContain('Avanzi');
    expect(html).toContain('>Rimuovi<');
    // Collapsible Spesa Libera closed by default (form input not rendered)
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('aria-label="Causale spesa libera"');
    // Search input and horizontal scrollable category strip
    expect(html).toContain('aria-label="Cerca oggetti per nome o effetto"');
    expect(html).toContain('flex-nowrap gap-1.5 overflow-x-auto');
  });

  it('safely renders legacy/non-catalog heldItem IDs in ShopBagDialog', () => {
    const p1 = makePokemon('pkmn-1', 'LegacyMon', {
      heldItem: 'old-amulet-v1',
    });
    useGameStore.setState({
      team: [p1],
      selectedTeamId: 'pkmn-1',
      trainer: createDefaultTrainer(),
    });

    const html = renderToStaticMarkup(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'bag',
        openToken: 1,
      }),
    );

    expect(html).toContain('old-amulet-v1');
    expect(html).toContain('>Rimuovi<');
  });

  it('renders bag, shop, and craft tabs fully in English with en-US currency, localized items, and EN ARIA labels', () => {
    setEnDataOverlayForTests({
      species: { pikachu: { name: 'Pikachu' } },
      moves: {},
      abilities: {},
      items: {
        pozione: {
          name: 'Potion',
          effect: 'Restores 2 HP to a Pokémon.',
        },
        avanzi: {
          name: 'Leftovers',
          effect: 'Restores 1 HP at the end of each round.',
        },
        'caramella-rara': {
          name: 'Rare Candy',
          effect: '+1 permanent boost to an Attribute.',
        },
        baccarancia: {
          name: 'Oran Berry',
          effect: 'Restores 1 HP.',
        },
      },
    });
    setLanguage('en');

    const p2 = makePokemon('pkmn-2', 'Sparky', {
      currentHp: 3,
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
      heldItem: 'avanzi',
    });
    useGameStore.setState({
      team: [p2],
      selectedTeamId: 'pkmn-2',
      uiRole: 'master',
      trainer: {
        ...createDefaultTrainer(),
        money: 2500,
        inventory: { pozione: 2, 'caramella-rara': 1 },
      },
    });

    const bagHtml = renderToStaticMarkup(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'bag',
        openToken: 1,
      }),
    );

    expect(bagHtml).toContain('Bag &amp; Poké Mart');
    expect(bagHtml).toContain('₽2,500');
    expect(bagHtml).toContain('aria-label="Close Bag and Poké Mart"');
    expect(bagHtml).toContain('>Bag<');
    expect(bagHtml).toContain('>Poké Mart<');
    expect(bagHtml).toContain('>Crafting<');
    expect(bagHtml).toContain('>All<');
    expect(bagHtml).toContain('>Poké Balls<');
    expect(bagHtml).toContain('>HP Recovery<');
    expect(bagHtml).toContain('Paralysis');
    expect(bagHtml).toContain('Leftovers');
    expect(bagHtml).toContain('>Remove<');
    expect(bagHtml).toContain('aria-label="Search items by name or effect"');
    expect(bagHtml).toContain('Free Expense');
    expect(bagHtml).toContain('Potion');
    expect(bagHtml).toContain('Restores 2 HP to a Pokémon.');
    expect(bagHtml).toContain('aria-label="Attribute for Rare Candy"');
    expect(bagHtml).toContain('Strength (2→3)');
    expect(bagHtml).toContain('Master Override (ignore consumable limits)');

    const shopHtml = renderToStaticMarkup(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'shop',
        openToken: 2,
      }),
    );

    expect(shopHtml).toContain('Leftovers');
    expect(shopHtml).toContain('₽4,000');
    expect(shopHtml).toContain('Buy ×1');
    expect(shopHtml).toContain('In Bag: 2');
    expect(shopHtml).toContain('Loot / Master Only');

    const craftHtml = renderToStaticMarkup(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'craft',
        openToken: 3,
      }),
    );

    expect(craftHtml).toContain('Quick Crafting (Corebook 3.0)');
    expect(craftHtml).toContain('Handcrafted Poké Ball');
    expect(craftHtml).toContain('Basic Potion');
    expect(craftHtml).toContain('Ration / Pokéblock');
    expect(craftHtml).toContain('Oran Berry: 0/1');
    expect(craftHtml).toContain('>Crafts<');
    expect(craftHtml).toContain('>Medicine<');
    expect(craftHtml).toContain('>Nature<');
    expect(craftHtml).toContain('Roll Check');
    expect(craftHtml).toContain('placeholder="opt."');
    expect(craftHtml).toContain(
      'aria-label="Check successes for Handcrafted Poké Ball"',
    );
    expect(craftHtml).toContain('>Craft<');
  });

  it('maintains 1:1 shopBag.* key parity across it.ts and en.ts and has zero hardcoded Italian locale calls', () => {
    const itShopKeys = Object.keys(itMessages)
      .filter((k) => k.startsWith('shopBag.'))
      .sort();
    const enShopKeys = Object.keys(enMessages)
      .filter((k) => k.startsWith('shopBag.'))
      .sort();

    expect(itShopKeys.length).toBeGreaterThan(0);
    expect(enShopKeys).toEqual(itShopKeys);
    expect(shopBagDialogSource).not.toMatch(/localeCompare\([^)]*['"]it['"]/);
    expect(shopBagDialogSource).not.toMatch(/toLocaleString\(\s*['"]it-IT['"]\s*\)/);
  });
});

describe('EditorIdentitySection searchable inventory-aware held-item picker', () => {
  beforeEach(() => {
    setEnMessagesForTests(enMessages);
    setLanguage('it');
  });

  afterEach(() => {
    resetEnMessagesForTests();
    resetLanguageStoreForTests();
  });
  it('shows owned equippable items with quantities, hides Override Master for players, and preserves legacy heldItem', () => {
    const pokemon = makePokemon('pkmn-1', 'Sparky', {
      heldItem: 'legacy-charm',
    });
    const trainer = {
      ...createDefaultTrainer(),
      inventory: { avanzi: 2 },
    };
    const derived = calculateDerivedStats(
      pokemon,
      SPECIES_PIKACHU,
      'videogame',
      MOCK_DATA.itemsMap,
    );

    const ctx = {
      editAccordions: {
        identity: true,
        stats: false,
        moves: false,
        progression: false,
      },
      handleInflictStatus: () => {},
      isMasterControl: false,
      normalizedTrainer: trainer,
      setStatusToAdd: () => {},
      statusFeedback: null,
      statusToAdd: 'paralysis',
      toggleEditAccordion: () => {},
      updatePokemon: () => {},
      updateTrainer: () => {},
    } as unknown as TeamTabCtx;

    const html = renderToStaticMarkup(
      createElement(EditorIdentitySection, {
        ctx,
        data: MOCK_DATA,
        selectedPokemon: pokemon,
        selectedSpecies: SPECIES_PIKACHU,
        derived,
      }),
    );

    // Searchable input replaces raw select
    expect(html).toContain('id="pkmn-held-item"');
    expect(html).toContain('type="search"');
    // Shows owned item with qty and hides unowned catalog item by default
    expect(html).toContain('Avanzi');
    expect(html).toContain('×2');
    expect(html).not.toContain('Calamita');
    // Preserves legacy held item and exposes Rimuovi action
    expect(html).toContain('legacy-charm');
    expect(html).toContain('Legacy');
    expect(html).toContain('>Rimuovi<');
    // Override Master hidden for non-Master
    expect(html).not.toContain('Override Master');
  });

  it('shows Override Master toggle when isMasterControl is true', () => {
    const pokemon = makePokemon('pkmn-1', 'Sparky');
    const trainer = {
      ...createDefaultTrainer(),
      inventory: { avanzi: 1 },
    };
    const derived = calculateDerivedStats(
      pokemon,
      SPECIES_PIKACHU,
      'videogame',
      MOCK_DATA.itemsMap,
    );

    const ctx = {
      editAccordions: {
        identity: true,
        stats: false,
        moves: false,
        progression: false,
      },
      handleInflictStatus: () => {},
      isMasterControl: true,
      normalizedTrainer: trainer,
      setStatusToAdd: () => {},
      statusFeedback: null,
      statusToAdd: 'paralysis',
      toggleEditAccordion: () => {},
      updatePokemon: () => {},
      updateTrainer: () => {},
    } as unknown as TeamTabCtx;

    const html = renderToStaticMarkup(
      createElement(EditorIdentitySection, {
        ctx,
        data: MOCK_DATA,
        selectedPokemon: pokemon,
        selectedSpecies: SPECIES_PIKACHU,
        derived,
      }),
    );

    expect(html).toContain('Override Master');
  });
});

// ---------------------------------------------------------------------------
// Interactive Bag TM Master override tests
// ---------------------------------------------------------------------------

class ShopBagMinimalNode {
  nodeType: number;
  nodeName: string;
  nodeValue: string | null = null;
  parentNode: ShopBagMinimalNode | null = null;
  childNodes: ShopBagMinimalNode[] = [];
  ownerDocument: ShopBagMinimalDocument | null;

  constructor(
    nodeType: number,
    nodeName: string,
    ownerDocument: ShopBagMinimalDocument | null,
  ) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.ownerDocument = ownerDocument;
  }

  get firstChild(): ShopBagMinimalNode | null {
    return this.childNodes[0] ?? null;
  }

  get lastChild(): ShopBagMinimalNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }

  get nextSibling(): ShopBagMinimalNode | null {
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

  appendChild(child: ShopBagMinimalNode): ShopBagMinimalNode {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  insertBefore(
    child: ShopBagMinimalNode,
    before: ShopBagMinimalNode | null,
  ): ShopBagMinimalNode {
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

  removeChild(child: ShopBagMinimalNode): ShopBagMinimalNode {
    const idx = this.childNodes.indexOf(child);
    if (idx !== -1) this.childNodes.splice(idx, 1);
    child.parentNode = null;
    return child;
  }

  addEventListener(): void {}
  removeEventListener(): void {}
}

class ShopBagMinimalElement extends ShopBagMinimalNode {
  tagName: string;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  style: Record<string, unknown> = {};
  attributesMap = new Map<string, string>();
  disabled = false;
  checked = false;
  value = '';
  type = '';
  open = false;
  options: ShopBagMinimalElement[] = [];

  constructor(tagName: string, ownerDocument: ShopBagMinimalDocument) {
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

class ShopBagMinimalDocument extends ShopBagMinimalNode {
  defaultView: Record<string, unknown> | null = null;
  activeElement: unknown = null;
  body: ShopBagMinimalElement;
  documentElement: ShopBagMinimalElement;

  constructor() {
    super(9, '#document', null);
    this.documentElement = new ShopBagMinimalElement('html', this);
    this.body = new ShopBagMinimalElement('body', this);
  }

  createElement(tag: string): ShopBagMinimalElement {
    return new ShopBagMinimalElement(tag, this);
  }

  createElementNS(_ns: string, tag: string): ShopBagMinimalElement {
    return new ShopBagMinimalElement(tag, this);
  }

  createTextNode(text: string): ShopBagMinimalNode {
    const node = new ShopBagMinimalNode(3, '#text', this);
    node.nodeValue = text;
    return node;
  }

  createComment(text: string): ShopBagMinimalNode {
    const node = new ShopBagMinimalNode(8, '#comment', this);
    node.nodeValue = text;
    return node;
  }
}

function createShopBagDomHarness(): {
  container: ShopBagMinimalElement;
  render: (node: ReactNode) => void;
  unmount: () => void;
} {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevAct = (globalThis as Record<string, unknown>)
    .IS_REACT_ACT_ENVIRONMENT;

  const doc = new ShopBagMinimalDocument();
  const fakeWindow: Record<string, unknown> = {
    document: doc,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener: () => {},
    removeEventListener: () => {},
    Node: ShopBagMinimalNode,
    Element: ShopBagMinimalElement,
    HTMLElement: ShopBagMinimalElement,
    HTMLIFrameElement: class {},
    SVGElement: ShopBagMinimalElement,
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
      (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT =
        prevAct;
    },
  };
}

function findShopBagElements(
  root: ShopBagMinimalNode,
  predicate: (el: ShopBagMinimalElement) => boolean,
): ShopBagMinimalElement[] {
  const out: ShopBagMinimalElement[] = [];
  const walk = (node: ShopBagMinimalNode) => {
    if (node instanceof ShopBagMinimalElement && predicate(node)) {
      out.push(node);
    }
    for (const child of node.childNodes) walk(child);
  };
  walk(root);
  return out;
}

function getShopBagReactProps(
  el: ShopBagMinimalElement,
): Record<string, unknown> {
  const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
  return key
    ? ((el as unknown as Record<string, Record<string, unknown>>)[key] ?? {})
    : {};
}

describe('ShopBagDialog TM Master override', () => {
  let dom: ReturnType<typeof createShopBagDomHarness> | null = null;

  beforeEach(() => {
    setEnMessagesForTests(enMessages);
    setLanguage('it');
    useGameStore.setState(initialGameState, true);
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      playerId: 'player-1',
      roomDoc: null,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      errorMessage: null,
    });
    dom = createShopBagDomHarness();
  });

  afterEach(() => {
    dom?.unmount();
    dom = null;
    resetEnDataOverlayForTests();
    resetEnMessagesForTests();
    resetLanguageStoreForTests();
  });

  it('blocks TM at cap/low PA when Master override is unchecked, and succeeds with bullet-joined warningsIt in notice and log when checked', async () => {
    const atCapLowTp = makePokemon('pkmn-1', 'Sparky', {
      attributes: {
        strength: 2,
        dexterity: 3,
        vitality: 2,
        special: 3,
        insight: 1, // maxKnownMoves = 4
      },
      trainingPoints: 1,
      knownMoveIds: ['m1', 'm2', 'm3', 'm4'],
    });

    useGameStore.setState({
      team: [atCapLowTp],
      selectedTeamId: 'pkmn-1',
      uiRole: 'master',
      arena: {
        ...useGameStore.getState().arena,
        combatLog: [],
      },
      trainer: {
        ...createDefaultTrainer(),
        inventory: { 'mt-fulmine': 1 },
      },
    });

    dom!.render(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'bag',
        openToken: 1,
      }),
    );

    const findUseBtn = () =>
      findShopBagElements(
        dom!.container,
        (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Usa',
      )[0];

    // 1) Without override checked -> blocked at move cap
    const useBtnBefore = findUseBtn();
    expect(useBtnBefore).toBeDefined();
    await act(async () => {
      const onClick = getShopBagReactProps(useBtnBefore).onClick as () =>
        | void
        | Promise<void>;
      await onClick();
    });
    expect(useGameStore.getState().team[0].knownMoveIds).not.toContain(
      'fulmine',
    );
    expect(dom!.container.textContent).toContain('Limite mosse raggiunto');

    // 2) Check Master override checkbox and click Usa again -> succeeds with warningsIt
    const overrideCheckbox = findShopBagElements(
      dom!.container,
      (el) => el.tagName === 'INPUT' && el.type === 'checkbox',
    )[0];
    expect(overrideCheckbox).toBeDefined();
    act(() => {
      const onChange = getShopBagReactProps(overrideCheckbox).onChange as (
        e: unknown,
      ) => void;
      onChange({ target: { checked: true }, currentTarget: { checked: true } });
    });

    const useBtnAfter = findUseBtn();
    await act(async () => {
      const onClick = getShopBagReactProps(useBtnAfter).onClick as () =>
        | void
        | Promise<void>;
      await onClick();
    });

    expect(useGameStore.getState().team[0].knownMoveIds).toContain('fulmine');
    expect(dom!.container.textContent).toContain(' • Override Master:');
    expect(dom!.container.textContent).toContain('limite di 4 mosse');
    expect(dom!.container.textContent).toContain('costo di 5 PA condonato');

    const latestLog = useGameStore.getState().arena.combatLog[0];
    expect(latestLog?.text).toContain('MT Fulmine');
    expect(latestLog?.text).toContain(' • Override Master:');
  });

  it('does not allow TM override when uiRole is player', async () => {
    const atCapLowTp = makePokemon('pkmn-1', 'Sparky', {
      attributes: {
        strength: 2,
        dexterity: 3,
        vitality: 2,
        special: 3,
        insight: 1,
      },
      trainingPoints: 1,
      knownMoveIds: ['m1', 'm2', 'm3', 'm4'],
    });

    useGameStore.setState({
      team: [atCapLowTp],
      selectedTeamId: 'pkmn-1',
      uiRole: 'player',
      trainer: {
        ...createDefaultTrainer(),
        inventory: { 'mt-fulmine': 1 },
      },
    });

    dom!.render(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'bag',
        openToken: 1,
      }),
    );

    const checkboxes = findShopBagElements(
      dom!.container,
      (el) => el.tagName === 'INPUT' && el.type === 'checkbox',
    );
    expect(checkboxes).toHaveLength(0);

    const useBtn = findShopBagElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Usa',
    )[0];
    expect(useBtn).toBeDefined();
    await act(async () => {
      const onClick = getShopBagReactProps(useBtn).onClick as () =>
        | void
        | Promise<void>;
      await onClick();
    });

    expect(useGameStore.getState().team[0].knownMoveIds).not.toContain(
      'fulmine',
    );
  });
});

describe('ShopBagDialog party strip, bulk sell with undo, and direct stone evolution', () => {
  let dom: ReturnType<typeof createShopBagDomHarness> | null = null;

  beforeEach(() => {
    setEnMessagesForTests(enMessages);
    setLanguage('it');
    useGameStore.setState(initialGameState, true);
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      playerId: 'player-1',
      roomDoc: null,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      errorMessage: null,
    });
    dom = createShopBagDomHarness();
  });

  afterEach(() => {
    dom?.unmount();
    dom = null;
    resetEnDataOverlayForTests();
    resetEnMessagesForTests();
    resetLanguageStoreForTests();
  });

  it('switches party target via 1-tap chips and heals multiple injured Pokémon consecutively', async () => {
    const p1 = makePokemon('pkmn-1', 'Sparky', {
      currentHp: 2,
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const p2 = makePokemon('pkmn-2', 'Bulbasaur', {
      speciesId: 'bulbasaur',
      currentHp: 3,
      statuses: [{ id: 'poison', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });

    useGameStore.setState({
      team: [p1, p2],
      selectedTeamId: 'pkmn-1',
      trainer: {
        ...createDefaultTrainer(),
        inventory: { baccarancia: 3 },
      },
    });

    dom!.render(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'bag',
        openToken: 1,
      }),
    );

    const chips = findShopBagElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.hasAttribute('data-party-chip-id'),
    );
    expect(chips).toHaveLength(2);
    expect(chips[0]?.getAttribute('aria-pressed')).toBe('true');
    expect(chips[1]?.getAttribute('aria-pressed')).toBe('false');

    // Heal Sparky (1 tap on Usa)
    const findUseBtn = () =>
      findShopBagElements(
        dom!.container,
        (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Usa',
      )[0];
    await act(async () => {
      const onClick = getShopBagReactProps(findUseBtn()!).onClick as () =>
        | void
        | Promise<void>;
      await onClick();
    });
    expect(useGameStore.getState().team[0]?.currentHp).toBe(3);

    // Switch to Bulbasaur via 1 tap on chip, then heal Bulbasaur
    act(() => {
      const onClick = getShopBagReactProps(chips[1]!).onClick as () => void;
      onClick();
    });
    const updatedChips = findShopBagElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.hasAttribute('data-party-chip-id'),
    );
    expect(updatedChips[1]?.getAttribute('aria-pressed')).toBe('true');

    await act(async () => {
      const onClick = getShopBagReactProps(findUseBtn()!).onClick as () =>
        | void
        | Promise<void>;
      await onClick();
    });
    expect(useGameStore.getState().team[1]?.currentHp).toBe(4);
    expect(useGameStore.getState().trainer.inventory?.baccarancia).toBe(1);
  });

  it('supports ×5 and Sell All bulk sales and restores exact stock and money on Undo', () => {
    const p1 = makePokemon('pkmn-1', 'Sparky');
    useGameStore.setState({
      team: [p1],
      selectedTeamId: 'pkmn-1',
      trainer: {
        ...createDefaultTrainer(),
        money: 1000,
        inventory: { 'poke-ball': 10, baccarancia: 2, pietratuono: 1 },
      },
    });

    dom!.render(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'bag',
        openToken: 1,
      }),
    );

    // Poké Ball (qty 10) has ×5 and Vendi tutti; Baccarancia (qty 2) has Vendi tutti; Pietratuono (qty 1) has neither
    const sellFiveBtns = findShopBagElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === '×5',
    );
    const sellAllBtns = findShopBagElements(
      dom!.container,
      (el) =>
        el.tagName === 'BUTTON' && el.textContent.trim() === 'Vendi tutti',
    );
    expect(sellFiveBtns).toHaveLength(1);
    expect(sellAllBtns).toHaveLength(2);

    // Click ×5 on Poké Ball (price 200 -> 50% = 100 each -> +500)
    act(() => {
      const onClick = getShopBagReactProps(sellFiveBtns[0]!).onClick as () => void;
      onClick();
    });
    expect(useGameStore.getState().trainer.inventory?.['poke-ball']).toBe(5);
    expect(useGameStore.getState().trainer.money).toBe(1500);

    // Sticky notice shows Annulla (Undo) button
    const undoBtn = findShopBagElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Annulla',
    )[0];
    expect(undoBtn).toBeDefined();

    // Click Undo -> restores 10 Poké Balls and 1000 Pokédollars
    act(() => {
      const onClick = getShopBagReactProps(undoBtn!).onClick as () => void;
      onClick();
    });
    expect(useGameStore.getState().trainer.inventory?.['poke-ball']).toBe(10);
    expect(useGameStore.getState().trainer.money).toBe(1000);
    expect(dom!.container.textContent).toContain('Vendita annullata');

    // Click Sell All on Poké Ball -> sells all 10 for +1000
    const sellAllAfterUndo = findShopBagElements(
      dom!.container,
      (el) =>
        el.tagName === 'BUTTON' && el.textContent.trim() === 'Vendi tutti',
    )[0];
    act(() => {
      const onClick = getShopBagReactProps(sellAllAfterUndo!).onClick as () => void;
      onClick();
    });
    expect(useGameStore.getState().trainer.inventory?.['poke-ball']).toBeUndefined();
    expect(useGameStore.getState().trainer.money).toBe(2000);

    // If trainer funds drop below payout (1000), Undo button disappears
    act(() => {
      useGameStore.getState().updateTrainer({ money: 400 });
    });
    dom!.render(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'bag',
        openToken: 1,
      }),
    );
    const undoWhenBroke = findShopBagElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Annulla',
    );
    expect(undoWhenBroke).toHaveLength(0);
  });

  it('switches to eligible party member and executes inline-confirmed Evolution Stone evolution', async () => {
    const bulba = makePokemon('pkmn-1', 'Bulbasaur', { speciesId: 'bulbasaur' });
    const sparky = makePokemon('pkmn-2', 'Sparky', { speciesId: 'pikachu' });

    useGameStore.setState({
      team: [bulba, sparky],
      selectedTeamId: 'pkmn-1',
      trainer: {
        ...createDefaultTrainer(),
        inventory: { pietratuono: 1 },
      },
    });

    dom!.render(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'bag',
        openToken: 1,
      }),
    );

    // Bulbasaur cannot use Thunder Stone -> shows 1-tap switch chip for Sparky
    const switchChip = findShopBagElements(
      dom!.container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.textContent.includes('Per Sparky → Raichu'),
    )[0];
    expect(switchChip).toBeDefined();

    // Click switch chip -> selects Sparky and shows Evolve -> Raichu button
    act(() => {
      const onClick = getShopBagReactProps(switchChip!).onClick as () => void;
      onClick();
    });

    const evolveBtn = findShopBagElements(
      dom!.container,
      (el) =>
        el.tagName === 'BUTTON' && el.textContent.includes('Evolvi → Raichu'),
    )[0];
    expect(evolveBtn).toBeDefined();

    // First tap opens inline confirmation without evolving yet
    act(() => {
      const onClick = getShopBagReactProps(evolveBtn!).onClick as () => void;
      onClick();
    });
    expect(useGameStore.getState().team[1]?.speciesId).toBe('pikachu');
    expect(useGameStore.getState().trainer.inventory?.pietratuono).toBe(1);

    const confirmBtn = findShopBagElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Conferma',
    )[0];
    expect(confirmBtn).toBeDefined();

    // Confirm evolves Sparky into Raichu and consumes Thunder Stone
    await act(async () => {
      const onClick = getShopBagReactProps(confirmBtn!).onClick as () =>
        | void
        | Promise<void>;
      await onClick();
    });

    expect(useGameStore.getState().team[1]?.speciesId).toBe('raichu');
    expect(useGameStore.getState().trainer.inventory?.pietratuono).toBeUndefined();
    expect(dom!.container.textContent).toContain('Raichu');
  });

  it('invokes evolveRoomPokemon in live room sessions with tpCost 0 and consumeInventoryItemId', async () => {
    const sparky = makePokemon('pkmn-1', 'Sparky', { speciesId: 'pikachu' });
    const evolveRoomSpy = vi.fn().mockResolvedValue({
      ok: true,
      messageIt: 'Sparky si è evoluto in Raichu!',
    });

    useGameStore.setState({
      team: [sparky],
      selectedTeamId: 'pkmn-1',
      trainer: {
        ...createDefaultTrainer(),
        inventory: { pietratuono: 1 },
      },
    });
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'ROOM1',
      role: 'player',
      playerId: 'player-1',
      roomDoc: {
        roomCode: 'ROOM1',
        defenseMode: 'videogame',
        players: {},
      } as unknown as ReturnType<typeof useRoomStore.getState>['roomDoc'],
      evolveRoomPokemon: evolveRoomSpy,
    });

    dom!.render(
      createElement(ShopBagDialog, {
        open: true,
        onClose: () => {},
        data: MOCK_DATA,
        initialTab: 'bag',
        openToken: 1,
      }),
    );

    const evolveBtn = findShopBagElements(
      dom!.container,
      (el) =>
        el.tagName === 'BUTTON' && el.textContent.includes('Evolvi → Raichu'),
    )[0];
    expect(evolveBtn).toBeDefined();
    act(() => {
      const onClick = getShopBagReactProps(evolveBtn!).onClick as () => void;
      onClick();
    });

    const confirmBtn = findShopBagElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Conferma',
    )[0];
    expect(confirmBtn).toBeDefined();
    await act(async () => {
      const onClick = getShopBagReactProps(confirmBtn!).onClick as () =>
        | void
        | Promise<void>;
      await onClick();
    });

    expect(evolveRoomSpy).toHaveBeenCalledTimes(1);
    expect(evolveRoomSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        targetPlayerId: 'player-1',
        pokemonId: 'pkmn-1',
        oldSpecies: SPECIES_PIKACHU,
        newSpecies: SPECIES_RAICHU,
        tpCost: 0,
        freeRetrain: false,
        consumeHeldItem: false,
        consumeInventoryItemId: 'pietratuono',
      }),
    );
  });
});
