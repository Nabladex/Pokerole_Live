import { act, type FormEvent, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeTrainer } from '../../engine';
import type { GameData, PokedexDetailsMap } from '../../hooks/useGameData';
import { resetLanguageStoreForTests, setLanguage } from '../../i18n';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type {
  MoveData,
  PokemonEgg,
  PokemonInstance,
  PokemonSpecies,
  Trainer,
  TypeChart,
} from '../../types';

const ensureSpeciesDetailsMock = vi.fn<
  (speciesIds: readonly string[]) => Promise<PokedexDetailsMap>
>();

vi.mock('../../hooks/useGameData', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../hooks/useGameData')>();
  return {
    ...actual,
    areSpeciesDetailsLoaded: () => true,
    ensureSpeciesDetails: (speciesIds: readonly string[]) =>
      ensureSpeciesDetailsMock(speciesIds),
  };
});

import { AddPokemonModal } from './AddPokemonModal';
import { EditorProgressionSection } from './EditorProgressionSection';
import { EggsDaycareSubTab } from './EggsDaycareSubTab';
import { ManageMovesModal } from './ManageMovesModal';
import { PokemonEditorPanel } from './PokemonEditorPanel';
import { useTeamTabController, type TeamTabCtx } from './useTeamTabController';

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
  open = false;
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

  showModal(): void {
    this.open = true;
  }

  close(): void {
    this.open = false;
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
    requestAnimationFrame: (cb: () => void) => {
      cb();
      return 1;
    },
    cancelAnimationFrame: () => {},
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
      (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT =
        prevAct;
    },
  };
}

function findElements(
  root: MinimalNode,
  predicate: (el: MinimalElement) => boolean,
): MinimalElement[] {
  const out: MinimalElement[] = [];
  const walk = (node: MinimalNode) => {
    if (node instanceof MinimalElement && predicate(node)) {
      out.push(node);
    }
    for (const child of node.childNodes) walk(child);
  };
  walk(root);
  return out;
}

function getReactProps(el: MinimalElement): Record<string, unknown> {
  const key = Object.keys(el).find((k) => k.startsWith('__reactProps$'));
  return key
    ? ((el as unknown as Record<string, Record<string, unknown>>)[key] ?? {})
    : {};
}

function clickElement(el: MinimalElement | undefined): void {
  if (!el) throw new Error('Expected element to exist before clicking');
  const props = getReactProps(el);
  const onClick = props.onClick as ((e: unknown) => void) | undefined;
  if (!onClick) throw new Error(`Element <${el.tagName}> has no onClick prop`);
  act(() => {
    onClick({
      target: el,
      currentTarget: el,
      preventDefault() {},
      stopPropagation() {},
    });
  });
}

// ---------------------------------------------------------------------------
// Test fixtures & deferred promise helper
// ---------------------------------------------------------------------------

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeFakeFormEvent(): FormEvent {
  return {
    preventDefault() {},
  } as unknown as FormEvent;
}

const TYPE_CHART: TypeChart = {
  Normal: { nameIt: 'Normale', weak: ['Fight'], resist: [], immune: ['Ghost'] },
  Grass: {
    nameIt: 'Erba',
    weak: ['Fire'],
    resist: ['Grass'],
    immune: [],
  },
  Fire: {
    nameIt: 'Fuoco',
    weak: ['Water'],
    resist: ['Fire', 'Grass'],
    immune: [],
  },
} as unknown as TypeChart;

const TACKLE: MoveData = {
  id: 'tackle',
  name: 'Tackle',
  nameIt: 'Azione',
  type: 'Normal',
  category: 'Physical',
  power: 2,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['brawl'],
  damageAttributes: ['strength'],
  target: 'single',
  effectIt: 'Attacco fisico.',
};

const GROWL: MoveData = {
  id: 'growl',
  name: 'Growl',
  nameIt: 'Ruggito',
  type: 'Normal',
  category: 'Support',
  power: 0,
  accuracyAttributes: ['cute'],
  accuracySkills: ['perform'],
  damageAttributes: [],
  target: 'allFoes',
  effectIt: 'Riduce la Forza.',
};

const VINE_WHIP: MoveData = {
  id: 'vine-whip',
  name: 'Vine Whip',
  nameIt: 'Frustata',
  type: 'Grass',
  category: 'Physical',
  power: 2,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['brawl'],
  damageAttributes: ['strength'],
  target: 'single',
  effectIt: 'Colpisce con le liane.',
};

const SOLAR_BEAM: MoveData = {
  id: 'solar-beam',
  name: 'Solar Beam',
  nameIt: 'Solarraggio',
  type: 'Grass',
  category: 'Special',
  power: 5,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['channel'],
  damageAttributes: ['special'],
  target: 'single',
  effectIt: 'Potente raggio solare.',
};

const BULBASAUR: PokemonSpecies = {
  id: 'bulbasaur',
  dexNumber: 1,
  name: 'Bulbasaur',
  types: ['Grass'],
  baseHp: 4,
  suggestedRank: 'starter',
  evolutiveStage: 'First',
  evolutionInfoIt: 'Evolve in Ivysaur.',
  heightM: 0.7,
  weightKg: 6.9,
  attributes: {
    strength: { min: 2, max: 4 },
    dexterity: { min: 2, max: 4 },
    vitality: { min: 2, max: 4 },
    special: { min: 2, max: 5 },
    insight: { min: 2, max: 5 },
  },
  abilities: ['overgrow'],
  descriptionIt: 'Seme sul dorso.',
  learnset: [
    { rank: 'starter', moveId: 'tackle' },
    { rank: 'starter', moveId: 'growl' },
    { rank: 'rookie', moveId: 'vine-whip' },
    { rank: 'standard', moveId: 'solar-beam' },
  ],
};

const IVYSAUR: PokemonSpecies = {
  ...BULBASAUR,
  id: 'ivysaur',
  dexNumber: 2,
  name: 'Ivysaur',
  evolutiveStage: 'Second',
};

const EEVEE: PokemonSpecies = {
  ...BULBASAUR,
  id: 'eevee',
  dexNumber: 133,
  name: 'Eevee',
  types: ['Normal'],
  abilities: ['run-away'],
  learnset: [{ rank: 'starter', moveId: 'tackle' }],
};

function makeGameData(): GameData {
  const pokedex = [BULBASAUR, IVYSAUR, EEVEE];
  const moves = [TACKLE, GROWL, VINE_WHIP, SOLAR_BEAM];
  return {
    pokedex,
    speciesMap: {
      bulbasaur: BULBASAUR,
      ivysaur: IVYSAUR,
      eevee: EEVEE,
    },
    moves,
    movesMap: {
      tackle: TACKLE,
      growl: GROWL,
      'vine-whip': VINE_WHIP,
      'solar-beam': SOLAR_BEAM,
    },
    typeChart: TYPE_CHART,
    abilities: [
      {
        id: 'overgrow',
        name: 'Overgrow',
        nameIt: 'Erbaiuto',
        descriptionIt: '',
        effectIt: '',
      },
      {
        id: 'run-away',
        name: 'Run Away',
        nameIt: 'Fugafacile',
        descriptionIt: '',
        effectIt: '',
      },
    ],
    abilitiesMap: {
      overgrow: {
        id: 'overgrow',
        name: 'Overgrow',
        nameIt: 'Erbaiuto',
        descriptionIt: '',
        effectIt: '',
      },
      'run-away': {
        id: 'run-away',
        name: 'Run Away',
        nameIt: 'Fugafacile',
        descriptionIt: '',
        effectIt: '',
      },
    },
    items: [],
    itemsMap: {},
  };
}

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'bulbasaur',
    nickname: 'Bulby',
    rank: 'starter',
    abilityId: 'overgrow',
    nature: 'Audace',
    attributes: {
      strength: 2,
      dexterity: 2,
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
    trainingPoints: 20,
    knownMoveIds: ['tackle', 'growl'],
    statuses: [],
    ...overrides,
  };
}

function makeTrainer(overrides: Partial<Trainer> = {}): Trainer {
  return normalizeTrainer({
    name: 'Red',
    rank: 'ace',
    money: 1500,
    eggs: [],
    ...overrides,
  });
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('useTeamTabController async locks, UI busy guards, and fresh store reads', () => {
  const initialGameState = useGameStore.getState();
  const initialRoomState = useRoomStore.getState();
  let dom: MountedDom | null = null;

  beforeEach(() => {
    ensureSpeciesDetailsMock.mockReset();
    dom = createDomHarness();
    useGameStore.setState({
      ...initialGameState,
      team: [],
      box: [],
      selectedTeamId: null,
      uiRole: 'master',
      trainer: makeTrainer(),
    });
    useRoomStore.setState({
      ...initialRoomState,
      status: 'disconnected',
      roomCode: null,
      roomDoc: null,
      playerId: 'local-player',
      role: 'player',
    });
  });

  afterEach(() => {
    dom?.unmount();
    dom = null;
    useGameStore.setState(initialGameState);
    useRoomStore.setState(initialRoomState);
  });

  it('prevents duplicate Pokemon creation on rapid double-submit and disables AddPokemonModal submit button while pending', async () => {
    const data = makeGameData();
    const deferred = createDeferred<PokedexDetailsMap>();
    ensureSpeciesDetailsMock.mockReturnValue(deferred.promise);

    let latestCtx: TeamTabCtx | null = null;
    function Harness() {
      const ctx = useTeamTabController(data);
      latestCtx = ctx;
      return <AddPokemonModal ctx={ctx} data={data} />;
    }

    dom!.render(<Harness />);
    act(() => {
      latestCtx!.handleOpenAddModal();
    });

    const getSubmitBtn = () =>
      findElements(
        dom!.container,
        (el) => el.tagName === 'BUTTON' && el.type === 'submit',
      )[0];

    expect(getSubmitBtn()?.disabled).toBe(false);
    expect(latestCtx!.createPokemonBusy).toBe(false);

    let p1!: Promise<void>;
    let p2!: Promise<void>;
    act(() => {
      p1 = latestCtx!.handleCreatePokemon(makeFakeFormEvent());
      p2 = latestCtx!.handleCreatePokemon(makeFakeFormEvent());
    });

    expect(latestCtx!.createPokemonBusy).toBe(true);
    expect(getSubmitBtn()?.disabled).toBe(true);
    expect(ensureSpeciesDetailsMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      deferred.resolve({});
      await Promise.all([p1, p2]);
    });

    expect(useGameStore.getState().team).toHaveLength(1);
    expect(latestCtx!.createPokemonBusy).toBe(false);
    expect(getSubmitBtn()?.disabled).toBe(false);
  });

  it('prevents duplicate local egg hatch on rapid double-click, preserves success notice, and disables EggsDaycareSubTab buttons', async () => {
    const data = makeGameData();
    const deferred = createDeferred<PokedexDetailsMap>();
    ensureSpeciesDetailsMock.mockReturnValue(deferred.promise);

    const eeveeEgg: PokemonEgg = {
      id: 'egg-eevee',
      label: 'Uovo di Eevee',
      speciesId: 'eevee',
      daysRemaining: 0,
      totalDays: 5,
      createdAt: 1,
    };
    const mysteryEgg: PokemonEgg = {
      id: 'egg-mystery',
      label: 'Uovo Misterioso',
      daysRemaining: 0,
      totalDays: 5,
      createdAt: 2,
    };

    useGameStore.setState({
      trainer: makeTrainer({ eggs: [eeveeEgg, mysteryEgg] }),
    });

    let latestCtx: TeamTabCtx | null = null;
    function Harness() {
      const ctx = useTeamTabController(data);
      latestCtx = ctx;
      return <EggsDaycareSubTab ctx={ctx} data={data} />;
    }

    dom!.render(<Harness />);
    act(() => {
      latestCtx!.setActiveSubTab('uova');
      latestCtx!.setHatchingEggId(mysteryEgg.id);
    });

    const getHatchButtons = () =>
      findElements(
        dom!.container,
        (el) =>
          el.tagName === 'BUTTON' &&
          (el.textContent.includes('Schiudi') ||
            el.textContent.includes('Conferma schiusa')),
      );

    expect(getHatchButtons().length).toBeGreaterThanOrEqual(2);
    expect(getHatchButtons().every((b) => !b.disabled)).toBe(true);

    let p1!: Promise<void>;
    let p2!: Promise<void>;
    act(() => {
      p1 = latestCtx!.handleExecuteHatch(eeveeEgg, EEVEE);
      p2 = latestCtx!.handleExecuteHatch(eeveeEgg, EEVEE);
    });

    expect(latestCtx!.eggBusy).toBe(true);
    expect(getHatchButtons().every((b) => b.disabled)).toBe(true);
    expect(ensureSpeciesDetailsMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      deferred.resolve({});
      await Promise.all([p1, p2]);
    });

    expect(latestCtx!.eggBusy).toBe(false);
    expect(useGameStore.getState().team).toHaveLength(1);
    expect(useGameStore.getState().team[0]?.speciesId).toBe('eevee');
    expect(latestCtx!.eggNotice?.ok).toBe(true);
    expect(latestCtx!.eggNotice?.text).not.toContain('Uovo non trovato.');
  });

  it('prevents duplicate live egg hatch calls while ensureSpeciesDetails is pending', async () => {
    const data = makeGameData();
    const deferred = createDeferred<PokedexDetailsMap>();
    ensureSpeciesDetailsMock.mockReturnValue(deferred.promise);

    const hatchRoomEggMock = vi.fn(async () => ({
      ok: true,
      destination: 'team' as const,
    }));

    const eeveeEgg: PokemonEgg = {
      id: 'egg-live-1',
      label: 'Uovo di Eevee',
      speciesId: 'eevee',
      daysRemaining: 0,
      totalDays: 5,
      createdAt: 1,
    };

    useGameStore.setState({
      trainer: makeTrainer({ eggs: [eeveeEgg] }),
    });
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'ROOM42',
      roomDoc: { players: {} } as unknown as NonNullable<
        ReturnType<typeof useRoomStore.getState>['roomDoc']
      >,
      playerId: 'player-1',
      role: 'player',
      hatchRoomEgg: hatchRoomEggMock as unknown as ReturnType<
        typeof useRoomStore.getState
      >['hatchRoomEgg'],
    });

    let latestCtx: TeamTabCtx | null = null;
    function Harness() {
      latestCtx = useTeamTabController(data);
      return null;
    }

    dom!.render(<Harness />);

    let p1!: Promise<void>;
    let p2!: Promise<void>;
    act(() => {
      p1 = latestCtx!.handleExecuteHatch(eeveeEgg, EEVEE);
      p2 = latestCtx!.handleExecuteHatch(eeveeEgg, EEVEE);
    });

    expect(latestCtx!.eggBusy).toBe(true);
    expect(ensureSpeciesDetailsMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      deferred.resolve({});
      await Promise.all([p1, p2]);
    });

    expect(hatchRoomEggMock).toHaveBeenCalledTimes(1);
    expect(latestCtx!.eggBusy).toBe(false);
    expect(latestCtx!.eggNotice?.ok).toBe(true);
  });

  it('guards handleRankUp against double-clicks, disables both Rank Up and Promote buttons, and preserves concurrent store edits', async () => {
    const data = makeGameData();
    const deferred = createDeferred<PokedexDetailsMap>();
    ensureSpeciesDetailsMock.mockReturnValue(deferred.promise);

    useGameStore.setState({
      team: [makePokemon({ nickname: 'Bulby', rank: 'starter', trainingPoints: 20 })],
      selectedTeamId: 'pkmn-1',
      trainer: makeTrainer({ rank: 'ace' }),
    });

    let latestCtx: TeamTabCtx | null = null;
    function Harness() {
      const ctx = useTeamTabController(data);
      latestCtx = ctx;
      return (
        <div>
          <PokemonEditorPanel ctx={ctx} data={data} />
          {ctx.selectedPokemon && ctx.selectedSpecies && (
            <EditorProgressionSection
              ctx={ctx}
              data={data}
              selectedPokemon={ctx.selectedPokemon}
              selectedSpecies={ctx.selectedSpecies}
            />
          )}
        </div>
      );
    }

    dom!.render(<Harness />);
    act(() => {
      latestCtx!.toggleEditAccordion('progression');
    });

    const getRankUpButtons = () =>
      findElements(
        dom!.container,
        (el) =>
          el.tagName === 'BUTTON' &&
          (el.textContent.includes('Rank Up') ||
            el.textContent.includes('Promuovi')),
      );

    expect(getRankUpButtons().length).toBeGreaterThanOrEqual(2);
    expect(getRankUpButtons().every((b) => !b.disabled)).toBe(true);

    let p1!: Promise<void>;
    let p2!: Promise<void>;
    act(() => {
      p1 = latestCtx!.handleRankUp();
      p2 = latestCtx!.handleRankUp();
    });

    expect(latestCtx!.rankUpBusy).toBe(true);
    expect(getRankUpButtons().every((b) => b.disabled)).toBe(true);
    expect(ensureSpeciesDetailsMock).toHaveBeenCalledTimes(1);

    // Concurrent edit to Pokemon while ensureSpeciesDetails is in flight
    act(() => {
      useGameStore.getState().updatePokemon('pkmn-1', (prev) => ({
        ...prev,
        nickname: 'BulbyRenamed',
        trainingPoints: 99,
      }));
    });

    await act(async () => {
      deferred.resolve({});
      await Promise.all([p1, p2]);
    });

    const updated = useGameStore.getState().team[0];
    expect(updated?.rank).toBe('rookie');
    expect(updated?.nickname).toBe('BulbyRenamed');
    expect(updated?.trainingPoints).toBe(99);
    expect(latestCtx!.rankUpBusy).toBe(false);
  });

  it('aborts handleRankUp safely if Pokemon is removed or species changed during species loading', async () => {
    const data = makeGameData();
    const deferredRemoved = createDeferred<PokedexDetailsMap>();
    ensureSpeciesDetailsMock.mockReturnValueOnce(deferredRemoved.promise);

    useGameStore.setState({
      team: [makePokemon({ instanceId: 'pkmn-1', speciesId: 'bulbasaur', rank: 'starter' })],
      selectedTeamId: 'pkmn-1',
      trainer: makeTrainer({ rank: 'ace' }),
    });

    let latestCtx: TeamTabCtx | null = null;
    function Harness() {
      latestCtx = useTeamTabController(data);
      return null;
    }
    dom!.render(<Harness />);

    let p1!: Promise<void>;
    act(() => {
      p1 = latestCtx!.handleRankUp();
    });

    // Remove Pokemon before species details resolve
    act(() => {
      useGameStore.getState().removePokemonFromTeam('pkmn-1');
    });

    await act(async () => {
      deferredRemoved.resolve({});
      await p1;
    });

    expect(useGameStore.getState().team).toHaveLength(0);
    expect(latestCtx!.rankUpBusy).toBe(false);

    // Now test species changed mid-flight (e.g., evolved to ivysaur)
    const deferredEvolved = createDeferred<PokedexDetailsMap>();
    ensureSpeciesDetailsMock.mockReturnValueOnce(deferredEvolved.promise);

    act(() => {
      useGameStore.setState({
        team: [makePokemon({ instanceId: 'pkmn-2', speciesId: 'bulbasaur', rank: 'starter' })],
        selectedTeamId: 'pkmn-2',
      });
    });

    let p2!: Promise<void>;
    act(() => {
      p2 = latestCtx!.handleRankUp();
    });

    act(() => {
      useGameStore.getState().updatePokemon('pkmn-2', (prev) => ({
        ...prev,
        speciesId: 'ivysaur',
      }));
    });

    await act(async () => {
      deferredEvolved.resolve({});
      await p2;
    });

    const evolved = useGameStore.getState().team[0];
    expect(evolved?.speciesId).toBe('ivysaur');
    expect(evolved?.rank).toBe('starter');
    expect(latestCtx!.rankUpBusy).toBe(false);
    // Also test handleRankUp reading latest trainer rank (lowered to starter mid-flight -> blocks promotion)
    const deferredTrainerLowered = createDeferred<PokedexDetailsMap>();
    ensureSpeciesDetailsMock.mockReturnValueOnce(deferredTrainerLowered.promise);

    act(() => {
      useGameStore.setState({
        team: [
          makePokemon({
            instanceId: 'pkmn-3',
            speciesId: 'bulbasaur',
            rank: 'starter',
          }),
        ],
        selectedTeamId: 'pkmn-3',
        trainer: makeTrainer({ rank: 'ace' }),
      });
    });

    let p3!: Promise<void>;
    act(() => {
      p3 = latestCtx!.handleRankUp();
    });

    act(() => {
      useGameStore.getState().updateTrainer({ rank: 'starter' });
    });

    await act(async () => {
      deferredTrainerLowered.resolve({});
      await p3;
    });

    expect(useGameStore.getState().team[0]?.rank).toBe('starter');
    expect(latestCtx!.progressionNotice).toBeTruthy();
    expect(latestCtx!.rankUpBusy).toBe(false);
  });

  it('guards handleLearnOvercomeLimits against double-clicks, disables Overcome and swap-confirm buttons, and preserves concurrent edits', async () => {
    const data = makeGameData();
    const deferred = createDeferred<PokedexDetailsMap>();
    ensureSpeciesDetailsMock.mockReturnValue(deferred.promise);

    // Insight 2 => maxKnownMoves = 5. Give 5 moves at rookie rank so standard-rank solar-beam opens Overcome Limits swap panel.
    useGameStore.setState({
      team: [
        makePokemon({
          instanceId: 'pkmn-1',
          speciesId: 'bulbasaur',
          nickname: 'Bulby',
          rank: 'rookie',
          happiness: 4,
          loyalty: 4,
          trainingPoints: 20,
          knownMoveIds: ['tackle', 'growl', 'vine-whip', 'extra-1', 'extra-2'],
        }),
      ],
      selectedTeamId: 'pkmn-1',
      trainer: makeTrainer({ rank: 'ace' }),
    });

    let latestCtx: TeamTabCtx | null = null;
    function Harness() {
      const ctx = useTeamTabController(data);
      latestCtx = ctx;
      return <ManageMovesModal ctx={ctx} data={data} />;
    }

    dom!.render(<Harness />);
    act(() => {
      latestCtx!.setMovesModalOpen(true);
    });

    // Click Overcome Limits button for solar-beam (standard rank) to open swap confirmation panel
    const findOvercomeButtons = () =>
      findElements(
        dom!.container,
        (el) =>
          el.tagName === 'BUTTON' &&
          (el.textContent.includes('Supera Limiti') ||
            el.textContent.includes('Sostituisci (')),
      );

    expect(findOvercomeButtons().length).toBeGreaterThanOrEqual(1);
    clickElement(findOvercomeButtons()[0]);

    // Find swap confirmation button for 'tackle' ('Azione')
    const findSwapConfirmButton = () =>
      findElements(
        dom!.container,
        (el) => el.tagName === 'BUTTON' && el.textContent.includes('Azione'),
      )[0];

    expect(findSwapConfirmButton()).toBeDefined();
    expect(findSwapConfirmButton()?.disabled).toBe(false);

    let p1!: Promise<boolean>;
    let p2!: Promise<boolean>;
    act(() => {
      p1 = latestCtx!.handleLearnOvercomeLimits('solar-beam', 'standard', {
        replaceMoveId: 'tackle',
      });
      p2 = latestCtx!.handleLearnOvercomeLimits('solar-beam', 'standard', {
        replaceMoveId: 'tackle',
      });
    });

    expect(latestCtx!.overcomeLimitsBusy).toBe(true);
    expect(findOvercomeButtons().every((b) => b.disabled)).toBe(true);
    expect(findSwapConfirmButton()?.disabled).toBe(true);
    expect(ensureSpeciesDetailsMock).toHaveBeenCalledTimes(1);

    // Concurrent edit while species details load
    act(() => {
      useGameStore.getState().updatePokemon('pkmn-1', (prev) => ({
        ...prev,
        nickname: 'BulbyFresh',
      }));
    });

    let results: [boolean, boolean] = [false, false];
    await act(async () => {
      deferred.resolve({});
      results = await Promise.all([p1, p2]);
    });

    expect(results).toEqual([true, false]);
    const updated = useGameStore.getState().team[0];
    expect(updated?.nickname).toBe('BulbyFresh');
    expect(updated?.knownMoveIds).toContain('solar-beam');
    expect(updated?.knownMoveIds).not.toContain('tackle');
    expect(latestCtx!.overcomeLimitsBusy).toBe(false);
  });

  it('aborts handleLearnOvercomeLimits safely when Pokemon is removed or species changes mid-flight', async () => {
    const data = makeGameData();
    const deferred = createDeferred<PokedexDetailsMap>();
    ensureSpeciesDetailsMock.mockReturnValueOnce(deferred.promise);

    useGameStore.setState({
      team: [
        makePokemon({
          instanceId: 'pkmn-1',
          speciesId: 'bulbasaur',
          rank: 'starter',
          trainingPoints: 20,
          knownMoveIds: ['tackle'],
        }),
      ],
      selectedTeamId: 'pkmn-1',
    });

    let latestCtx: TeamTabCtx | null = null;
    function Harness() {
      latestCtx = useTeamTabController(data);
      return null;
    }
    dom!.render(<Harness />);

    let p!: Promise<boolean>;
    act(() => {
      p = latestCtx!.handleLearnOvercomeLimits('solar-beam', 'standard');
    });

    act(() => {
      useGameStore.getState().updatePokemon('pkmn-1', (prev) => ({
        ...prev,
        speciesId: 'ivysaur',
      }));
    });

    let ok = true;
    await act(async () => {
      deferred.resolve({});
      ok = await p;
    });

    expect(ok).toBe(false);
    expect(useGameStore.getState().team[0]?.knownMoveIds).toEqual(['tackle']);
    expect(latestCtx!.overcomeLimitsBusy).toBe(false);
  });

  it('keeps unrelated actions independent (egg hatching works while createPokemonBusy is true)', async () => {
    const data = makeGameData();
    const createDeferredPromise = createDeferred<PokedexDetailsMap>();
    const hatchDeferredPromise = createDeferred<PokedexDetailsMap>();
    ensureSpeciesDetailsMock
      .mockReturnValueOnce(createDeferredPromise.promise)
      .mockReturnValueOnce(hatchDeferredPromise.promise);

    const eeveeEgg: PokemonEgg = {
      id: 'egg-indep',
      label: 'Uovo di Eevee',
      speciesId: 'eevee',
      daysRemaining: 0,
      totalDays: 5,
      createdAt: 1,
    };
    useGameStore.setState({
      trainer: makeTrainer({ eggs: [eeveeEgg] }),
    });

    let latestCtx: TeamTabCtx | null = null;
    function Harness() {
      latestCtx = useTeamTabController(data);
      return null;
    }
    dom!.render(<Harness />);

    let createP!: Promise<void>;
    let hatchP!: Promise<void>;
    act(() => {
      createP = latestCtx!.handleCreatePokemon(makeFakeFormEvent());
      hatchP = latestCtx!.handleExecuteHatch(eeveeEgg, EEVEE);
    });

    expect(latestCtx!.createPokemonBusy).toBe(true);
    expect(latestCtx!.eggBusy).toBe(true);
    expect(ensureSpeciesDetailsMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      hatchDeferredPromise.resolve({});
      await hatchP;
    });

    expect(latestCtx!.eggBusy).toBe(false);
    expect(latestCtx!.createPokemonBusy).toBe(true);
    expect(useGameStore.getState().team).toHaveLength(1);
    expect(useGameStore.getState().team[0]?.speciesId).toBe('eevee');

    await act(async () => {
      createDeferredPromise.resolve({});
      await createP;
    });

    expect(latestCtx!.createPokemonBusy).toBe(false);
    expect(useGameStore.getState().team).toHaveLength(2);
  });
});
