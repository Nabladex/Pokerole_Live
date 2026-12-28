import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { calculateDerivedStats, createEmptyBattlefield } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import { resetLanguageStoreForTests, setLanguage } from '../../i18n';
import type {
  ArenaState,
  BattleFormat,
  BattleSide,
  NpcTrainer,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';
import { ArenaBattleHud } from './ArenaBattleHud';
import { MasterSwitchTab } from './MasterSwitchTab';
import type { ArenaBattleHudCtx, MasterSwitchTabCtx } from './masterUiTypes';

function makeSpecies(
  id: string,
  nameIt: string,
  types: PokemonSpecies['types'],
): PokemonSpecies {
  return {
    id,
    dexNumber: id === 'pikachu' ? 25 : id === 'charmander' ? 4 : 1,
    name: nameIt,
    nameIt,
    types,
    baseHp: 4,
    attributes: {
      strength: { min: 2, max: 5 },
      dexterity: { min: 3, max: 6 },
      vitality: { min: 2, max: 5 },
      special: { min: 2, max: 5 },
      insight: { min: 2, max: 5 },
    },
    abilities: ['static'],
    hiddenAbility: null,
    recommendedRank: 'starter',
    heightMeters: 0.6,
    weightKg: 8.5,
    evolutions: [],
    learnset: [],
  } as unknown as PokemonSpecies;
}

function makePokemon(
  instanceId: string,
  speciesId: string,
  nickname: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId,
    nickname,
    rank: 'starter',
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
      insight: 2,
    },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 1,
      alert: 1,
      athletic: 1,
      nature: 1,
      stealth: 1,
    },
    social: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    currentHp: 6,
    currentWill: 4,
    happiness: 2,
    loyalty: 2,
    battlesWon: 0,
    abilityId: 'static',
    nature: 'Modesta',
    moves: [],
    statuses: [],
    heldItem: undefined,
    isWild: false,
    ...overrides,
  } as unknown as PokemonInstance;
}

const pikachuSpecies = makeSpecies('pikachu', 'Pikachu', ['Electric']);
const charmanderSpecies = makeSpecies('charmander', 'Charmander', ['Fire']);
const bulbasaurSpecies = makeSpecies('bulbasaur', 'Bulbasaur', ['Grass']);
const zubatSpecies = makeSpecies('zubat', 'Zubat', ['Poison', 'Flying']);

const mockGameData: GameData = {
  pokedex: [pikachuSpecies, charmanderSpecies, bulbasaurSpecies, zubatSpecies],
  speciesMap: {
    pikachu: pikachuSpecies,
    charmander: charmanderSpecies,
    bulbasaur: bulbasaurSpecies,
    zubat: zubatSpecies,
  },
  moves: [],
  movesMap: {},
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
  typeChart: {} as TypeChart,
} as unknown as GameData;

function makeHudCtx(overrides: Partial<ArenaBattleHudCtx> = {}): ArenaBattleHudCtx {
  const atk = makePokemon('atk-1', 'pikachu', 'Pikachu');
  const allyBench = makePokemon('atk-2', 'charmander', 'Charmander');
  const def = makePokemon('def-1', 'bulbasaur', 'Bulbasaur', { isWild: true });
  const foeBench = makePokemon('def-2', 'zubat', 'Zubat', { isWild: true });

  const battlefield = {
    ...createEmptyBattlefield(),
    battleFormat: '1v1' as BattleFormat,
    allySideIds: ['atk-1'],
    foeSideIds: ['def-1'],
  };
  const arena: ArenaState = {
    battleStatus: 'active',
    round: 1,
    attackerId: 'atk-1',
    defenderId: 'def-1',
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: {},
    defenderModifiers: {},
    attackerModifierChannels: {},
    defenderModifierChannels: {},
    modifiersByRefId: {},
    modifierChannelsByRefId: {},
    combatLog: [],
    battlefield,
  };

  return {
    data: mockGameData,
    trainer: {
      name: 'Ash',
      rank: 'starter',
      money: 1500,
      badges: 0,
      inventory: {},
      megaCharges: 0,
    },
    isLive: false,
    activeDefenseMode: 'tabletop',
    activeWeather: 'none',
    activeArena: arena,
    activeBattlefield: battlefield,
    activeNpcRoster: [],
    npcByPokemonId: new Map(),
    roomCombatants: [],
    roomCombatantByRefId: new Map(),
    attacker: atk,
    defender: def,
    attackerRefId: 'atk-1',
    defenderRefId: 'def-1',
    attackerSpecies: pikachuSpecies,
    defenderSpecies: bulbasaurSpecies,
    activeTurnTracker: {
      active: false,
      round: 1,
      entries: [],
      activeTurnRefId: null,
      trickRoom: false,
    },
    activeTurnEntry: null,
    combatantsById: {
      'atk-1': atk,
      'atk-2': allyBench,
      'def-1': def,
      'def-2': foeBench,
    },
    battleSides: {
      format: '1v1',
      allySideIds: ['atk-1'],
      foeSideIds: ['def-1'],
      allActiveIds: ['atk-1', 'def-1'],
    },
    activeRedirections: [],
    resolvedMoveTargets: {
      targetRefIds: ['def-1'],
      isMultiTarget: false,
      rankMaxTargets: 1,
      overRankCap: false,
      redirectionNotes: [],
    },
    attackerDerived: calculateDerivedStats(atk, pikachuSpecies, 'tabletop'),
    defenderDerived: calculateDerivedStats(def, bulbasaurSpecies, 'tabletop'),
    trickRoomActive: false,
    setArenaModifier: vi.fn(),
    setRoomModifier: vi.fn(async () => undefined),
    resetArenaModifiers: vi.fn(),
    resetRoomModifiers: vi.fn(async () => undefined),
    mutateCombatantPokemon: vi.fn(),
    logCombatEvent: vi.fn(),
    applyHeldBerryCheck: (pokemon: PokemonInstance) => ({
      pokemon,
      consumed: false,
      logText: '',
    }),
    addAllyRefId: '',
    setAddAllyRefId: vi.fn(),
    addFoeRefId: '',
    setAddFoeRefId: vi.fn(),
    allyBenchCandidates: [{ refId: 'atk-2', label: 'Charmander (6 PS)' }],
    foeBenchCandidates: [{ refId: 'def-2', label: 'Zubat (6 PS)' }],
    handleChangeBattleFormat: vi.fn(),
    handleAddSlotToSide: vi.fn(),
    handleRemoveSlotFromSide: vi.fn(),
    handleSelectSlotAsAttacker: vi.fn(),
    handleToggleManualTarget: vi.fn(),
    ...overrides,
  } as unknown as ArenaBattleHudCtx;
}

function makeSwitchCtx(overrides: Partial<MasterSwitchTabCtx> = {}): MasterSwitchTabCtx {
  const atk = makePokemon('atk-1', 'pikachu', 'Pikachu');
  const allyBench = makePokemon('atk-2', 'charmander', 'Charmander');
  const def = makePokemon('def-1', 'bulbasaur', 'Bulbasaur', { isWild: true });
  const foeBench = makePokemon('def-2', 'zubat', 'Zubat', { isWild: true });
  const npcMon = makePokemon('npc-mon-1', 'zubat', 'Golbat PNG', { isWild: true });
  const npcTrainer: NpcTrainer = {
    id: 'npc-1',
    name: 'Recluta Rocket',
    role: 'Nemico',
    team: [npcMon],
  } as unknown as NpcTrainer;

  return {
    swapArenaCombatants: vi.fn(),
    swapRoomCombatants: vi.fn(),
    isLive: false,
    activeNpcRoster: [npcTrainer],
    groupedRoomCombatants: [],
    groupedLocalCombatants: [
      { key: 'team', label: 'Squadra', items: [atk, allyBench] },
      { key: 'wild', label: 'Selvatici', items: [def, foeBench] },
    ],
    attackerRefId: 'atk-1',
    defenderRefId: 'def-1',
    setHitResolved: vi.fn(),
    setWillSpentForRoll: vi.fn(),
    setOverrideOutOfRange: vi.fn(),
    combatantsById: {
      'atk-1': atk,
      'atk-2': allyBench,
      'def-1': def,
      'def-2': foeBench,
      'npc-mon-1': npcMon,
    },
    battleSides: {
      format: '2v2',
      allySideIds: ['atk-1'],
      foeSideIds: ['def-1'],
      allActiveIds: ['atk-1', 'def-1'],
    },
    handleDeployNpcReplacement: vi.fn(async () => undefined),
    handleAddSlotToSide: vi.fn(),
    handleSwitchCombatant: vi.fn(),
    ...overrides,
  } as unknown as MasterSwitchTabCtx;
}

// Minimal DOM shim for real React 19 interactive rendering in Node Vitest.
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
    if (idx === -1) this.childNodes.push(child);
    else this.childNodes.splice(idx, 0, child);
    return child;
  }

  removeChild(child: MiniNode): MiniNode {
    const idx = this.childNodes.indexOf(child);
    if (idx !== -1) this.childNodes.splice(idx, 1);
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
  get textContent(): string {
    return this.nodeValue;
  }
  set textContent(v: string) {
    this.nodeValue = v;
  }
}

class MiniElement extends MiniNode {
  tagName: string;
  attributes = new Map<string, string>();
  style: Record<string, string> = {};
  value = '';
  disabled = false;
  selected = false;
  defaultSelected = false;
  listeners = new Map<string, Array<(ev: unknown) => void>>();

  constructor(tagName: string, ownerDocument: MiniDocument) {
    super(1, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
  }

  get options(): MiniElement[] {
    return this.childNodes.filter(
      (c): c is MiniElement => c instanceof MiniElement && c.tagName === 'OPTION',
    );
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

  set textContent(v: string) {
    this.childNodes = [];
    if (v) this.appendChild(new MiniText(v, this.ownerDocument));
  }

  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value));
    if (name === 'disabled') this.disabled = true;
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
    if (name === 'disabled') this.disabled = false;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  addEventListener(type: string, fn: (ev: unknown) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, fn: (ev: unknown) => void): void {
    const list = this.listeners.get(type);
    if (!list) return;
    this.listeners.set(
      type,
      list.filter((l) => l !== fn),
    );
  }
}

class MiniDocument extends MiniNode {
  defaultView: unknown = null;
  body: MiniElement;
  activeElement: MiniElement | null = null;
  listeners = new Map<string, Array<(ev: unknown) => void>>();

  constructor() {
    super(9, '#document', null as unknown as MiniDocument);
    this.ownerDocument = this;
    this.body = new MiniElement('body', this);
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

  createComment(_text: string): MiniNode {
    return new MiniNode(8, '#comment', this);
  }

  addEventListener(type: string, fn: (ev: unknown) => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }

  removeEventListener(type: string, fn: (ev: unknown) => void): void {
    const list = this.listeners.get(type);
    if (!list) return;
    this.listeners.set(
      type,
      list.filter((l) => l !== fn),
    );
  }
}

class MiniIFrameElement extends MiniElement {}

function getReactProps(el: MiniElement): Record<string, unknown> {
  const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
  return key
    ? ((el as unknown as Record<string, Record<string, unknown>>)[key] ?? {})
    : {};
}

function collectElements(root: MiniNode): MiniElement[] {
  const out: MiniElement[] = [];
  const visit = (node: MiniNode) => {
    if (node instanceof MiniElement) out.push(node);
    for (const child of node.childNodes) visit(child);
  };
  visit(root);
  return out;
}

describe('ArenaBattleHud formation controls & MasterSwitchTab deduplication', () => {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevIFrame = (globalThis as unknown as Record<string, unknown>)
    .HTMLIFrameElement;
  const prevActEnv = (globalThis as unknown as Record<string, unknown>)
    .IS_REACT_ACT_ENVIRONMENT;

  beforeAll(() => {
    setLanguage('it');
    const doc = new MiniDocument();
    const win = {
      document: doc,
      navigator: { userAgent: 'node' },
      HTMLElement: MiniElement,
      HTMLIFrameElement: MiniIFrameElement,
      Node: MiniNode,
      Element: MiniElement,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
    doc.defaultView = win;
    (globalThis as unknown as Record<string, unknown>).window = win;
    (globalThis as unknown as Record<string, unknown>).document = doc;
    (globalThis as unknown as Record<string, unknown>).HTMLIFrameElement =
      MiniIFrameElement;
    (globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT =
      true;
  });

  afterAll(() => {
    resetLanguageStoreForTests();
    (globalThis as unknown as Record<string, unknown>).window = prevWindow;
    (globalThis as unknown as Record<string, unknown>).document = prevDocument;
    (globalThis as unknown as Record<string, unknown>).HTMLIFrameElement =
      prevIFrame;
    (globalThis as unknown as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT =
      prevActEnv;
  });

  function mount(element: ReactElement): {
    container: MiniElement;
    unmount: () => void;
  } {
    const doc = globalThis.document as unknown as MiniDocument;
    const container = doc.createElement('div');
    doc.body.appendChild(container);
    let root: Root | null = null;
    act(() => {
      root = createRoot(container as unknown as HTMLElement);
      root.render(element);
    });
    return {
      container,
      unmount: () => {
        act(() => {
          root?.unmount();
        });
      },
    };
  }

  it('renders interactive 1v1, 2v2, and Orda format buttons in CAMPO DI LOTTA header and invokes handleChangeBattleFormat', () => {
    const handleChangeBattleFormat = vi.fn<(fmt: BattleFormat) => void>();
    const ctx = makeHudCtx({ handleChangeBattleFormat });
    const { container, unmount } = mount(
      createElement(ArenaBattleHud, { ctx, hideCombatLog: true }),
    );

    const buttons = collectElements(container).filter(
      (el) => el.tagName === 'BUTTON',
    );
    const btn1v1 = buttons.find((b) => b.textContent.trim() === '1v1');
    const btn2v2 = buttons.find((b) => b.textContent.trim() === '2v2');
    const btnHorde = buttons.find((b) => b.textContent.trim() === 'Orda');

    expect(btn1v1?.getAttribute('aria-pressed')).toBe('true');
    expect(btn2v2?.getAttribute('aria-pressed')).toBe('false');
    expect(btnHorde?.getAttribute('aria-pressed')).toBe('false');

    act(() => {
      (getReactProps(btn2v2!).onClick as (() => void) | undefined)?.();
      (getReactProps(btnHorde!).onClick as (() => void) | undefined)?.();
    });

    expect(handleChangeBattleFormat).toHaveBeenNthCalledWith(1, '2v2');
    expect(handleChangeBattleFormat).toHaveBeenNthCalledWith(2, 'horde');
    unmount();
  });

  it('collapses add-slot selectors in 1v1 by default and reveals them via the inline + Slot toggle', () => {
    const handleAddSlotToSide = vi.fn<(side: BattleSide, refId: string) => void>();
    const ctx = makeHudCtx({ handleAddSlotToSide });
    const { container, unmount } = mount(
      createElement(ArenaBattleHud, { ctx, hideCombatLog: true }),
    );

    expect(
      collectElements(container).filter((el) => el.tagName === 'SELECT'),
    ).toHaveLength(0);

    const toggleBtn = collectElements(container).find(
      (el) =>
        el.tagName === 'BUTTON' &&
        el.getAttribute('aria-label') === 'Aggiungi Slot allo schieramento',
    );
    expect(toggleBtn).toBeDefined();
    expect(toggleBtn?.getAttribute('aria-expanded')).toBe('false');

    act(() => {
      (getReactProps(toggleBtn!).onClick as (() => void) | undefined)?.();
    });

    expect(toggleBtn?.getAttribute('aria-expanded')).toBe('true');
    const selects = collectElements(container).filter(
      (el) => el.tagName === 'SELECT',
    );
    expect(selects).toHaveLength(2);

    const allySelect = selects.find(
      (s) => s.getAttribute('aria-label') === 'Aggiungi Alleato allo schieramento',
    );
    const foeSelect = selects.find(
      (s) =>
        s.getAttribute('aria-label') ===
        'Aggiungi Avversario o Orda allo schieramento',
    );
    expect(allySelect).toBeDefined();
    expect(foeSelect).toBeDefined();

    act(() => {
      (
        getReactProps(allySelect!).onChange as
          | ((e: { target: { value: string } }) => void)
          | undefined
      )?.({ target: { value: 'atk-2' } });
      (
        getReactProps(foeSelect!).onChange as
          | ((e: { target: { value: string } }) => void)
          | undefined
      )?.({ target: { value: 'def-2' } });
    });

    expect(handleAddSlotToSide).toHaveBeenNthCalledWith(1, 'ally', 'atk-2');
    expect(handleAddSlotToSide).toHaveBeenNthCalledWith(2, 'foe', 'def-2');
    unmount();
  });

  it('shows add-slot selectors immediately in 2v2/Orda and preserves multi-slot target toggle on HUD cards', () => {
    const handleToggleManualTarget = vi.fn<(refId: string) => void>();
    const ctx = makeHudCtx({
      handleToggleManualTarget,
      battleSides: {
        format: '2v2',
        allySideIds: ['atk-1', 'atk-2'],
        foeSideIds: ['def-1', 'def-2'],
        allActiveIds: ['atk-1', 'atk-2', 'def-1', 'def-2'],
      },
      resolvedMoveTargets: {
        targetRefIds: ['def-1', 'def-2'],
        rankMaxTargets: 2,
        overRankCap: false,
        redirectionNotes: [],
      } as unknown as ArenaBattleHudCtx['resolvedMoveTargets'],
    });
    const { container, unmount } = mount(
      createElement(ArenaBattleHud, { ctx, hideCombatLog: true }),
    );

    const selects = collectElements(container).filter(
      (el) => el.tagName === 'SELECT',
    );
    expect(selects).toHaveLength(2);

    const targetButtons = collectElements(container).filter(
      (el) =>
        el.tagName === 'BUTTON' && el.textContent.trim() === '⊕ Bersaglio',
    );
    expect(targetButtons).toHaveLength(4);

    act(() => {
      (getReactProps(targetButtons[2]!).onClick as (() => void) | undefined)?.();
    });
    expect(handleToggleManualTarget).toHaveBeenCalledWith('def-1');
    unmount();
  });

  it('removes legacy Bersagli Extra and duplicated Schieramento Lotta panels from MasterSwitchTab', () => {
    const html = renderToStaticMarkup(
      createElement(MasterSwitchTab, { ctx: makeSwitchCtx() }),
    );

    expect(html).toContain('Cambio Rapido');
    expect(html).not.toContain('Bersagli Extra (2v2 / Orda)');
    expect(html).not.toContain('aria-label="Schieramento Lotta"');
    expect(html).not.toContain('Lato Alleati');
    expect(html).not.toContain('Lato Avversari / Orda');
  });

  it('offers compact + Alleato and + Avversario quick-add actions on off-field bench rows only when format is not 1v1', () => {
    const handleAddSlotToSide = vi.fn<(side: BattleSide, refId: string) => void>();

    // In 1v1, quick-add buttons should NOT appear
    const html1v1 = renderToStaticMarkup(
      createElement(MasterSwitchTab, {
        ctx: makeSwitchCtx({
          battleSides: {
            format: '1v1',
            allySideIds: ['atk-1'],
            foeSideIds: ['def-1'],
            allActiveIds: ['atk-1', 'def-1'],
          },
          handleAddSlotToSide,
        }),
      }),
    );
    expect(html1v1).not.toContain('+ Alleato');
    expect(html1v1).not.toContain('+ Avversario');

    // In 2v2, off-field bench rows (Charmander, Zubat, Golbat PNG) get quick-add buttons; fielded ones (Pikachu, Bulbasaur) do not
    const { container, unmount } = mount(
      createElement(MasterSwitchTab, {
        ctx: makeSwitchCtx({ handleAddSlotToSide }),
      }),
    );

    const buttons = collectElements(container).filter(
      (el) => el.tagName === 'BUTTON',
    );
    const addAllyBtns = buttons.filter((el) =>
      (el.getAttribute('aria-label') ?? '').includes('come Alleato'),
    );
    const addFoeBtns = buttons.filter((el) =>
      (el.getAttribute('aria-label') ?? '').includes('come Avversario'),
    );

    // 3 off-field combatants: Charmander (ally bench), Zubat (wild bench), Golbat PNG (NPC bench)
    expect(addAllyBtns).toHaveLength(3);
    expect(addFoeBtns).toHaveLength(3);
    expect(
      addAllyBtns.some((b) =>
        (b.getAttribute('aria-label') ?? '').includes('Pikachu'),
      ),
    ).toBe(false);
    expect(
      addFoeBtns.some((b) =>
        (b.getAttribute('aria-label') ?? '').includes('Bulbasaur'),
      ),
    ).toBe(false);

    // Click Charmander -> + Alleato and Zubat -> + Avversario
    const charmanderAllyBtn = addAllyBtns.find((b) =>
      (b.getAttribute('aria-label') ?? '').includes('Charmander'),
    );
    const zubatFoeBtn = addFoeBtns.find((b) =>
      (b.getAttribute('aria-label') ?? '').includes('Zubat'),
    );
    act(() => {
      (getReactProps(charmanderAllyBtn!).onClick as (() => void) | undefined)?.();
      (getReactProps(zubatFoeBtn!).onClick as (() => void) | undefined)?.();
    });

    expect(handleAddSlotToSide).toHaveBeenNthCalledWith(1, 'ally', 'atk-2');
    expect(handleAddSlotToSide).toHaveBeenNthCalledWith(2, 'foe', 'def-2');
    unmount();
  });
});
