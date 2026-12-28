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
import type { RoomCombatant } from '../../services/roomHelpers';
import { useGameStore } from '../../store/useGameStore';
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
import type { LocalCombatantGroup, RoomCombatantGroup } from './types';
import type { MasterActionsTabCtx } from './masterUiTypes';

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
  rerender: (nextCtx: MasterActionsTabCtx) => void;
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
    rerender: (nextCtx: MasterActionsTabCtx) => {
      act(() => {
        root.render(createElement(MasterActionsTab, { ctx: nextCtx }));
      });
    },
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

function findElements(
  root: MiniNode,
  predicate: (el: MiniElement) => boolean,
): MiniElement[] {
  const result: MiniElement[] = [];
  const visit = (node: MiniNode) => {
    if (node instanceof MiniElement && predicate(node)) {
      result.push(node);
    }
    for (const child of node.childNodes) {
      visit(child);
    }
  };
  visit(root);
  return result;
}

function findButtons(root: MiniNode): MiniElement[] {
  return findElements(root, (el) => el.tagName === 'BUTTON');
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

function toggleCheckbox(el: MiniElement, checked: boolean): void {
  const record = el as unknown as Record<string, unknown>;
  const propsKey = Object.keys(record).find((k) =>
    k.startsWith('__reactProps$'),
  );
  expect(propsKey).toBeDefined();
  const props = record[propsKey!] as {
    onChange?: (e: { target: { checked: boolean } }) => void;
  };
  expect(typeof props.onChange).toBe('function');
  el.checked = checked;
  act(() => {
    props.onChange?.({ target: { checked } });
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
  healHp: 2,
  inBattleUsable: true,
} as unknown as ItemData;

const REVIVE: ItemData = {
  id: 'revive',
  name: 'Revive',
  nameIt: 'Revitalizzante',
  category: 'healing',
  price: 1500,
  description: 'Revives a fainted Pokemon.',
  descriptionIt: 'Rianima un Pokémon svenuto.',
  revive: true,
  healHp: 2,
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
  currentHp: number,
  extra: Partial<PokemonInstance> = {},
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
    statuses: [],
    heldItem: null,
    isWild: false,
    ...extra,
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

function makeBattleCtx(options: {
  isLive?: boolean;
  attacker?: PokemonInstance | null;
  attackerRefId?: string | null;
  defender?: PokemonInstance | null;
  defenderRefId?: string | null;
  combatantsById: Record<string, PokemonInstance | undefined>;
  groupedLocalCombatants?: LocalCombatantGroup[];
  groupedRoomCombatants?: RoomCombatantGroup[];
}) {
  const trainer = normalizeTrainer({
    name: 'Red',
    inventory: { 'super-potion': 3, revive: 2 },
  } as Partial<Trainer>);
  useGameStore.getState().updateTrainer(trainer);

  const data: GameData = {
    pokedex: [SPECIES_PIKACHU],
    speciesMap: { pikachu: SPECIES_PIKACHU },
    moves: [],
    movesMap: {},
    abilities: [],
    abilitiesMap: {},
    items: [SUPER_POTION, REVIVE],
    itemsMap: { 'super-potion': SUPER_POTION, revive: REVIVE },
    typeChart: {} as TypeChart,
  } as unknown as GameData;

  const attacker = options.attacker === undefined ? null : options.attacker;
  const defender = options.defender === undefined ? null : options.defender;
  const attackerRefId =
    options.attackerRefId === undefined
      ? (attacker?.instanceId ?? null)
      : options.attackerRefId;
  const defenderRefId =
    options.defenderRefId === undefined
      ? (defender?.instanceId ?? null)
      : options.defenderRefId;

  const activeArena: ArenaState = {
    round: 1,
    attackerId: attackerRefId,
    defenderId: defenderRefId,
    attackerActionNumber: 1,
    defenderActionNumber: 1,
    attackerModifiers: ZERO_MODIFIERS,
    defenderModifiers: ZERO_MODIFIERS,
    combatLog: [],
    battlefield: createEmptyBattlefield(),
  };

  const logCombatEvent = vi.fn<(kind: string, text: string) => void>();
  const incrementCombatantActions = vi.fn<
    (
      refId: string | null,
      side: 'attacker' | 'defender' | null,
      count?: number,
    ) => void
  >();

  const ctx = {
    data,
    trainer,
    normalizedTrainer: trainer,
    combatantsById: options.combatantsById,
    groupedRoomCombatants: options.groupedRoomCombatants ?? [],
    groupedLocalCombatants: options.groupedLocalCombatants ?? [],
    addCaughtOrObtainedPokemon: () => {},
    removeWildPokemon: () => {},
    addRoomCaughtPokemon: async () => undefined,
    removeRoomWild: async () => undefined,
    isLive: options.isLive ?? false,
    applyArenaMoveStatChange: () => {},
    applyRoomMoveStatChange: async () => undefined,
    activeDefenseMode: 'tabletop',
    activeWeather: 'none',
    activeSceneClock: { day: 1, timeOfDay: 'morning', environment: 'plains' },
    activeTurnTracker: {
      active: false,
      entries: [],
      activeTurnRefId: null,
    } as unknown as TurnTrackerState,
    isTrackerAutoCounting: false,
    activeArena,
    masterBattleOptions: {
      allowFreeTransformations: false,
      allowMultiBattle: false,
    },
    activeBattlefield: activeArena.battlefield,
    patchBattlefield: () => {},
    attacker,
    defender,
    attackerRefId,
    defenderRefId,
    attackerSpecies: attacker ? SPECIES_PIKACHU : undefined,
    defenderSpecies: defender ? SPECIES_PIKACHU : undefined,
    setLastCapturedWildInfo: () => {},
    effectiveAttackerActionNumber: 1,
    effectiveHoldBackHalf: false,
    effectiveShieldActive: false,
    effectiveExtraDice: 0,
    effectiveAccuracyResult: null,
    effectiveReactionResult: null,
    effectiveBallId: 'poke-ball',
    effectiveThrowRollResult: null,
    effectiveCaptureResult: null,
    attackerIgnoredPain: 0,
    selectedMove: undefined,
    hitChecklist: null,
    overrideOutOfRange: false,
    terrainRoundsLeft: 0,
    resolveHitBusy: false,
    recruitBusy: false,
    setRecruitBusy: () => {},
    recruitInFlightRef: { current: false },
    attackerDerived: attacker
      ? calculateDerivedStats(attacker, SPECIES_PIKACHU, 'tabletop')
      : null,
    defenderDerived: defender
      ? calculateDerivedStats(defender, SPECIES_PIKACHU, 'tabletop')
      : null,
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

  return { ctx, logCombatEvent, incrementCombatantActions };
}

describe('MasterActionsTab inline battle bag target selector', () => {
  beforeEach(() => {
    replaceCombatantPokemonByModeMock.mockReset();
  });

  it('renders grouped local targets with PS/KO badges, defaults to attacker for 1-tap heal, and revives a benched KO target in 2 taps', () => {
    const activeAtk = makePokemon('atk-1', 'Sparky', 3);
    const benchedKo = makePokemon('bench-ko', 'PichuKO', 0);
    const wildMon = makePokemon('wild-1', 'Rattata', 2, { isWild: true });
    const npcMon = makePokemon('npc-1', 'OnixPNG', 4);

    const { ctx, logCombatEvent } = makeBattleCtx({
      isLive: false,
      attacker: activeAtk,
      defender: wildMon,
      combatantsById: {
        'atk-1': activeAtk,
        'bench-ko': benchedKo,
        'wild-1': wildMon,
        'npc-1': npcMon,
      },
      groupedLocalCombatants: [
        { key: 'team', label: 'Squadra di Red', items: [activeAtk, benchedKo] },
        { key: 'wild', label: 'Selvatici', items: [wildMon] },
        { key: 'npc:brock', label: 'PNG: Brock', items: [npcMon] },
      ],
    });

    const { container, unmount } = mountTab(ctx);
    try {
      expect(container.textContent).toContain('Borsa in Lotta (su Sparky)');
      expect(container.textContent).toContain('Squadra di Red');
      expect(container.textContent).toContain('Selvatici');
      expect(container.textContent).toContain('PNG: Brock');

      const buttons = findButtons(container);
      const sparkyChip = buttons.find((b) =>
        b.textContent.includes('Sparky') && b.textContent.includes('3 PS'),
      );
      const koChip = buttons.find((b) =>
        b.textContent.includes('PichuKO') && b.textContent.includes('KO'),
      );
      const wildChip = buttons.find((b) =>
        b.textContent.includes('Rattata') && b.textContent.includes('2 PS'),
      );
      const npcChip = buttons.find((b) =>
        b.textContent.includes('OnixPNG') && b.textContent.includes('4 PS'),
      );
      expect(sparkyChip?.getAttribute('aria-pressed')).toBe('true');
      expect(koChip?.getAttribute('aria-pressed')).toBe('false');
      expect(wildChip).toBeDefined();
      expect(npcChip).toBeDefined();

      // Tap 1: select benched KO combatant
      clickElement(koChip!);
      expect(container.textContent).toContain('Borsa in Lotta (su PichuKO)');
      expect(koChip!.getAttribute('aria-pressed')).toBe('true');

      // Tap 2: tap Revive item
      const reviveBtn = findButtons(container).find((b) =>
        b.textContent.includes('Revitalizzante'),
      );
      expect(reviveBtn).toBeDefined();
      clickElement(reviveBtn!);

      expect(replaceCombatantPokemonByModeMock).toHaveBeenCalledTimes(1);
      expect(replaceCombatantPokemonByModeMock).toHaveBeenCalledWith(
        false,
        'bench-ko',
        expect.objectContaining({
          instanceId: 'bench-ko',
          currentHp: expect.any(Number),
        }),
      );
      const updatedPokemon =
        replaceCombatantPokemonByModeMock.mock.calls[0]?.[2];
      expect(updatedPokemon?.currentHp).toBeGreaterThan(0);
      expect(logCombatEvent).toHaveBeenCalledWith(
        'info',
        expect.stringContaining('PichuKO'),
      );
    } finally {
      unmount();
    }
  });

  it('defaults to the new active attacker whenever attackerRefId changes', () => {
    const atk1 = makePokemon('atk-1', 'Sparky', 3);
    const atk2 = makePokemon('atk-2', 'Raichu', 4);
    const bench = makePokemon('bench-1', 'Eevee', 2);

    const baseGroups: LocalCombatantGroup[] = [
      { key: 'team', label: 'Squadra di Red', items: [atk1, atk2, bench] },
    ];
    const combatantsById = {
      'atk-1': atk1,
      'atk-2': atk2,
      'bench-1': bench,
    };

    const first = makeBattleCtx({
      attacker: atk1,
      attackerRefId: 'atk-1',
      combatantsById,
      groupedLocalCombatants: baseGroups,
    });
    const { container, rerender, unmount } = mountTab(first.ctx);
    try {
      const benchChip = findButtons(container).find((b) =>
        b.textContent.includes('Eevee'),
      );
      clickElement(benchChip!);
      expect(container.textContent).toContain('Borsa in Lotta (su Eevee)');

      const second = makeBattleCtx({
        attacker: atk2,
        attackerRefId: 'atk-2',
        combatantsById,
        groupedLocalCombatants: baseGroups,
      });
      rerender(second.ctx);

      expect(container.textContent).toContain('Borsa in Lotta (su Raichu)');
      const raichuChip = findButtons(container).find(
        (b) =>
          b.getAttribute('aria-pressed') !== null &&
          b.textContent.includes('Raichu'),
      );
      expect(raichuChip?.getAttribute('aria-pressed')).toBe('true');
    } finally {
      unmount();
    }
  });

  it('stays enabled when no active attacker is selected and falls back to the first roster combatant', () => {
    const bench1 = makePokemon('bench-1', 'Bulba', 2);
    const bench2 = makePokemon('bench-2', 'Squirtle', 1);

    const { ctx } = makeBattleCtx({
      attacker: null,
      attackerRefId: null,
      defender: null,
      defenderRefId: null,
      combatantsById: {
        'bench-1': bench1,
        'bench-2': bench2,
      },
      groupedLocalCombatants: [
        { key: 'team', label: 'Squadra di Red', items: [bench1, bench2] },
      ],
    });

    const { container, unmount } = mountTab(ctx);
    try {
      expect(container.textContent).toContain('Borsa in Lotta (su Bulba)');

      const squirtleChip = findButtons(container).find((b) =>
        b.textContent.includes('Squirtle'),
      );
      clickElement(squirtleChip!);
      expect(container.textContent).toContain('Borsa in Lotta (su Squirtle)');

      const potionBtn = findButtons(container).find((b) =>
        b.textContent.includes('Superpozione'),
      );
      expect(potionBtn).toBeDefined();
      clickElement(potionBtn!);

      expect(replaceCombatantPokemonByModeMock).toHaveBeenCalledWith(
        false,
        'bench-2',
        expect.objectContaining({ instanceId: 'bench-2', currentHp: 3 }),
      );
    } finally {
      unmount();
    }
  });

  it('supports Live Room mode groupedRoomCombatants and updates the selected refId with isLive=true', () => {
    const p1Active = makePokemon('pk-1', 'Charmander', 4);
    const p2Bench = makePokemon('pk-2', 'Vulpix', 1);

    const roomGroups: RoomCombatantGroup[] = [
      {
        key: 'player:p1',
        label: 'Giocatore: Red',
        items: [
          {
            refId: 'p1::pk-1',
            ownerId: 'p1',
            ownerName: 'Red',
            pokemon: p1Active,
            isLocalOwner: true,
          } as unknown as RoomCombatant,
        ],
      },
      {
        key: 'player:p2',
        label: 'Giocatore: Blue',
        items: [
          {
            refId: 'p2::pk-2',
            ownerId: 'p2',
            ownerName: 'Blue',
            pokemon: p2Bench,
            isLocalOwner: false,
          } as unknown as RoomCombatant,
        ],
      },
    ];

    const { ctx } = makeBattleCtx({
      isLive: true,
      attacker: p1Active,
      attackerRefId: 'p1::pk-1',
      combatantsById: {
        'p1::pk-1': p1Active,
        'p2::pk-2': p2Bench,
      },
      groupedRoomCombatants: roomGroups,
    });

    const { container, unmount } = mountTab(ctx);
    try {
      expect(container.textContent).toContain('Borsa in Lotta (su Charmander)');
      const vulpixChip = findButtons(container).find((b) =>
        b.textContent.includes('Vulpix') && b.textContent.includes('1 PS'),
      );
      expect(vulpixChip).toBeDefined();
      clickElement(vulpixChip!);

      const potionBtn = findButtons(container).find((b) =>
        b.textContent.includes('Superpozione'),
      );
      clickElement(potionBtn!);

      expect(replaceCombatantPokemonByModeMock).toHaveBeenCalledWith(
        true,
        'p2::pk-2',
        expect.objectContaining({ instanceId: 'pk-2', currentHp: 3 }),
      );
    } finally {
      unmount();
    }
  });

  it('enforces Corebook v3.0 ITA next-day heal lock by default and honors Override Master on a selected non-attacker target', () => {
    const activeAtk = makePokemon('atk-1', 'Sparky', 4);
    const lockedBench = makePokemon('bench-lock', 'Snorlax', 2, {
      healLockedUntilNextDay: true,
    });

    const { ctx, logCombatEvent } = makeBattleCtx({
      attacker: activeAtk,
      attackerRefId: 'atk-1',
      combatantsById: {
        'atk-1': activeAtk,
        'bench-lock': lockedBench,
      },
      groupedLocalCombatants: [
        {
          key: 'team',
          label: 'Squadra di Red',
          items: [activeAtk, lockedBench],
        },
      ],
    });

    const { container, unmount } = mountTab(ctx);
    try {
      const lockedChip = findButtons(container).find((b) =>
        b.textContent.includes('Snorlax'),
      );
      clickElement(lockedChip!);

      // Without Override Master -> blocked by next-day heal lock
      const potionBtn = findButtons(container).find((b) =>
        b.textContent.includes('Superpozione'),
      );
      clickElement(potionBtn!);
      expect(replaceCombatantPokemonByModeMock).not.toHaveBeenCalled();
      expect(logCombatEvent).toHaveBeenCalledWith(
        'info',
        expect.stringContaining('giorno successivo'),
      );

      // Enable Override Master -> bypasses lock and logs override warning
      const overrideCheckbox = findElements(
        container,
        (el) =>
          el.tagName === 'INPUT' &&
          (el.type === 'checkbox' || el.getAttribute('type') === 'checkbox'),
      )[0];
      expect(overrideCheckbox).toBeDefined();
      toggleCheckbox(overrideCheckbox!, true);

      clickElement(potionBtn!);
      expect(replaceCombatantPokemonByModeMock).toHaveBeenCalledWith(
        false,
        'bench-lock',
        expect.objectContaining({ instanceId: 'bench-lock', currentHp: 4 }),
      );
      expect(logCombatEvent).toHaveBeenLastCalledWith(
        'info',
        expect.stringContaining('Override Master'),
      );
    } finally {
      unmount();
    }
  });
});
