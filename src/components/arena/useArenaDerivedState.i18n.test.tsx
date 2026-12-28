import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { GameData } from '../../hooks/useGameData';
import {
  formatLocalizedTime,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type {
  AbilityData,
  ArenaState,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';
import { useArenaDerivedState } from './useArenaDerivedState';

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

  appendChild(child: MiniNode): MiniNode {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  removeChild(child: MiniNode): MiniNode {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) this.childNodes.splice(idx, 1);
    child.parentNode = null;
    return child;
  }
}

class MiniElement extends MiniNode {
  tagName: string;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  style: Record<string, string> = {};
  options: MiniElement[] = [];

  constructor(tagName: string, ownerDocument: MiniDocument) {
    super(1, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
  }

  addEventListener(): void {}
  removeEventListener(): void {}
}

class MiniIFrameElement extends MiniElement {}

class MiniDocument extends MiniNode {
  documentElement: MiniElement;
  body: MiniElement;
  activeElement: MiniElement | null = null;
  defaultView: unknown = null;

  constructor() {
    super(9, '#document', null as unknown as MiniDocument);
    this.ownerDocument = this;
    this.documentElement = new MiniElement('html', this);
    this.body = new MiniElement('body', this);
    this.documentElement.appendChild(this.body);
  }

  createElement(tagName: string): MiniElement {
    return new MiniElement(tagName, this);
  }

  addEventListener(): void {}
  removeEventListener(): void {}
}

let savedGlobals: Record<string, unknown>;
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
  for (const [k, v] of Object.entries(savedGlobals)) {
    g[k] = v;
  }
});

function mountHook<T>(hookFn: () => T): {
  getLatest: () => T;
  unmount: () => void;
} {
  let latest!: T;
  function Harness() {
    latest = hookFn();
    return createElement('div');
  }
  const container = miniDoc.createElement('div');
  miniDoc.body.appendChild(container);
  const root: Root = createRoot(container as unknown as HTMLElement);
  act(() => {
    root.render(createElement(Harness));
  });
  return {
    getLatest: () => latest,
    unmount: () => {
      act(() => {
        root.unmount();
      });
      if (container.parentNode) container.parentNode.removeChild(container);
    },
  };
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
    socialAttributes: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
    skills: { brawl: 1, channel: 1, clash: 1, evasion: 1 },
    currentHp: 6,
    currentWill: 4,
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    abilityId: 'surge-surfer',
    nature: 'Modesta',
    knownMoveIds: [],
    statuses: [],
    isWild: false,
    ...overrides,
  };
}

const surgeSurfer: AbilityData = {
  id: 'surge-surfer',
  name: 'Surge Surfer',
  nameIt: 'Codasurf',
  descriptionIt: '',
  effectIt: '',
};

const pikachuSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 4,
  attributes: {
    strength: { min: 1, max: 5 },
    dexterity: { min: 1, max: 5 },
    vitality: { min: 1, max: 5 },
    special: { min: 1, max: 5 },
    insight: { min: 1, max: 5 },
  },
  abilities: ['surge-surfer'],
  suggestedRank: 'starter',
  evolutiveStage: 'First',
  evolutionInfoIt: '',
  heightM: 0.4,
  weightKg: 6,
  descriptionIt: '',
  learnset: [],
} as unknown as PokemonSpecies;

const mockData: GameData = {
  pokedex: [pikachuSpecies],
  speciesMap: { pikachu: pikachuSpecies },
  moves: [],
  movesMap: {},
  abilities: [surgeSurfer],
  abilitiesMap: { 'surge-surfer': surgeSurfer },
  items: [],
  itemsMap: {},
  typeChart: {} as TypeChart,
  learnsets: {},
  loaded: true,
  error: null,
} as unknown as GameData;

describe('useArenaDerivedState i18n (IT & EN)', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    setEnMessagesForTests(enMessages);
    setLanguage('it');

    const activeAlly = makePokemon('ally-1', 'pikachu', 'Sparky');
    const benchAlly = makePokemon('ally-2', 'pikachu', 'Bolt', { currentHp: 8 });
    const wildFoe = makePokemon('wild-1', 'pikachu', 'Zubat', {
      isWild: true,
      currentHp: 5,
    });

    useGameStore.setState({
      team: [activeAlly, benchAlly],
      wildRoster: [wildFoe],
      npcRoster: [],
      trainer: {
        ...useGameStore.getState().trainer,
        name: '',
      },
      arena: {
        round: 2,
        attackerId: 'ally-1',
        defenderId: 'wild-1',
        attackerActionNumber: 1,
        defenderActionNumber: 1,
        attackerModifiers: {},
        defenderModifiers: {},
        combatLog: [],
        battlefield: undefined,
      } as unknown as ArenaState,
    });

    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      roomDoc: null,
      role: null,
      playerId: '',
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      roomDoc: null,
      role: null,
      playerId: '',
    });
  });

  it('localizes resolveAbilityNameIt, grouped combatants, bench candidates, and combat log timestamps on language switch', () => {
    vi.useFakeTimers();
    const fixedDate = new Date(Date.UTC(2026, 11, 28, 14, 30, 5));
    vi.setSystemTime(fixedDate);

    const { getLatest, unmount } = mountHook(() =>
      useArenaDerivedState(mockData),
    );

    const itState = getLatest();
    expect(itState.resolveAbilityNameIt('surge-surfer')).toBe('Codasurf');
    expect(itState.groupedLocalCombatants.map((g) => g.label)).toEqual([
      'Squadra',
      'Selvatico',
    ]);
    expect(itState.allyBenchCandidates.map((c) => c.label)).toEqual([
      'Bolt (8 PS)',
    ]);
    expect(itState.buildCombatLogEntry('info', 'Test').timestamp).toBe(
      formatLocalizedTime(
        fixedDate,
        { hour: '2-digit', minute: '2-digit', second: '2-digit' },
        'it',
      ),
    );

    act(() => {
      setLanguage('en');
    });

    const enState = getLatest();
    expect(enState.resolveAbilityNameIt('surge-surfer')).toBe('Surge Surfer');
    expect(enState.groupedLocalCombatants.map((g) => g.label)).toEqual([
      'Team',
      'Wild',
    ]);
    expect(enState.allyBenchCandidates.map((c) => c.label)).toEqual([
      'Bolt (8 HP)',
    ]);
    expect(enState.buildCombatLogEntry('info', 'Test').timestamp).toBe(
      formatLocalizedTime(
        fixedDate,
        { hour: '2-digit', minute: '2-digit', second: '2-digit' },
        'en',
      ),
    );

    unmount();
  });

  it('sorts roomPlayersList using compareLocalizedText (case- and accent-insensitive base sensitivity)', () => {
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'LIVE1',
      role: 'master',
      playerId: 'master-1',
      roomDoc: {
        players: {
          p1: {
            playerId: 'p1',
            trainerName: 'zoe',
            trainerRank: 'starter',
            team: [],
          },
          p2: {
            playerId: 'p2',
            trainerName: 'Ash',
            trainerRank: 'starter',
            team: [],
          },
          p3: {
            playerId: 'p3',
            trainerName: 'brock',
            trainerRank: 'starter',
            team: [],
          },
          p4: {
            playerId: 'p4',
            trainerName: 'Érika',
            trainerRank: 'starter',
            team: [],
          },
        },
        wildRoster: [],
        npcRoster: [],
        arena: {
          round: 1,
          attackerId: null,
          defenderId: null,
          attackerActionNumber: 1,
          defenderActionNumber: 1,
          attackerModifiers: {},
          defenderModifiers: {},
          combatLog: [],
        },
      } as unknown as ReturnType<typeof useRoomStore.getState>['roomDoc'],
    });

    const { getLatest, unmount } = mountHook(() =>
      useArenaDerivedState(mockData),
    );

    expect(getLatest().roomPlayersList.map((p) => p.trainerName)).toEqual([
      'Ash',
      'brock',
      'Érika',
      'zoe',
    ]);

    act(() => {
      setLanguage('en');
    });

    expect(getLatest().roomPlayersList.map((p) => p.trainerName)).toEqual([
      'Ash',
      'brock',
      'Érika',
      'zoe',
    ]);

    unmount();
  });
});
