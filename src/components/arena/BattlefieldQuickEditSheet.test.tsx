import { act, createElement, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import {
  calculateDerivedStats,
  createEmptyBattlefield,
  normalizeTrainer,
} from '../../engine';
import { setLanguage } from '../../i18n';
import type { GameData } from '../../hooks/useGameData';
import type {
  ArenaState,
  BattleFormat,
  BattlefieldState,
  PokemonInstance,
  PokemonSpecies,
  Trainer,
  TypeChart,
} from '../../types';
import type {
  ArenaBattleHudCtx,
  BattlefieldQuickEditSheetCtx,
  MasterActionsTabCtx,
  MasterControlsTabCtx,
} from './masterUiTypes';

const replaceCombatantPokemonByModeMock = vi.fn<
  (isLive: boolean, refId: string, updated: PokemonInstance) => void
>();

vi.mock('./useArenaDerivedState', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('./useArenaDerivedState')>();
  return {
    ...actual,
    replaceCombatantPokemonByMode: (
      isLive: boolean,
      refId: string,
      updated: PokemonInstance,
    ) => replaceCombatantPokemonByModeMock(isLive, refId, updated),
  };
});

import { ArenaBattleHud } from './ArenaBattleHud';
import { BattlefieldQuickEditSheet } from './BattlefieldQuickEditSheet';
import { MasterActionsTab } from './MasterActionsTab';
import { MasterControlsTab } from './MasterControlsTab';

// ── Minimal DOM shim for React 19 interactive tests ──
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
  open = false;
  type = '';
  tabIndex = 0;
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

  showModal(): void {
    this.open = true;
  }

  close(): void {
    this.open = false;
  }

  addEventListener(): void {}
  removeEventListener(): void {}
  focus(): void {}
  blur(): void {}
  scrollIntoView(): void {}

  set textContent(val: string) {
    this.childNodes = val ? [new MiniText(String(val), this.ownerDocument)] : [];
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

function getReactProps(el: MiniElement): Record<string, unknown> {
  const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
  return key
    ? ((el as unknown as Record<string, unknown>)[key] as Record<
        string,
        unknown
      >)
    : {};
}

function findElements(
  root: MiniNode,
  predicate: (el: MiniElement) => boolean,
): MiniElement[] {
  const out: MiniElement[] = [];
  const visit = (node: MiniNode) => {
    if (node instanceof MiniElement && predicate(node)) out.push(node);
    for (const child of node.childNodes) visit(child);
  };
  visit(root);
  return out;
}

function clickElement(el: MiniElement): void {
  const props = getReactProps(el);
  const onClick = props.onClick as
    | ((e: { currentTarget: MiniElement; target: MiniElement }) => void)
    | undefined;
  if (!onClick) {
    throw new Error(`No onClick handler found on <${el.tagName}> "${el.textContent}"`);
  }
  onClick({ currentTarget: el, target: el });
}

function changeSelect(el: MiniElement, nextValue: string): void {
  const props = getReactProps(el);
  const onChange = props.onChange as
    | ((e: { target: { value: string }; currentTarget: { value: string } }) => void)
    | undefined;
  if (!onChange) {
    throw new Error(`No onChange handler found on <${el.tagName}>`);
  }
  el.value = nextValue;
  onChange({ target: { value: nextValue }, currentTarget: { value: nextValue } });
}

function makeSpecies(
  id: string,
  nameIt: string,
  types: PokemonSpecies['types'],
): PokemonSpecies {
  return {
    id,
    dexNumber: id === 'pikachu' ? 25 : 1,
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
    knownMoveIds: [],
    statuses: [],
    heldItem: undefined,
    isWild: false,
    ...overrides,
  } as unknown as PokemonInstance;
}

const pikachuSpecies = makeSpecies('pikachu', 'Pikachu', ['Electric']);
const charmanderSpecies = makeSpecies('charmander', 'Charmander', ['Fire']);

const mockTypeChart: TypeChart = {
  Rock: { Fire: 2, Electric: 1 },
} as unknown as TypeChart;

const mockGameData: GameData = {
  pokedex: [pikachuSpecies, charmanderSpecies],
  speciesMap: {
    pikachu: pikachuSpecies,
    charmander: charmanderSpecies,
  },
  moves: [],
  movesMap: {},
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
  typeChart: mockTypeChart,
} as unknown as GameData;

function makeBaseTrainer(): Trainer {
  return normalizeTrainer({
    name: 'Ash',
    rank: 'starter',
    money: 1500,
    badges: 0,
    inventory: {},
    megaCharges: 0,
  });
}

function makeHudCtx(
  overrides: {
    battlefield?: Partial<BattlefieldState>;
    ctx?: Partial<ArenaBattleHudCtx>;
  } = {},
): ArenaBattleHudCtx {
  const atk = makePokemon('atk-1', 'pikachu', 'Pikachu');
  const def = makePokemon('def-1', 'charmander', 'Charmander', {
    isWild: true,
  });
  const battlefield: BattlefieldState = {
    ...createEmptyBattlefield(),
    battleFormat: '1v1' as BattleFormat,
    allySideIds: ['atk-1'],
    foeSideIds: ['def-1'],
    ...(overrides.battlefield ?? {}),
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
    trainer: makeBaseTrainer(),
    isLive: false,
    activeDefenseMode: 'tabletop',
    activeWeather: 'none',
    activeArena: arena,
    masterBattleOptions: {},
    activeBattlefield: battlefield,
    patchBattlefield: vi.fn(),
    applyWeatherChangeUnified: vi.fn(),
    handleToggleTrickRoom: vi.fn(),
    terrainRoundsLeft: battlefield.terrainRoundsLeft ?? 0,
    screenRoundsLeft: {
      attacker: battlefield.screenRoundsLeft?.attacker ?? {},
      defender: battlefield.screenRoundsLeft?.defender ?? {},
    },
    activeNpcRoster: [],
    npcByPokemonId: new Map(),
    roomCombatants: [],
    roomCombatantByRefId: new Map(),
    attacker: atk,
    defender: def,
    attackerRefId: 'atk-1',
    defenderRefId: 'def-1',
    attackerSpecies: pikachuSpecies,
    defenderSpecies: charmanderSpecies,
    activeTurnTracker: {
      active: false,
      round: 1,
      entries: [],
      activeTurnRefId: null,
      freeplayPaused: false,
    },
    activeTurnEntry: null,
    combatantsById: { 'atk-1': atk, 'def-1': def },
    battleSides: {
      format: '1v1',
      allySideIds: ['atk-1'],
      foeSideIds: ['def-1'],
      allActiveIds: ['atk-1', 'def-1'],
    },
    activeRedirections: [],
    resolvedMoveTargets: null,
    attackerDerived: calculateDerivedStats(atk, pikachuSpecies, 'tabletop'),
    defenderDerived: calculateDerivedStats(def, charmanderSpecies, 'tabletop'),
    trickRoomActive: false,
    setArenaModifier: vi.fn(),
    setRoomModifier: vi.fn(),
    applyArenaMoveStatChange: vi.fn(),
    applyRoomMoveStatChange: vi.fn(async () => ({
      changed: true,
      netValue: -1,
      buff: 0,
      debuff: -1,
    })),
    resetArenaModifiers: vi.fn(),
    resetRoomModifiers: vi.fn(),
    mutateCombatantPokemon: vi.fn(),
    logCombatEvent: vi.fn(),
    applyHeldBerryCheck: (pokemon) => ({ pokemon, logText: null }),
    addAllyRefId: '',
    setAddAllyRefId: vi.fn(),
    addFoeRefId: '',
    setAddFoeRefId: vi.fn(),
    allyBenchCandidates: [],
    foeBenchCandidates: [],
    handleChangeBattleFormat: vi.fn(),
    handleAddSlotToSide: vi.fn(),
    handleRemoveSlotFromSide: vi.fn(),
    handleSelectSlotAsAttacker: vi.fn(),
    handleToggleManualTarget: vi.fn(),
    ...(overrides.ctx ?? {}),
  };
}

let prevGlobals: {
  window: unknown;
  document: unknown;
  Node: unknown;
  Element: unknown;
  HTMLElement: unknown;
  HTMLIFrameElement: unknown;
  IS_REACT_ACT_ENVIRONMENT: unknown;
};

let miniDoc: MiniDocument;

beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  prevGlobals = {
    window: g.window,
    document: g.document,
    Node: g.Node,
    Element: g.Element,
    HTMLElement: g.HTMLElement,
    HTMLIFrameElement: g.HTMLIFrameElement,
    IS_REACT_ACT_ENVIRONMENT: g.IS_REACT_ACT_ENVIRONMENT,
  };
  miniDoc = new MiniDocument();
  const miniWin = {
    document: miniDoc,
    innerWidth: 1024,
    innerHeight: 768,
    addEventListener: () => {},
    removeEventListener: () => {},
    navigator: { userAgent: 'vitest' },
    HTMLIFrameElement: MiniIFrameElement,
  };
  miniDoc.defaultView = miniWin;
  g.window = miniWin;
  g.document = miniDoc;
  g.Node = MiniNode;
  g.Element = MiniElement;
  g.HTMLElement = MiniElement;
  g.HTMLIFrameElement = MiniIFrameElement;
  g.IS_REACT_ACT_ENVIRONMENT = true;
});

afterAll(() => {
  const g = globalThis as Record<string, unknown>;
  g.window = prevGlobals.window;
  g.document = prevGlobals.document;
  g.Node = prevGlobals.Node;
  g.Element = prevGlobals.Element;
  g.HTMLElement = prevGlobals.HTMLElement;
  g.HTMLIFrameElement = prevGlobals.HTMLIFrameElement;
  g.IS_REACT_ACT_ENVIRONMENT = prevGlobals.IS_REACT_ACT_ENVIRONMENT;
});

beforeEach(() => {
  setLanguage('it');
  replaceCombatantPokemonByModeMock.mockReset();
});

function mountMini(element: ReactElement): {
  container: MiniElement;
  unmount: () => void;
} {
  const container = miniDoc.createElement('div');
  miniDoc.body.appendChild(container);
  let root: Root | null = null;
  act(() => {
    root = createRoot(container as unknown as Element);
    root.render(element);
  });
  return {
    container,
    unmount: () => {
      act(() => {
        root?.unmount();
      });
      if (container.parentNode) container.parentNode.removeChild(container);
    },
  };
}

describe('BattlefieldQuickEditSheet', () => {
  it('renders nothing when closed and renders all unified condition controls when open', () => {
    const ctx = makeHudCtx();
    expect(
      renderToStaticMarkup(
        createElement(BattlefieldQuickEditSheet, {
          open: false,
          onClose: vi.fn(),
          ctx,
        }),
      ),
    ).toBe('');

    const html = renderToStaticMarkup(
      createElement(BattlefieldQuickEditSheet, {
        open: true,
        onClose: vi.fn(),
        ctx,
      }),
    );
    expect(html).toContain('Condizioni del Campo');
    expect(html).toContain('Meteo &amp; Distortozona');
    expect(html).toContain('Campo Attivo (Terrain)');
    expect(html).toContain('Ventoincoda (+2 Destrezza)');
    expect(html).toContain('Barriere (Screens)');
    expect(html).toContain('Lato Attaccante');
    expect(html).toContain('Lato Difensore');
    expect(html).toContain('Riparo (Cover) &amp; Sfida Ambientale');
  });

  it('exposes six <h3> section headings under <h2> and labels all four mirrored Defender/Attacker toggle groups', () => {
    const ctx = makeHudCtx();
    const { container, unmount } = mountMini(
      createElement(BattlefieldQuickEditSheet, {
        open: true,
        onClose: vi.fn(),
        ctx,
      }),
    );

    const h2s = findElements(container, (el) => el.tagName === 'H2');
    expect(h2s).toHaveLength(1);
    expect(h2s[0]?.getAttribute('id')).toBe('battlefield-quick-edit-title');

    const h3s = findElements(container, (el) => el.tagName === 'H3');
    expect(h3s.map((h) => h.textContent.trim())).toEqual([
      'Meteo & Distortozona',
      'Campo Attivo (Terrain)',
      'Ventoincoda (+2 Destrezza)',
      'Barriere (Screens)',
      "Trappole d'Ingresso (Hazards)",
      'Riparo (Cover) & Sfida Ambientale',
    ]);

    const fieldsets = findElements(
      container,
      (el) => el.tagName === 'FIELDSET',
    );
    expect(fieldsets).toHaveLength(4);
    const legends = fieldsets.map(
      (fs) =>
        findElements(fs, (el) => el.tagName === 'LEGEND')[0]?.textContent.trim() ??
        '',
    );
    expect(legends).toEqual([
      'Sul Difensore',
      "Sull'Attaccante",
      'Lato Attaccante',
      'Lato Difensore',
    ]);

    for (const fs of fieldsets) {
      const toggleButtons = findElements(
        fs,
        (el) =>
          el.tagName === 'BUTTON' && el.getAttribute('aria-pressed') !== null,
      );
      expect(toggleButtons.length).toBeGreaterThanOrEqual(3);
    }

    unmount();
  });

  it('invokes applyWeatherChangeUnified, handleToggleTrickRoom, and patchBattlefield for Terrain, Tailwind, Screens, Hazards, Cover, and EnvChallenge', () => {
    const patchBattlefield = vi.fn();
    const applyWeatherChangeUnified = vi.fn();
    const handleToggleTrickRoom = vi.fn();
    const ctx: BattlefieldQuickEditSheetCtx = makeHudCtx({
      ctx: {
        patchBattlefield,
        applyWeatherChangeUnified,
        handleToggleTrickRoom,
      },
    });

    const { container, unmount } = mountMini(
      createElement(BattlefieldQuickEditSheet, {
        open: true,
        onClose: vi.fn(),
        ctx,
      }),
    );

    const buttons = findElements(container, (el) => el.tagName === 'BUTTON');
    const findBtn = (needle: string) => {
      const match = buttons.find((b) => b.textContent.includes(needle));
      if (!match) throw new Error(`Button "${needle}" not found`);
      return match;
    };

    // Weather
    act(() => clickElement(findBtn('Pioggia')));
    expect(applyWeatherChangeUnified).toHaveBeenCalledWith('rain');

    // Trick Room
    act(() => clickElement(findBtn('Distortozona')));
    expect(handleToggleTrickRoom).toHaveBeenCalledTimes(1);

    // Terrain
    act(() => clickElement(findBtn('Campo Elettrico')));
    expect(patchBattlefield).toHaveBeenCalledWith(
      expect.objectContaining({ terrain: 'electric', terrainRoundsLeft: 5 }),
    );

    // Tailwind Attaccante toggle
    act(() => clickElement(findBtn('🍃 Att.')));
    expect(patchBattlefield).toHaveBeenCalledWith({
      attackerTailwindRounds: 4,
    });

    // Screens (Riflesso on Defender is first Riflesso button)
    act(() => clickElement(findBtn('Riflesso')));
    expect(patchBattlefield).toHaveBeenCalledWith({
      defenderScreens: ['reflect'],
    });

    // Hazards — Lato Attaccante (first Levitoroccia button) & Lato Difensore (second Levitoroccia button)
    const rockButtons = buttons.filter((b) =>
      b.textContent.includes('Levitoroccia'),
    );
    expect(rockButtons.length).toBe(2);
    act(() => clickElement(rockButtons[0]));
    expect(patchBattlefield).toHaveBeenCalledWith({
      attackerHazards: ['stealth-rock'],
    });
    act(() => clickElement(rockButtons[1]));
    expect(patchBattlefield).toHaveBeenCalledWith({
      defenderHazards: ['stealth-rock'],
    });

    // Cover & Environmental Challenge selects
    const selects = findElements(container, (el) => el.tagName === 'SELECT');
    expect(selects.length).toBe(2);
    act(() => changeSelect(selects[0], 'half'));
    expect(patchBattlefield).toHaveBeenCalledWith({ defenderCover: 'half' });
    act(() => changeSelect(selects[1], 'minefield'));
    expect(patchBattlefield).toHaveBeenCalledWith({
      envChallenge: 'minefield',
    });

    unmount();
  });

  it('manually applies attackerHazards and defenderHazards with sticky-web Dexterity penalty in local and live modes', () => {
    const applyArenaMoveStatChange = vi.fn();
    const applyRoomMoveStatChange = vi.fn(async () => ({
      changed: true,
      netValue: -1,
      buff: 0,
      debuff: -1,
    }));
    const logCombatEvent = vi.fn();

    const localCtx = makeHudCtx({
      battlefield: {
        attackerHazards: ['stealth-rock', 'sticky-web'],
        defenderHazards: ['stealth-rock', 'sticky-web'],
      },
      ctx: {
        isLive: false,
        applyArenaMoveStatChange,
        applyRoomMoveStatChange,
        logCombatEvent,
      },
    });

    const { container, unmount } = mountMini(
      createElement(BattlefieldQuickEditSheet, {
        open: true,
        onClose: vi.fn(),
        ctx: localCtx,
      }),
    );

    const buttons = findElements(container, (el) => el.tagName === 'BUTTON');
    const applyAtkBtn = buttons.find((b) =>
      b.textContent.includes("Applica Trappole all'Ingresso dell'Attaccante"),
    );
    const applyDefBtn = buttons.find((b) =>
      b.textContent.includes("Applica Trappole all'Ingresso del Difensore"),
    );
    expect(applyAtkBtn).toBeDefined();
    expect(applyDefBtn).toBeDefined();

    act(() => clickElement(applyAtkBtn!));
    expect(replaceCombatantPokemonByModeMock).toHaveBeenCalledWith(
      false,
      'atk-1',
      expect.objectContaining({ instanceId: 'atk-1' }),
    );
    expect(applyArenaMoveStatChange).toHaveBeenCalledWith(
      'attacker',
      'dexterity',
      -1,
    );

    act(() => clickElement(applyDefBtn!));
    expect(replaceCombatantPokemonByModeMock).toHaveBeenCalledWith(
      false,
      'def-1',
      expect.objectContaining({ instanceId: 'def-1' }),
    );
    expect(applyArenaMoveStatChange).toHaveBeenCalledWith(
      'defender',
      'dexterity',
      -1,
    );
    expect(logCombatEvent).toHaveBeenCalled();

    unmount();

    // Live mode dispatches applyRoomMoveStatChange
    const liveCtx = makeHudCtx({
      battlefield: {
        attackerHazards: ['sticky-web'],
      },
      ctx: {
        isLive: true,
        applyArenaMoveStatChange,
        applyRoomMoveStatChange,
      },
    });
    const liveMount = mountMini(
      createElement(BattlefieldQuickEditSheet, {
        open: true,
        onClose: vi.fn(),
        ctx: liveCtx,
      }),
    );
    const liveApplyAtk = findElements(
      liveMount.container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.textContent.includes("Applica Trappole all'Ingresso dell'Attaccante"),
    )[0];
    act(() => clickElement(liveApplyAtk));
    expect(applyRoomMoveStatChange).toHaveBeenCalledWith(
      'attacker',
      'dexterity',
      -1,
    );
    liveMount.unmount();
  });
});

describe('ArenaBattleHud interactive condition bar', () => {
  it('always renders the header Campo trigger button even with no active conditions and opens the sheet on click', () => {
    const ctx = makeHudCtx();
    const { container, unmount } = mountMini(
      createElement(ArenaBattleHud, { ctx, hideCombatLog: true }),
    );

    expect(findElements(container, (el) => el.tagName === 'DIALOG')).toHaveLength(
      0,
    );

    const triggerBtn = findElements(
      container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.getAttribute('aria-label') === 'Modifica condizioni del campo',
    )[0];
    expect(triggerBtn).toBeDefined();

    act(() => clickElement(triggerBtn));
    const dialogs = findElements(container, (el) => el.tagName === 'DIALOG');
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0].textContent).toContain('Condizioni del Campo');

    unmount();
  });

  it('counts both attackerHazards and defenderHazards, renders Cover and EnvChallenge badges as buttons, and focuses the tapped section', () => {
    const ctx = makeHudCtx({
      battlefield: {
        terrain: 'electric',
        terrainRoundsLeft: 4,
        attackerHazards: ['stealth-rock'],
        defenderHazards: ['spikes', 'sticky-web'],
        attackerScreens: ['reflect'],
        defenderCover: 'half',
        envChallenge: 'minefield',
      },
      ctx: {
        activeWeather: 'rain',
        trickRoomActive: true,
      },
    });

    const { container, unmount } = mountMini(
      createElement(ArenaBattleHud, { ctx, hideCombatLog: true }),
    );

    const buttons = findElements(container, (el) => el.tagName === 'BUTTON');
    const hazardsBadge = buttons.find((b) =>
      b.textContent.includes('Trappole: 3'),
    );
    const coverBadge = buttons.find((b) => b.textContent.includes('Riparo:'));
    const envBadge = buttons.find((b) => b.textContent.includes('Sfida:'));
    const weatherBadge = buttons.find((b) =>
      b.textContent.includes('Meteo: Pioggia'),
    );
    const terrainBadge = buttons.find((b) =>
      b.textContent.includes('Campo: Campo Elettrico (4R)'),
    );
    const trickRoomBadge = buttons.find((b) =>
      b.textContent.includes('Distortozona'),
    );

    expect(hazardsBadge).toBeDefined();
    expect(coverBadge).toBeDefined();
    expect(envBadge).toBeDefined();
    expect(weatherBadge).toBeDefined();
    expect(terrainBadge).toBeDefined();
    expect(trickRoomBadge).toBeDefined();

    // Tapping Hazards badge opens sheet focused on hazards section
    act(() => clickElement(hazardsBadge!));
    const hazardsSection = findElements(
      container,
      (el) => el.getAttribute('data-section') === 'hazards',
    )[0];
    expect(hazardsSection).toBeDefined();
    expect(hazardsSection.getAttribute('class') ?? '').toContain('ring-2');

    unmount();
  });

  it('exposes aria-haspopup="dialog" without aria-expanded on all eight battlefield dialog triggers and wires conditional aria-controls on + Slot', () => {
    const ctx = makeHudCtx({
      battlefield: {
        terrain: 'electric',
        terrainRoundsLeft: 4,
        attackerHazards: ['stealth-rock'],
        defenderHazards: ['spikes'],
        attackerScreens: ['reflect'],
        defenderCover: 'half',
        envChallenge: 'minefield',
      },
      ctx: {
        activeWeather: 'rain',
        trickRoomActive: true,
      },
    });

    const { container, unmount } = mountMini(
      createElement(ArenaBattleHud, { ctx, hideCombatLog: true }),
    );

    const buttons = findElements(container, (el) => el.tagName === 'BUTTON');
    const battlefieldTriggers = [
      buttons.find(
        (b) => b.getAttribute('aria-label') === 'Modifica condizioni del campo',
      ),
      buttons.find((b) => b.textContent.includes('Meteo: Pioggia')),
      buttons.find((b) => b.textContent.includes('Campo: Campo Elettrico')),
      buttons.find((b) => b.textContent.includes('Distortozona')),
      buttons.find((b) => b.textContent.includes('Barriere: 1')),
      buttons.find((b) => b.textContent.includes('Trappole: 2')),
      buttons.find((b) => b.textContent.includes('Riparo:')),
      buttons.find((b) => b.textContent.includes('Sfida:')),
    ];
    expect(battlefieldTriggers).toHaveLength(8);
    for (const btn of battlefieldTriggers) {
      expect(btn).toBeDefined();
      expect(btn!.getAttribute('aria-haspopup')).toBe('dialog');
      expect(btn!.getAttribute('aria-expanded')).toBeNull();
    }

    // Opening the sheet must not add aria-expanded to any dialog trigger
    act(() => clickElement(battlefieldTriggers[0]!));
    const allDialogTriggersAfterOpen = findElements(
      container,
      (el) =>
        el.tagName === 'BUTTON' && el.getAttribute('aria-haspopup') === 'dialog',
    );
    expect(allDialogTriggersAfterOpen.length).toBeGreaterThanOrEqual(8);
    for (const btn of allDialogTriggersAfterOpen) {
      expect(btn.getAttribute('aria-expanded')).toBeNull();
    }

    // Inline + Slot disclosure omits aria-controls when collapsed and matches panel id when open
    const addSlotBtn = buttons.find(
      (b) => b.getAttribute('aria-label') === 'Aggiungi Slot allo schieramento',
    );
    expect(addSlotBtn).toBeDefined();
    expect(addSlotBtn!.getAttribute('aria-expanded')).toBe('false');
    expect(addSlotBtn!.getAttribute('aria-controls')).toBeNull();
    expect(
      findElements(container, (el) => el.getAttribute('id') === 'arena-add-slot-bar'),
    ).toHaveLength(0);

    act(() => clickElement(addSlotBtn!));
    expect(addSlotBtn!.getAttribute('aria-expanded')).toBe('true');
    expect(addSlotBtn!.getAttribute('aria-controls')).toBe('arena-add-slot-bar');
    expect(
      findElements(container, (el) => el.getAttribute('id') === 'arena-add-slot-bar'),
    ).toHaveLength(1);

    act(() => clickElement(addSlotBtn!));
    expect(addSlotBtn!.getAttribute('aria-expanded')).toBe('false');
    expect(addSlotBtn!.getAttribute('aria-controls')).toBeNull();
    expect(
      findElements(container, (el) => el.getAttribute('id') === 'arena-add-slot-bar'),
    ).toHaveLength(0);

    unmount();
  });
});

describe('MasterActionsTab (Tab 3) & MasterControlsTab (Tab 4) heading hygiene and both-side hazards', () => {
  it('Tab 3 MasterActionsTab shows no Terrain, Screens, Hazards, Cover, or EnvChallenge summary counters', () => {
    const hudCtx = makeHudCtx({
      battlefield: {
        terrain: 'electric',
        terrainRoundsLeft: 4,
        attackerScreens: ['reflect'],
        defenderHazards: ['stealth-rock'],
        defenderCover: 'half',
        envChallenge: 'minefield',
      },
    });

    const actionsCtx = {
      ...hudCtx,
      normalizedTrainer: hudCtx.trainer,
      groupedRoomCombatants: [],
      groupedLocalCombatants: [],
      addCaughtOrObtainedPokemon: vi.fn(),
      removeWildPokemon: vi.fn(),
      addRoomCaughtPokemon: vi.fn(async () => undefined),
      removeRoomWild: vi.fn(async () => undefined),
      activeSceneClock: {
        day: 1,
        timeOfDay: 'day',
        environment: 'open',
        sceneCount: 1,
      },
      isTrackerAutoCounting: false,
      setLastCapturedWildInfo: vi.fn(),
      effectiveAttackerActionNumber: 1,
      effectiveHoldBackHalf: false,
      effectiveShieldActive: false,
      effectiveExtraDice: 0,
      effectiveAccuracyResult: null,
      effectiveReactionResult: null,
      effectiveBallId: 'pokeball',
      effectiveThrowRollResult: null,
      effectiveCaptureResult: null,
      attackerIgnoredPain: 0,
      selectedMove: null,
      hitChecklist: null,
      overrideOutOfRange: false,
      resolveHitBusy: false,
      recruitBusy: false,
      setRecruitBusy: vi.fn(),
      recruitInFlightRef: { current: false },
      patchLiveBattle: vi.fn(),
      handleCompleteBattleWithRewards: vi.fn(async () => undefined),
      handleReaction: vi.fn(),
      handleUseDefenderReactionMove: vi.fn(),
      incrementCombatantActions: vi.fn(),
      handleEndRound: vi.fn(),
      isNight: false,
      inCave: false,
      inWater: false,
      hasCaptureEnvOverride: false,
      setIsNightOverride: vi.fn(),
      setInCaveOverride: vi.fn(),
      setInWaterOverride: vi.fn(),
      consumeBallFromBag: true,
      setConsumeBallFromBag: vi.fn(),
      addedCaughtMsg: null,
      setAddedCaughtMsg: vi.fn(),
      addCaughtBusy: false,
      ballFetchMsg: null,
      captureParams: null,
      escapeMasterOverride: false,
      setEscapeMasterOverride: vi.fn(),
      lastWildEscapeResult: null,
      handleRollTrainerThrow: vi.fn(),
      handleAttemptCapture: vi.fn(),
      handleAddCaughtToTeam: vi.fn(),
      handleAttemptWildEscape: vi.fn(),
      effectiveSceneIgnoredPain: 0,
    } as unknown as MasterActionsTabCtx;

    const html = renderToStaticMarkup(
      createElement(MasterActionsTab, { ctx: actionsCtx }),
    );
    expect(html).toContain('Azioni Speciali — Multi-Colpo, 2 Turni, Reazioni &amp; Fuga');
    expect(html).not.toContain('Combattimento Avanzato — Campo, Barriere, Trappole');
    expect(html).not.toContain('Barriere: 1');
    expect(html).not.toContain('Trappole: 1');
    expect(html).not.toContain('Campo Minato');
  });

  it('Tab 4 MasterControlsTab removes Reactions & Escape from battlefield heading and exposes both attackerHazards and defenderHazards', () => {
    const hudCtx = makeHudCtx({
      battlefield: {
        attackerHazards: ['stealth-rock'],
        defenderHazards: ['spikes', 'sticky-web'],
      },
    });

    const controlsCtx = {
      ...hudCtx,
      normalizedTrainer: hudCtx.trainer,
      setArenaActionNumber: vi.fn(),
      setRoomActionNumber: vi.fn(async () => undefined),
      patchMasterOptionsUnified: vi.fn(),
      groupedRoomCombatants: [],
      groupedLocalCombatants: [],
      attackerCombatant: null,
      defenderCombatant: null,
      isTrackerAutoCounting: false,
      effectiveAttackerActionNumber: 1,
      effectiveDefenderActionNumber: 1,
      effectiveAttackerInit: null,
      effectiveDefenderInit: null,
      inflictTargetSide: { attacker: 'burn1', defender: 'burn1' },
      setInflictTargetSide: vi.fn(),
      handleResetEncounterUnified: vi.fn(),
    } as unknown as MasterControlsTabCtx;

    const html = renderToStaticMarkup(
      createElement(MasterControlsTab, { ctx: controlsCtx }),
    );
    expect(html).toContain('Campo, Barriere &amp; Trappole');
    expect(html).not.toContain('Reazioni &amp; Fuga');
    expect(html).toContain('Trappole: 3');
    expect(html).toContain("Trappole d&#x27;Ingresso (Lato Attaccante)");
    expect(html).toContain("Trappole d&#x27;Ingresso (Lato Difensore)");
    expect(html).toContain(
      "Applica Trappole all&#x27;Ingresso dell&#x27;Attaccante",
    );
    expect(html).toContain(
      "Applica Trappole all&#x27;Ingresso del Difensore",
    );
  });
});
