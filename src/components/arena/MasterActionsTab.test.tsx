import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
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
import type { GameData } from '../../hooks/useGameData';
import type {
  ArenaState,
  ItemData,
  PokemonInstance,
  PokemonSpecies,
  StatModifiers,
  Trainer,
  TurnTrackerState,
  TypeChart,
} from '../../types';
import type { MasterActionsTabCtx } from './masterUiTypes';

interface ApplyTrainerItemResult {
  ok: boolean;
  updatedPokemon: PokemonInstance;
  messageIt: string;
  warningIt?: string;
}

const applyTrainerItemToPokemonMock = vi.fn<
  (params: {
    pokemon: PokemonInstance;
    item: ItemData;
  }) => ApplyTrainerItemResult
>();

const replaceCombatantPokemonByModeMock = vi.fn<
  (isLive: boolean, refId: string, updated: PokemonInstance) => void
>();

vi.mock('../../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useGameStore')>();
  return {
    ...actual,
    applyTrainerItemToPokemon: (params: {
      pokemon: PokemonInstance;
      item: ItemData;
    }) => applyTrainerItemToPokemonMock(params),
  };
});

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

import { MasterActionsTab } from './MasterActionsTab';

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
  documentElement: MiniElement;
  body: MiniElement;
  head: MiniElement;
  activeElement: MiniElement | null = null;
  defaultView: unknown = null;

  constructor() {
    super(9, '#document', null as unknown as MiniDocument);
    this.ownerDocument = this;
    this.documentElement = new MiniElement('html', this);
    this.head = new MiniElement('head', this);
    this.body = new MiniElement('body', this);
    this.documentElement.appendChild(this.head);
    this.documentElement.appendChild(this.body);
  }

  createElement(tagName: string): MiniElement {
    return new MiniElement(tagName, this);
  }

  createElementNS(ns: string, tagName: string): MiniElement {
    const el = new MiniElement(tagName, this);
    el.namespaceURI = ns;
    return el;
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

type SavedGlobals = {
  window: unknown;
  document: unknown;
  Node: unknown;
  Element: unknown;
  HTMLElement: unknown;
  HTMLIFrameElement: unknown;
  IS_REACT_ACT_ENVIRONMENT: unknown;
};

let savedGlobals: SavedGlobals;
let miniDoc: MiniDocument;

beforeAll(() => {
  const g = globalThis as Record<string, unknown>;
  savedGlobals = {
    window: g.window,
    document: g.document,
    Node: g.Node,
    Element: g.Element,
    HTMLElement: g.HTMLElement,
    HTMLIFrameElement: g.HTMLIFrameElement,
    IS_REACT_ACT_ENVIRONMENT: g.IS_REACT_ACT_ENVIRONMENT,
  };
  miniDoc = new MiniDocument();
  const miniWindow = {
    document: miniDoc,
    addEventListener() {},
    removeEventListener() {},
    matchMedia: () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }),
    requestAnimationFrame: (cb: () => void) => setTimeout(cb, 0),
    cancelAnimationFrame: (id: ReturnType<typeof setTimeout>) =>
      clearTimeout(id),
    HTMLElement: MiniElement,
    HTMLIFrameElement: MiniIFrameElement,
    Element: MiniElement,
    Node: MiniNode,
    navigator: { userAgent: 'node' },
  };
  miniDoc.defaultView = miniWindow;
  g.window = miniWindow;
  g.document = miniDoc;
  g.Node = MiniNode;
  g.Element = MiniElement;
  g.HTMLElement = MiniElement;
  g.HTMLIFrameElement = MiniIFrameElement;
  g.IS_REACT_ACT_ENVIRONMENT = true;
});

afterAll(() => {
  const g = globalThis as Record<string, unknown>;
  g.window = savedGlobals.window;
  g.document = savedGlobals.document;
  g.Node = savedGlobals.Node;
  g.Element = savedGlobals.Element;
  g.HTMLElement = savedGlobals.HTMLElement;
  g.HTMLIFrameElement = savedGlobals.HTMLIFrameElement;
  g.IS_REACT_ACT_ENVIRONMENT = savedGlobals.IS_REACT_ACT_ENVIRONMENT;
});

function mountTab(ctx: MasterActionsTabCtx): {
  root: Root;
  container: MiniElement;
  unmount: () => void;
} {
  const container = miniDoc.createElement('div');
  miniDoc.body.appendChild(container);
  const root = createRoot(container as unknown as HTMLElement);
  act(() => {
    root.render(createElement(MasterActionsTab, { ctx }));
  });
  return {
    root,
    container,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      if (container.parentNode) {
        container.parentNode.removeChild(container);
      }
    },
  };
}

function findButtons(root: MiniNode): MiniElement[] {
  const result: MiniElement[] = [];
  const visit = (node: MiniNode) => {
    if (node instanceof MiniElement && node.tagName === 'BUTTON') {
      result.push(node);
    }
    for (const child of node.childNodes) {
      visit(child);
    }
  };
  visit(root);
  return result;
}

function clickElement(el: MiniElement): void {
  const record = el as unknown as Record<string, unknown>;
  const propsKey = Object.keys(record).find((k) =>
    k.startsWith('__reactProps$'),
  );
  expect(propsKey).toBeDefined();
  const props = record[propsKey!] as { onClick?: () => void };
  expect(typeof props.onClick).toBe('function');
  act(() => {
    props.onClick?.();
  });
}

const SUPER_POTION: ItemData = {
  id: 'super-potion',
  name: 'Super Potion',
  nameIt: 'Superpozione',
  category: 'healing',
  price: 500,
  description: 'Restores 2 HP.',
  descriptionIt: 'Ripristina 2 PS.',
  effect: 'heal_hp',
  healAmount: 2,
  inBattleUsable: true,
} as unknown as ItemData;

const SPECIES_PIKACHU: PokemonSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  nameIt: 'Pikachu',
  types: ['Electric'],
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
  heightMeters: 0.4,
  weightKg: 6.0,
  evolutions: [],
  learnset: [],
} as unknown as PokemonSpecies;

function makePokemon(
  instanceId: string,
  nickname: string,
  currentHp = 4,
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'pikachu',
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
    currentHp,
    currentWill: 4,
    happiness: 2,
    loyalty: 2,
    battlesWon: 0,
    abilityId: 'static',
    nature: 'Modesta',
    knownMoveIds: [],
    status: null,
    secondaryStatuses: [],
    heldItemId: null,
    isWild: false,
  } as unknown as PokemonInstance;
}

const ZERO_MODIFIERS: StatModifiers = {
  strength: 0,
  dexterity: 0,
  special: 0,
  defense: 0,
  spDefense: 0,
  accuracy: 0,
};

function makeCtx(overrides: {
  activeTurnTracker?: TurnTrackerState;
  isTrackerAutoCounting?: boolean;
  attackerRefId?: string;
  defenderRefId?: string;
  isLive?: boolean;
} = {}) {
  const attacker = makePokemon('atk-1', 'Sparky', 3);
  const defender = makePokemon('def-1', 'Volt', 5);
  const attackerDerived = calculateDerivedStats(
    attacker,
    SPECIES_PIKACHU,
    'tabletop',
  );
  const defenderDerived = calculateDerivedStats(
    defender,
    SPECIES_PIKACHU,
    'tabletop',
  );
  const trainer = normalizeTrainer({
    name: 'Red',
    inventory: { 'super-potion': 2 },
  } as Partial<Trainer>);

  const data: GameData = {
    pokedex: [SPECIES_PIKACHU],
    speciesMap: { pikachu: SPECIES_PIKACHU },
    moves: [],
    movesMap: {},
    abilities: [],
    abilitiesMap: {},
    items: [SUPER_POTION],
    itemsMap: { 'super-potion': SUPER_POTION },
    typeChart: {} as TypeChart,
  } as unknown as GameData;

  const activeArena: ArenaState = {
    round: 1,
    attackerId: attacker.instanceId,
    defenderId: defender.instanceId,
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: ZERO_MODIFIERS,
    defenderModifiers: ZERO_MODIFIERS,
    combatLog: [],
    battlefield: createEmptyBattlefield(),
  };

  const incrementCombatantActions = vi.fn<
    (
      refId: string | null,
      side: 'attacker' | 'defender' | null,
      count?: number,
    ) => void
  >();
  const logCombatEvent = vi.fn<(kind: string, text: string) => void>();

  const defaultTracker: TurnTrackerState = {
    active: true,
    entries: [
      {
        refId: 'atk-1',
        name: 'Sparky',
        side: 'ally',
        initiative: 6,
        actionsTaken: 0,
        actedThisRound: false,
      },
      {
        refId: 'def-1',
        name: 'Volt',
        side: 'foe',
        initiative: 5,
        actionsTaken: 0,
        actedThisRound: false,
      },
    ],
    activeTurnRefId: 'atk-1',
  } as unknown as TurnTrackerState;

  const ctx = {
    data,
    trainer,
    normalizedTrainer: trainer,
    addCaughtOrObtainedPokemon: () => {},
    removeWildPokemon: () => {},
    addRoomCaughtPokemon: async () => undefined,
    removeRoomWild: async () => undefined,
    isLive: overrides.isLive ?? false,
    applyArenaMoveStatChange: () => {},
    applyRoomMoveStatChange: async () => undefined,
    activeDefenseMode: 'tabletop',
    activeWeather: 'none',
    activeSceneClock: { day: 1, timeOfDay: 'morning', environment: 'plains' },
    activeTurnTracker: overrides.activeTurnTracker ?? defaultTracker,
    isTrackerAutoCounting: overrides.isTrackerAutoCounting ?? true,
    activeArena,
    masterBattleOptions: {
      allowFreeTransformations: false,
      allowMultiBattle: false,
    },
    activeBattlefield: activeArena.battlefield,
    patchBattlefield: () => {},
    attacker,
    defender,
    attackerRefId: overrides.attackerRefId ?? 'atk-1',
    defenderRefId: overrides.defenderRefId ?? 'def-1',
    attackerSpecies: SPECIES_PIKACHU,
    defenderSpecies: SPECIES_PIKACHU,
    setLastCapturedWildInfo: () => {},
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
    terrainRoundsLeft: 0,
    resolveHitBusy: false,
    recruitBusy: false,
    setRecruitBusy: () => {},
    recruitInFlightRef: { current: false },
    attackerDerived,
    defenderDerived,
    mutateCombatantPokemon: () => {},
    logCombatEvent,
    patchLiveBattle: () => {},
    applyHeldBerryCheck: () => {},
    handleCompleteBattleWithRewards: () => {},
    handleReaction: () => {},
    handleUseDefenderReactionMove: () => {},
    incrementCombatantActions,
    handleEndRound: () => {},
    isNight: false,
    inCave: false,
    inWater: false,
    hasCaptureEnvOverride: false,
    setIsNightOverride: () => {},
    setInCaveOverride: () => {},
    setInWaterOverride: () => {},
    consumeBallFromBag: true,
    setConsumeBallFromBag: () => {},
    addedCaughtMsg: null,
    setAddedCaughtMsg: () => {},
    addCaughtBusy: false,
    ballFetchMsg: null,
    captureParams: null,
    escapeMasterOverride: false,
    setEscapeMasterOverride: () => {},
    lastWildEscapeResult: null,
    handleRollTrainerThrow: () => {},
    handleAttemptCapture: () => {},
    handleAddCaughtToTeam: () => {},
    handleAttemptWildEscape: () => {},
    effectiveSceneIgnoredPain: {},
  } as unknown as MasterActionsTabCtx;

  return {
    ctx,
    attacker,
    incrementCombatantActions,
    logCombatEvent,
  };
}

describe('MasterActionsTab bag item turn action tracking', () => {
  beforeEach(() => {
    applyTrainerItemToPokemonMock.mockReset();
    replaceCombatantPokemonByModeMock.mockReset();
  });

  it('increments activeTurnRefId with attacker side when auto-counting is enabled', () => {
    const { ctx, attacker, incrementCombatantActions, logCombatEvent } =
      makeCtx({
        isTrackerAutoCounting: true,
        activeTurnTracker: {
          active: true,
          entries: [],
          activeTurnRefId: 'atk-1',
        } as unknown as TurnTrackerState,
      });
    const healed = { ...attacker, currentHp: 5 };
    applyTrainerItemToPokemonMock.mockReturnValue({
      ok: true,
      updatedPokemon: healed,
      messageIt: 'Superpozione usata su Sparky (+2 PS).',
    });

    const { container, unmount } = mountTab(ctx);
    try {
      const bagBtn = findButtons(container).find((b) =>
        b.textContent.includes('Superpozione'),
      );
      expect(bagBtn).toBeDefined();
      clickElement(bagBtn!);

      expect(replaceCombatantPokemonByModeMock).toHaveBeenCalledWith(
        false,
        'atk-1',
        healed,
      );
      expect(incrementCombatantActions).toHaveBeenCalledTimes(1);
      expect(incrementCombatantActions).toHaveBeenCalledWith(
        'atk-1',
        'attacker',
        1,
      );
      expect(logCombatEvent).toHaveBeenCalledWith(
        'info',
        'Superpozione usata su Sparky (+2 PS).',
      );
    } finally {
      unmount();
    }
  });

  it('increments activeTurnRefId with defender side when defender holds the active turn', () => {
    const { ctx, attacker, incrementCombatantActions } = makeCtx({
      isTrackerAutoCounting: true,
      activeTurnTracker: {
        active: true,
        entries: [],
        activeTurnRefId: 'def-1',
      } as unknown as TurnTrackerState,
    });
    applyTrainerItemToPokemonMock.mockReturnValue({
      ok: true,
      updatedPokemon: { ...attacker, currentHp: 5 },
      messageIt: 'Superpozione usata su Sparky (+2 PS).',
    });

    const { container, unmount } = mountTab(ctx);
    try {
      const bagBtn = findButtons(container).find((b) =>
        b.textContent.includes('Superpozione'),
      );
      clickElement(bagBtn!);

      expect(incrementCombatantActions).toHaveBeenCalledTimes(1);
      expect(incrementCombatantActions).toHaveBeenCalledWith(
        'def-1',
        'defender',
        1,
      );
    } finally {
      unmount();
    }
  });

  it('falls back to attackerRefId with attacker side when activeTurnRefId is null', () => {
    const { ctx, attacker, incrementCombatantActions } = makeCtx({
      isTrackerAutoCounting: true,
      activeTurnTracker: {
        active: true,
        entries: [],
        activeTurnRefId: null,
      } as unknown as TurnTrackerState,
    });
    applyTrainerItemToPokemonMock.mockReturnValue({
      ok: true,
      updatedPokemon: { ...attacker, currentHp: 5 },
      messageIt: 'Superpozione usata su Sparky (+2 PS).',
    });

    const { container, unmount } = mountTab(ctx);
    try {
      const bagBtn = findButtons(container).find((b) =>
        b.textContent.includes('Superpozione'),
      );
      clickElement(bagBtn!);

      expect(incrementCombatantActions).toHaveBeenCalledTimes(1);
      expect(incrementCombatantActions).toHaveBeenCalledWith(
        'atk-1',
        'attacker',
        1,
      );
    } finally {
      unmount();
    }
  });

  it('passes null side when activeTurnRefId belongs to a third combatant', () => {
    const { ctx, attacker, incrementCombatantActions } = makeCtx({
      isTrackerAutoCounting: true,
      activeTurnTracker: {
        active: true,
        entries: [],
        activeTurnRefId: 'ally-2',
      } as unknown as TurnTrackerState,
    });
    applyTrainerItemToPokemonMock.mockReturnValue({
      ok: true,
      updatedPokemon: { ...attacker, currentHp: 5 },
      messageIt: 'Superpozione usata su Sparky (+2 PS).',
    });

    const { container, unmount } = mountTab(ctx);
    try {
      const bagBtn = findButtons(container).find((b) =>
        b.textContent.includes('Superpozione'),
      );
      clickElement(bagBtn!);

      expect(incrementCombatantActions).toHaveBeenCalledTimes(1);
      expect(incrementCombatantActions).toHaveBeenCalledWith('ally-2', null, 1);
    } finally {
      unmount();
    }
  });

  it('does not call incrementCombatantActions when isTrackerAutoCounting is false', () => {
    const { ctx, attacker, incrementCombatantActions } = makeCtx({
      isTrackerAutoCounting: false,
    });
    const healed = { ...attacker, currentHp: 5 };
    applyTrainerItemToPokemonMock.mockReturnValue({
      ok: true,
      updatedPokemon: healed,
      messageIt: 'Superpozione usata su Sparky (+2 PS).',
    });

    const { container, unmount } = mountTab(ctx);
    try {
      const bagBtn = findButtons(container).find((b) =>
        b.textContent.includes('Superpozione'),
      );
      clickElement(bagBtn!);

      expect(replaceCombatantPokemonByModeMock).toHaveBeenCalledWith(
        false,
        'atk-1',
        healed,
      );
      expect(incrementCombatantActions).not.toHaveBeenCalled();
    } finally {
      unmount();
    }
  });

  it('does not call incrementCombatantActions or replace combatant when applyTrainerItemToPokemon returns ok: false', () => {
    const { ctx, attacker, incrementCombatantActions, logCombatEvent } =
      makeCtx({
        isTrackerAutoCounting: true,
      });
    applyTrainerItemToPokemonMock.mockReturnValue({
      ok: false,
      updatedPokemon: attacker,
      messageIt: 'Sparky ha già tutti i PS.',
    });

    const { container, unmount } = mountTab(ctx);
    try {
      const bagBtn = findButtons(container).find((b) =>
        b.textContent.includes('Superpozione'),
      );
      clickElement(bagBtn!);

      expect(replaceCombatantPokemonByModeMock).not.toHaveBeenCalled();
      expect(incrementCombatantActions).not.toHaveBeenCalled();
      expect(logCombatEvent).toHaveBeenCalledWith(
        'info',
        'Sparky ha già tutti i PS.',
      );
    } finally {
      unmount();
    }
  });
});
