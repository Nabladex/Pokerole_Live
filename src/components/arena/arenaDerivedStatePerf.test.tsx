import {
  act,
  createElement,
  useMemo,
  useState,
} from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateDerivedStats, createEmptyBattlefield } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import { resetLanguageStoreForTests, setLanguage } from '../../i18n';
import { useGameStore } from '../../store/useGameStore';
import type {
  ArenaState,
  MoveData,
  NpcTrainer,
  PokemonInstance,
  PokemonSpecies,
  StatModifiers,
  TypeChart,
} from '../../types';
import { ArenaBattleHud, ArenaCombatLogSection } from './ArenaBattleHud';
import { ArenaMasterBanners } from './ArenaMasterBanners';
import { ArenaReactionsAndPivot } from './ArenaReactionsAndPivot';
import { ArenaTurnTrackerBar } from './ArenaTurnTrackerBar';
import { MasterActionsTab } from './MasterActionsTab';
import { MasterControlsTab } from './MasterControlsTab';
import { MasterFightTab } from './MasterFightTab';
import { MasterSwitchTab } from './MasterSwitchTab';
import {
  buildNpcByPokemonIdMap,
  buildRoomCombatantByRefIdMap,
  resolveCombatantOwnerBadge,
} from './helpers';
import type {
  ArenaBattleHudCtx,
  ArenaCombatLogSectionCtx,
  ArenaMasterBannersCtx,
  ArenaTurnTrackerBarCtx,
} from './masterUiTypes';
type RoomCombatant = Parameters<typeof buildRoomCombatantByRefIdMap>[0][number];
import { EMPTY_BATTLEFIELD, useArenaDerivedState } from './useArenaDerivedState';
import { useMasterArenaDerivedState } from './useMasterArenaDerivedState';

const playerArenaViewRenderCounter = { count: 0 };

vi.mock('../PlayerArenaView', () => ({
  PlayerArenaView: () => {
    playerArenaViewRenderCounter.count += 1;
    return createElement('div', { 'data-testid': 'mock-player-arena-view' });
  },
}));

import { PlayerArenaShell } from './PlayerArenaShell';

// Minimal in-memory DOM shim so react-dom/client can run real React 19
// fiber reconciliation, React.memo bailouts, and React.Profiler in Node.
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

class MiniIFrameElement extends MiniElement {}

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

function mountInMiniDom(element: ReturnType<typeof createElement>): {
  root: Root;
  container: MiniElement;
  unmount: () => void;
} {
  const container = miniDoc.createElement('div');
  miniDoc.body.appendChild(container);
  const root = createRoot(container as unknown as HTMLElement);
  act(() => {
    root.render(element);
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
    knownMoveIds: ['thunderbolt'],
    statuses: [],
    heldItem: undefined,
    isWild: false,
    ...overrides,
  } as unknown as PokemonInstance;
}

const thunderboltMove: MoveData = {
  id: 'thunderbolt',
  name: 'Thunderbolt',
  nameIt: 'Fulmine',
  type: 'Electric',
  category: 'Special',
  power: 3,
  accuracy: 'Dexterity + Channel',
  damagePool: 'Special + 3',
  target: 'Foe',
  effect: '',
  effectIt: '',
  addedEffects: [],
} as unknown as MoveData;

const pikachuSpecies = makeSpecies('pikachu', 'Pikachu', ['Electric']);
const bulbasaurSpecies = makeSpecies('bulbasaur', 'Bulbasaur', ['Grass']);

const mockGameData: GameData = {
  pokedex: [pikachuSpecies, bulbasaurSpecies],
  speciesMap: {
    pikachu: pikachuSpecies,
    bulbasaur: bulbasaurSpecies,
  },
  moves: [thunderboltMove],
  movesMap: { thunderbolt: thunderboltMove },
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
  typeChart: {
    Electric: { weaknesses: ['Ground'], resistances: ['Electric'], immunities: [] },
    Grass: { weaknesses: ['Fire'], resistances: ['Electric'], immunities: [] },
  } as unknown as TypeChart,
  learnsets: {},
  loaded: true,
  error: null,
} as unknown as GameData;

const zeroModifiers: StatModifiers = {
  strength: 0,
  dexterity: 0,
  special: 0,
  defense: 0,
  spDefense: 0,
  accuracy: 0,
};

describe('Arena derived state stabilization and indexed lookups', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    setLanguage('it');
    playerArenaViewRenderCounter.count = 0;
    const pkA = makePokemon('pk-a', 'pikachu', 'Sparky');
    const pkB = makePokemon('pk-b', 'bulbasaur', 'Sprout', { isWild: true });
    useGameStore.setState({
      team: [pkA],
      wildRoster: [pkB],
      npcRoster: [
        {
          id: 'npc-1',
          name: 'Brock',
          team: [makePokemon('npc-pk-1', 'bulbasaur', 'Onix-Jr')],
        } as unknown as NpcTrainer,
      ],
      arena: {
        activeNpcTrainerId: 'npc-1',
        attackerId: 'pk-a',
        defenderId: 'pk-b',
        attackerActionNumber: 1,
        defenderActionNumber: 1,
        attackerModifiers: zeroModifiers,
        defenderModifiers: zeroModifiers,
        selectedMoveId: 'thunderbolt',
        combatLog: [],
        battlefield: undefined,
      } as unknown as ArenaState,
    });
  });

  afterEach(() => {
    resetLanguageStoreForTests();
  });

  it('keeps EMPTY_BATTLEFIELD frozen and preserves derived references across unrelated re-renders', () => {
    expect(Object.isFrozen(EMPTY_BATTLEFIELD)).toBe(true);

    const snapshots: Array<ReturnType<typeof useArenaDerivedState>> = [];
    let bumpParent!: () => void;

    function Harness() {
      const [tick, setTick] = useState(0);
      bumpParent = () => setTick((t) => t + 1);
      const derived = useArenaDerivedState(mockGameData);
      snapshots.push(derived);
      return createElement('div', null, String(tick));
    }

    const { unmount } = mountInMiniDom(createElement(Harness));
    expect(snapshots).toHaveLength(1);

    act(() => {
      bumpParent();
    });
    expect(snapshots).toHaveLength(2);

    const [first, second] = snapshots;
    expect(first.activeBattlefield).toBe(EMPTY_BATTLEFIELD);
    expect(second.activeBattlefield).toBe(EMPTY_BATTLEFIELD);
    expect(Object.is(first.masterBattleOptions, second.masterBattleOptions)).toBe(
      true,
    );
    expect(Object.is(first.normalizedTrainer, second.normalizedTrainer)).toBe(
      true,
    );
    expect(Object.is(first.npcByPokemonId, second.npcByPokemonId)).toBe(true);
    expect(
      Object.is(first.roomCombatantByRefId, second.roomCombatantByRefId),
    ).toBe(true);
    expect(Object.is(first.patchBattlefield, second.patchBattlefield)).toBe(true);
    expect(
      Object.is(
        first.patchMasterOptionsUnified,
        second.patchMasterOptionsUnified,
      ),
    ).toBe(true);
    expect(
      Object.is(first.resolveCombatantByRef, second.resolveCombatantByRef),
    ).toBe(true);
    expect(
      Object.is(first.resolveTrainerEntryHp, second.resolveTrainerEntryHp),
    ).toBe(true);

    unmount();
  });

  it('keeps accuracyPreview referentially stable in useMasterArenaDerivedState when battlefield is absent', () => {
    const previews: Array<
      ReturnType<typeof useMasterArenaDerivedState>['accuracyPreview']
    > = [];
    let bumpParent!: () => void;

    function Harness() {
      const [tick, setTick] = useState(0);
      bumpParent = () => setTick((t) => t + 1);
      const derived = useArenaDerivedState(mockGameData);
      const masterDerived = useMasterArenaDerivedState(derived);
      previews.push(masterDerived.accuracyPreview);
      return createElement('div', null, String(tick));
    }

    const { unmount } = mountInMiniDom(createElement(Harness));
    expect(previews).toHaveLength(1);
    expect(previews[0]).not.toBeNull();

    act(() => {
      bumpParent();
    });
    expect(previews).toHaveLength(2);
    expect(Object.is(previews[0], previews[1])).toBe(true);

    unmount();
  });

  it('matches legacy linear owner badge resolution across NPC priority, live room, local team, and wild entries', () => {
    const sharedPk = makePokemon('shared-id', 'pikachu', 'Shared');
    const otherNpcPk = makePokemon('npc-2-only', 'bulbasaur', 'Other');
    const livePlayerPk = makePokemon('live-p1', 'pikachu', 'Volt');
    const localPk = makePokemon('local-p1', 'pikachu', 'Local');
    const wildPk = makePokemon('wild-p1', 'bulbasaur', 'Wild', { isWild: true });

    const npc1 = { id: 'npc-1', name: 'Misty', team: [sharedPk] } as NpcTrainer;
    const npc2 = {
      id: 'npc-2',
      name: 'Lt. Surge',
      team: [sharedPk, otherNpcPk],
    } as NpcTrainer;
    const npcTrainers = [npc1, npc2];

    const roomCombatants: RoomCombatant[] = [
      {
        refId: 'p1:live-p1',
        pokemon: livePlayerPk,
        ownerId: 'p1',
        ownerName: 'Ash',
        isLocalOwner: false,
      },
      {
        refId: 'npc:npc-2-only',
        pokemon: otherNpcPk,
        ownerId: 'npc',
        ownerName: 'Lt. Surge',
        isLocalOwner: false,
      },
    ];

    const npcMap = buildNpcByPokemonIdMap(npcTrainers, 'npc-2');
    const roomMap = buildRoomCombatantByRefIdMap(roomCombatants);

    const cases = [
      // Active NPC priority: npc-2 must win over npc-1 for 'shared-id'
      {
        refId: 'shared-id',
        pokemon: sharedPk,
        isLive: false,
        expectedLabel: 'Lt. Surge',
      },
      // Non-active NPC fallback
      {
        refId: 'npc:npc-2-only',
        pokemon: otherNpcPk,
        isLive: true,
        expectedLabel: 'Lt. Surge',
      },
      // Live room player
      {
        refId: 'p1:live-p1',
        pokemon: livePlayerPk,
        isLive: true,
        expectedLabel: 'Ash',
      },
      // Local team
      {
        refId: 'local-p1',
        pokemon: localPk,
        isLive: false,
        expectedLabel: 'Red',
      },
      // Wild
      {
        refId: 'wild-p1',
        pokemon: wildPk,
        isLive: false,
        expectedLabel: 'Selvatico',
      },
    ];

    for (const c of cases) {
      const legacy = resolveCombatantOwnerBadge({
        pkmn: c.pokemon,
        refId: c.refId,
        isLive: c.isLive,
        roomCombatants,
        npcRoster: npcTrainers,
        activeNpcTrainerId: 'npc-2',
        localTrainerName: 'Red',
      });
      const indexed = resolveCombatantOwnerBadge({
        pkmn: c.pokemon,
        refId: c.refId,
        isLive: c.isLive,
        roomCombatants,
        npcRoster: npcTrainers,
        activeNpcTrainerId: 'npc-2',
        localTrainerName: 'Red',
        npcByPokemonId: npcMap,
        roomCombatantByRefId: roomMap,
      });

      expect(indexed).toEqual(legacy);
      expect(indexed?.label).toBe(c.expectedLabel);
    }
  });

  it('avoids re-rendering memoized Master panels on tab switches and combat log drawer toggles', () => {
    const pkA = makePokemon('pk-a', 'pikachu', 'Sparky');
    const pkB = makePokemon('pk-b', 'bulbasaur', 'Sprout', { isWild: true });
    const derivedA = calculateDerivedStats(pkA, pikachuSpecies, 'videogame');
    const derivedB = calculateDerivedStats(pkB, bulbasaurSpecies, 'videogame');

    const baseArena: ArenaState = {
      round: 1,
      attackerId: pkA.instanceId,
      defenderId: pkB.instanceId,
      attackerActionNumber: 1,
      defenderActionNumber: 1,
      attackerModifiers: zeroModifiers,
      defenderModifiers: zeroModifiers,
      combatLog: [
        {
          id: 'log-1',
          round: 1,
          timestamp: new Date().toISOString(),
          text: 'Sparky usa Fulmine!',
          kind: 'attack',
        },
      ],
      battlefield: createEmptyBattlefield(),
    };

    const REACT_MEMO_TYPE = Symbol.for('react.memo');
    for (const panel of [
      ArenaMasterBanners,
      ArenaTurnTrackerBar,
      ArenaReactionsAndPivot,
      ArenaBattleHud,
      ArenaCombatLogSection,
      MasterFightTab,
      MasterSwitchTab,
      MasterActionsTab,
      MasterControlsTab,
    ]) {
      expect((panel as unknown as { $$typeof?: symbol }).$$typeof).toBe(
        REACT_MEMO_TYPE,
      );
    }

    const renders = {
      banners: 0,
      turnTracker: 0,
      battleHud: 0,
      combatLog: 0,
    };

    function instrumentCtx<T extends { isLive: boolean }>(
      obj: T,
      key: keyof typeof renders,
    ): T {
      Object.defineProperty(obj, 'isLive', {
        enumerable: true,
        configurable: true,
        get() {
          renders[key] += 1;
          return false;
        },
      });
      return obj;
    }

    let setTab!: (tab: 'fight' | 'controls') => void;
    let setDrawer!: (open: boolean) => void;
    let bumpUnrelated!: () => void;

    function MasterPanelsHarness() {
      const [masterArenaTab, setMasterArenaTab] = useState<'fight' | 'controls'>(
        'fight',
      );
      const [showCombatLogDrawer, setShowCombatLogDrawer] = useState(false);
      const [unrelatedTick, setUnrelatedTick] = useState(0);

      setTab = setMasterArenaTab;
      setDrawer = setShowCombatLogDrawer;
      bumpUnrelated = () => setUnrelatedTick((t) => t + 1);

      const bannersCtx = useMemo<ArenaMasterBannersCtx>(
        () =>
          instrumentCtx(
            {
              isLive: false,
              activeTurnTracker: {
                active: false,
                round: 1,
                entries: [],
                activeTurnRefId: null,
                paused: false,
              },
              victoryCandidate: null,
              dismissedVictoryKey: null,
              setDismissedVictoryKey: vi.fn(),
              masterBannerRef: { current: null },
              masterBannerTone: {
                container: '',
                dot: '',
                badge: '',
              },
              masterTurnBanner: {
                title: 'Turno',
                subtitle: '',
                ownerLabel: null,
                actorName: null,
                actionsUsed: 0,
                softLimit: 3,
                statusBadge: null,
                primaryActionLabel: null,
              },
              canAdvanceCurrentTurn: false,
              handleCompleteTurn: vi.fn(),
              handleCompleteBattleWithRewards: vi.fn(),
              battleFlowHint: null,
              activeArena: baseArena,
              activeBattlefield: EMPTY_BATTLEFIELD,
              attacker: pkA,
              defender: pkB,
              attackerRefId: pkA.instanceId,
              defenderRefId: pkB.instanceId,
              activeNpcTrainer: null,
              activeNpcRoster: [],
              activeNpcTrainerId: null,
              roomCombatants: [],
              team: [pkA],
              trainer: { name: 'Red' } as ArenaMasterBannersCtx['trainer'],
              npcByPokemonId: new Map(),
              roomCombatantByRefId: new Map(),
              handleSelectSlotAsAttacker: vi.fn(),
              setMasterArenaTab,
              pendingEntryAbilities: [],
              handleApplyPendingEntryAbility: vi.fn(),
              handleDismissPendingEntryAbility: vi.fn(),
              multiKoQueue: [],
              battleSides: {
                format: '1v1',
                allySideIds: [pkA.instanceId],
                foeSideIds: [pkB.instanceId],
              },
              activePendingReactions: [],
              pendingPivotSwitch: null,
              pendingEmergencyPivot: null,
              koNpcPrompt: null,
              combatantsById: {
                [pkA.instanceId]: pkA,
                [pkB.instanceId]: pkB,
              },
              data: mockGameData,
            } as unknown as ArenaMasterBannersCtx,
            'banners',
          ),
        [],
      );

      const turnTrackerCtx = useMemo<ArenaTurnTrackerBarCtx>(
        () =>
          instrumentCtx(
            {
              data: mockGameData,
              trainer: { name: 'Red' } as ArenaTurnTrackerBarCtx['trainer'],
              roomPlayerId: null,
              isLive: false,
              activeDefenseMode: 'videogame',
              activeArena: baseArena,
              activeBattlefield: EMPTY_BATTLEFIELD,
              activeNpcRoster: [],
              roomCombatants: [],
              allLocalCombatants: [pkA, pkB],
              attacker: pkA,
              defender: pkB,
              attackerRefId: pkA.instanceId,
              defenderRefId: pkB.instanceId,
              attackerSpecies: pikachuSpecies,
              defenderSpecies: bulbasaurSpecies,
              activeTurnTracker: {
                active: false,
                round: 1,
                entries: [],
                activeTurnRefId: null,
                paused: false,
              },
              isTrackerAutoCounting: false,
              sortedTurnEntries: [],
              activeTurnEntry: null,
              attackerTurnEntry: null,
              activeNpcTrainer: null,
              roomPlayersList: [],
              canAdvanceCurrentTurn: false,
              scheduleBannerScroll: vi.fn(),
              resolveTrainerEntryHp: vi.fn(() => null),
              resolveCombatantByRef: vi.fn(() => null),
              handleStartBattleRollInitiatives: vi.fn(),
              addCombatantRefId: '',
              setAddCombatantRefId: vi.fn(),
              switchLimitWarning: null,
              setSwitchLimitWarning: vi.fn(),
              hpByRefId: {},
              nextTurnPreview: null,
              handleToggleTrickRoom: vi.fn(),
              handleToggleFreeplayPause: vi.fn(),
              handleAddCombatantToTracker: vi.fn(),
              handleRemoveCombatantFromTracker: vi.fn(),
              handleAdjustTrackerActions: vi.fn(),
              handleDelayActiveTurn: vi.fn(),
              handleJumpToTurn: vi.fn(),
              handleCompleteTurn: vi.fn(),
              handleConsumeBlockingStatusAndAdvance: vi.fn(),
              handleEndRound: vi.fn(),
              handleResolveHitOneTap: vi.fn(),
              handleSelectSlotAsAttacker: vi.fn(),
              setMasterArenaTab,
              resolveMasterOwnerLabel: vi.fn(() => null),
              selectedMove: thunderboltMove,
              resolveHitBusy: false,
              masterTurnBanner: {
                title: 'Turno',
                subtitle: '',
                ownerLabel: null,
                actorName: null,
                actionsUsed: 0,
                softLimit: 3,
                statusBadge: null,
                primaryActionLabel: null,
              },
              masterBannerTone: {
                container: '',
                dot: '',
                badge: '',
              },
              trickRoomActive: false,
            } as unknown as ArenaTurnTrackerBarCtx,
            'turnTracker',
          ),
        [],
      );

      const battleHudCtx = useMemo<ArenaBattleHudCtx>(
        () =>
          instrumentCtx(
            {
              data: mockGameData,
              team: [pkA],
              trainer: { name: 'Red' } as ArenaBattleHudCtx['trainer'],
              isLive: false,
              isRoomMaster: false,
              activeDefenseMode: 'videogame',
              activeArena: baseArena,
              activeBattlefield: EMPTY_BATTLEFIELD,
              activeNpcRoster: [],
              activeNpcTrainerId: null,
              roomCombatants: [],
              npcByPokemonId: new Map(),
              roomCombatantByRefId: new Map(),
              attacker: pkA,
              defender: pkB,
              attackerRefId: pkA.instanceId,
              defenderRefId: pkB.instanceId,
              attackerSpecies: pikachuSpecies,
              defenderSpecies: bulbasaurSpecies,
              attackerDerived: derivedA,
              defenderDerived: derivedB,
              activeTurnTracker: {
                active: false,
                round: 1,
                entries: [],
                activeTurnRefId: null,
                paused: false,
              },
              isTrackerAutoCounting: false,
              battleSides: {
                allySideIds: [pkA.instanceId],
                foeSideIds: [pkB.instanceId],
              },
              combatantsById: {
                [pkA.instanceId]: pkA,
                [pkB.instanceId]: pkB,
              },
              activeRedirections: [],
              resolvedMoveTargets: null,
              manualTargetIds: null,
              quickEditSlot: null,
              setQuickEditSlot: vi.fn(),
              mutateCombatantPokemon: vi.fn(),
              logCombatEvent: vi.fn(),
              patchLiveBattle: vi.fn(),
              patchBattlefield: vi.fn(),
              setArenaModifier: vi.fn(),
              resetArenaModifiers: vi.fn(),
              setRoomModifier: vi.fn(),
              resetRoomModifiers: vi.fn(),
              setArenaActionNumber: vi.fn(),
              setRoomActionNumber: vi.fn(),
              handleSelectSlotAsAttacker: vi.fn(),
              handleToggleManualTarget: vi.fn(),
              handleQuickApplyFieldStatus: vi.fn(),
              handleSwapCombatants: vi.fn(),
              setMasterArenaTab,
              showCombatLogDrawer: false,
              setShowCombatLogDrawer,
              clearCombatLog: vi.fn(),
              clearRoomLog: vi.fn(),
            } as unknown as ArenaBattleHudCtx,
            'battleHud',
          ),
        [],
      );

      const combatLogCtx = useMemo<ArenaCombatLogSectionCtx>(
        () =>
          instrumentCtx(
            {
              isLive: false,
              activeArena: baseArena,
              showCombatLogDrawer,
              setShowCombatLogDrawer,
              clearCombatLog: vi.fn(),
              clearRoomLog: vi.fn(),
            },
            'combatLog',
          ),
        [showCombatLogDrawer],
      );

      return createElement(
        'div',
        { 'data-tab': masterArenaTab, 'data-tick': unrelatedTick },
        createElement(ArenaMasterBanners, { ctx: bannersCtx }),
        createElement(ArenaTurnTrackerBar, { ctx: turnTrackerCtx }),
        createElement(ArenaBattleHud, {
          ctx: battleHudCtx,
          hideCombatLog: true,
        }),
        createElement('div', { role: 'tabpanel', 'data-active-tab': masterArenaTab }),
        createElement(ArenaCombatLogSection, { ctx: combatLogCtx }),
      );
    }

    const { unmount } = mountInMiniDom(createElement(MasterPanelsHarness));
    const initialRenders = { ...renders };
    expect(initialRenders.banners).toBeGreaterThanOrEqual(1);
    expect(initialRenders.turnTracker).toBeGreaterThanOrEqual(1);
    expect(initialRenders.battleHud).toBeGreaterThanOrEqual(1);
    expect(initialRenders.combatLog).toBeGreaterThanOrEqual(1);

    // Switching masterArenaTab must not re-render unchanged memoized panels
    act(() => {
      setTab('controls');
    });
    expect(renders).toEqual(initialRenders);

    // Toggling combat log drawer only re-renders ArenaCombatLogSection
    act(() => {
      setDrawer(true);
    });
    expect(renders).toEqual({
      ...initialRenders,
      combatLog: initialRenders.combatLog + 1,
    });

    // Unrelated parent state updates cause zero panel renders
    act(() => {
      bumpUnrelated();
    });
    expect(renders).toEqual({
      ...initialRenders,
      combatLog: initialRenders.combatLog + 1,
    });

    unmount();
  });

  it('skips PlayerArenaView re-renders inside PlayerArenaShell when parent re-renders with unchanged inputs', () => {
    let bumpParent!: () => void;

    function ParentHarness() {
      const [tick, setTick] = useState(0);
      bumpParent = () => setTick((t) => t + 1);
      return createElement(
        'div',
        { 'data-tick': tick },
        createElement(PlayerArenaShell, { data: mockGameData }),
      );
    }

    const { unmount } = mountInMiniDom(createElement(ParentHarness));
    expect(playerArenaViewRenderCounter.count).toBe(1);

    act(() => {
      bumpParent();
    });
    expect(playerArenaViewRenderCounter.count).toBe(1);

    act(() => {
      bumpParent();
    });
    expect(playerArenaViewRenderCounter.count).toBe(1);

    unmount();
  });

  it('scales owner-badge lookups cleanly with indexed maps vs linear scans at 12 slots / 80 combatants', () => {
    const npcTrainers: NpcTrainer[] = Array.from({ length: 6 }, (_, nIdx) => ({
      id: `npc-${nIdx}`,
      name: `Leader ${nIdx}`,
      team: Array.from({ length: 6 }, (__, pIdx) =>
        makePokemon(`npc-${nIdx}-pk-${pIdx}`, 'pikachu', `NPC-${nIdx}-${pIdx}`),
      ),
    })) as unknown as NpcTrainer[];

    const roomCombatants: RoomCombatant[] = Array.from(
      { length: 44 },
      (_, idx) => {
        const pk = makePokemon(
          `room-pk-${idx}`,
          idx % 2 === 0 ? 'pikachu' : 'bulbasaur',
          `Room-${idx}`,
        );
        return {
          refId: `p${idx}:room-pk-${idx}`,
          pokemon: pk,
          ownerId: `p${idx}`,
          ownerName: `Player ${idx}`,
          isLocalOwner: idx === 0,
        };
      },
    );

    const activeSlots = [
      ...npcTrainers.slice(0, 6).map((npc) => ({
        refId: `npc:${npc.team[5].instanceId}`,
        pokemon: npc.team[5],
      })),
      ...roomCombatants.slice(38, 44).map((rc) => ({
        refId: rc.refId,
        pokemon: rc.pokemon,
      })),
    ];

    const npcMap = buildNpcByPokemonIdMap(npcTrainers, 'npc-0');
    const roomMap = buildRoomCombatantByRefIdMap(roomCombatants);

    const iterations = 400;
    const t0 = performance.now();
    for (let i = 0; i < iterations; i += 1) {
      for (const slot of activeSlots) {
        resolveCombatantOwnerBadge({
          pkmn: slot.pokemon,
          refId: slot.refId,
          isLive: true,
          roomCombatants,
          npcRoster: npcTrainers,
          activeNpcTrainerId: 'npc-0',
          localTrainerName: 'Red',
        });
      }
    }
    const linearMs = performance.now() - t0;

    const t1 = performance.now();
    for (let i = 0; i < iterations; i += 1) {
      for (const slot of activeSlots) {
        resolveCombatantOwnerBadge({
          pkmn: slot.pokemon,
          refId: slot.refId,
          isLive: true,
          roomCombatants,
          npcRoster: npcTrainers,
          activeNpcTrainerId: 'npc-0',
          localTrainerName: 'Red',
          npcByPokemonId: npcMap,
          roomCombatantByRefId: roomMap,
        });
      }
    }
    const indexedMs = performance.now() - t1;

    expect(indexedMs).toBeLessThan(linearMs);
  });
});
