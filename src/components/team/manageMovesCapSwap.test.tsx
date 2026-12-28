import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  calculateDerivedStats,
  normalizeTrainer,
  rememberMoveWithTp,
  teachMoveViaTutor,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import { resetLanguageStoreForTests, setLanguage } from '../../i18n';
import { useGameStore } from '../../store/useGameStore';
import type {
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  Trainer,
} from '../../types';
import { PlayerSummarySheet } from '../PlayerSummarySheet';
import { ManageMovesModal } from './ManageMovesModal';
import { SquadraSubTab } from './SquadraSubTab';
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

async function clickElementAsync(
  el: MinimalElement | undefined,
): Promise<void> {
  if (!el) throw new Error('Expected element to exist before clicking');
  const props = getReactProps(el);
  const onClick = props.onClick as ((e: unknown) => unknown) | undefined;
  if (!onClick) throw new Error(`Element <${el.tagName}> has no onClick prop`);
  await act(async () => {
    await onClick({
      target: el,
      currentTarget: el,
      preventDefault() {},
      stopPropagation() {},
    });
  });
}

function toggleCheckbox(el: MinimalElement | undefined, checked: boolean): void {
  if (!el) throw new Error('Expected checkbox to exist');
  const props = getReactProps(el);
  const onChange = props.onChange as ((e: unknown) => void) | undefined;
  if (!onChange) throw new Error('Checkbox has no onChange prop');
  act(() => {
    onChange({
      target: { checked },
      currentTarget: { checked },
    });
  });
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

function makeMove(
  id: string,
  nameIt: string,
  overrides: Partial<MoveData> = {},
): MoveData {
  return {
    id,
    nameIt,
    type: 'Fire',
    category: 'Special',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    damageAttributes: ['special'],
    target: 'Foe',
    effectIt: `Effetto di ${nameIt}`,
    ...overrides,
  } as unknown as MoveData;
}

function makeSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'charmander',
    dexNumber: 4,
    name: 'Charmander',
    types: ['Fire'],
    evolutiveStage: 'First',
    baseHp: 3,
    attributes: {
      strength: { min: 2, max: 4 },
      dexterity: { min: 2, max: 4 },
      vitality: { min: 1, max: 3 },
      special: { min: 2, max: 4 },
      insight: { min: 1, max: 3 },
    },
    abilities: ['blaze'],
    hiddenAbility: 'solar-power',
    learnset: [
      { moveId: 'graffio', rank: 'starter' },
      { moveId: 'braciere', rank: 'starter' },
      { moveId: 'muro-di-fumo', rank: 'starter' },
      { moveId: 'dragospiro', rank: 'starter' },
      { moveId: 'rogodenti', rank: 'starter' },
      { moveId: 'lanciafiamme', rank: 'rookie' },
    ],
    heightM: 0.6,
    weightKg: 8.5,
    evolutionInfoIt: 'Evolve in Charmeleon',
    ...overrides,
  } as unknown as PokemonSpecies;
}

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'charmander',
    nickname: 'Pyro',
    rank: 'starter',
    abilityId: 'blaze',
    nature: 'Audace',
    attributes: {
      strength: 2,
      dexterity: 2,
      vitality: 2,
      special: 2,
      insight: 1, // maxKnownMoves = 1 + 3 = 4
    },
    socialAttributes: {
      tough: 2,
      cool: 2,
      beauty: 1,
      cute: 1,
      clever: 1,
    },
    skills: {
      brawl: 1,
      evasion: 1,
    },
    currentHp: 4,
    currentWill: 3,
    happiness: 3,
    loyalty: 3,
    trainingPoints: 6,
    statuses: [],
    knownMoveIds: ['graffio', 'braciere', 'muro-di-fumo', 'dragospiro'],
    ...overrides,
  } as unknown as PokemonInstance;
}

function makeItems(): ItemData[] {
  return [
    {
      id: 'avanzi',
      nameIt: 'Avanzi',
      category: 'held',
      effectIt: 'Recupera 1 PS a fine round.',
      price: 1000,
      isHeldUsable: true,
    },
    {
      id: 'carbonella',
      nameIt: 'Carbonella',
      category: 'held',
      effectIt: '+1 dado danno alle mosse Fuoco.',
      price: 800,
      isHeldUsable: true,
    },
    {
      id: 'bendascelta',
      nameIt: 'Bendascelta',
      category: 'held',
      effectIt: '+2 dadi danno alle mosse Fisiche.',
      price: 1500,
      isHeldUsable: true,
    },
    {
      id: 'pozione',
      nameIt: 'Pozione',
      category: 'medicine',
      effectIt: 'Cura 2 PS.',
      price: 200,
    },
  ] as unknown as ItemData[];
}

function makeGameData(species = makeSpecies()): GameData {
  const moves = [
    makeMove('graffio', 'Graffio', { type: 'Normal', category: 'Physical' }),
    makeMove('braciere', 'Braciere'),
    makeMove('muro-di-fumo', 'Muro di Fumo', {
      type: 'Normal',
      category: 'Support',
      power: 0,
    }),
    makeMove('dragospiro', 'Dragospiro', { type: 'Dragon' }),
    makeMove('rogodenti', 'Rogodenti', { category: 'Physical' }),
    makeMove('lanciafiamme', 'Lanciafiamme', { power: 3 }),
    makeMove('fulmine', 'Fulmine', { type: 'Electric', power: 3 }),
  ];
  const movesMap = Object.fromEntries(moves.map((m) => [m.id, m]));
  const items = makeItems();
  const itemsMap = Object.fromEntries(items.map((it) => [it.id, it]));
  return {
    pokedex: [species],
    speciesMap: { [species.id]: species },
    moves,
    movesMap,
    abilities: [],
    abilitiesMap: {
      blaze: {
        id: 'blaze',
        nameIt: 'Aiutofuoco',
        descriptionIt: 'Potenzia le mosse Fuoco.',
        effectIt: '+1 dado danno alle mosse Fuoco a PS bassi.',
      },
    },
    items,
    itemsMap,
    typeChart: {
      Fire: {
        nameIt: 'Fuoco',
        weaknesses: ['Water'],
        resistances: ['Fire'],
        immunities: [],
      },
      Normal: {
        nameIt: 'Normale',
        weaknesses: ['Fighting'],
        resistances: [],
        immunities: ['Ghost'],
      },
      Dragon: {
        nameIt: 'Drago',
        weaknesses: ['Dragon'],
        resistances: ['Fire'],
        immunities: [],
      },
      Electric: {
        nameIt: 'Elettro',
        weaknesses: ['Ground'],
        resistances: ['Electric'],
        immunities: [],
      },
    },
  } as unknown as GameData;
}

// ---------------------------------------------------------------------------
// 1. Engine atomic cap-swap tests
// ---------------------------------------------------------------------------

describe('outOfCombat atomic cap-swap helpers', () => {
  it('rememberMoveWithTp atomically replaces a known move at cap, deducts PA, and clears overcomeLimitMoveId', () => {
    const species = makeSpecies();
    const pokemon = makePokemon({
      trainingPoints: 5,
      knownMoveIds: ['graffio', 'braciere', 'muro-di-fumo', 'dragospiro'],
      overcomeLimitMoveId: 'dragospiro',
    });

    const res = rememberMoveWithTp(pokemon, species, 'rogodenti', {
      replaceMoveId: 'dragospiro',
    });

    expect(res.ok).toBe(true);
    expect(res.updatedPokemon.knownMoveIds).toEqual([
      'graffio',
      'braciere',
      'muro-di-fumo',
      'rogodenti',
    ]);
    expect(res.updatedPokemon.trainingPoints).toBe(3);
    expect(res.updatedPokemon.overcomeLimitMoveId).toBeUndefined();
  });

  it('rememberMoveWithTp does not remove a move or spend PA when PA is insufficient', () => {
    const species = makeSpecies();
    const pokemon = makePokemon({
      trainingPoints: 0,
      knownMoveIds: ['graffio', 'braciere', 'muro-di-fumo', 'dragospiro'],
    });

    const res = rememberMoveWithTp(pokemon, species, 'rogodenti', {
      replaceMoveId: 'graffio',
    });

    expect(res.ok).toBe(false);
    expect(res.errorIt).toContain('PA insufficienti');
    expect(res.updatedPokemon.knownMoveIds).toEqual(pokemon.knownMoveIds);
    expect(res.updatedPokemon.trainingPoints).toBe(0);
  });

  it('teachMoveViaTutor atomically replaces a known move at cap, deducts 3 PA, and clears overcomeLimitMoveId', () => {
    const pokemon = makePokemon({
      trainingPoints: 4,
      knownMoveIds: ['graffio', 'braciere', 'muro-di-fumo', 'dragospiro'],
      overcomeLimitMoveId: 'braciere',
    });

    const res = teachMoveViaTutor(pokemon, 'fulmine', {
      tpCost: 3,
      replaceMoveId: 'braciere',
    });

    expect(res.ok).toBe(true);
    expect(res.updatedPokemon.knownMoveIds).toEqual([
      'graffio',
      'muro-di-fumo',
      'dragospiro',
      'fulmine',
    ]);
    expect(res.updatedPokemon.trainingPoints).toBe(1);
    expect(res.updatedPokemon.overcomeLimitMoveId).toBeUndefined();
  });

  it('teachMoveViaTutor fails atomically when PA is insufficient without mutating knownMoveIds', () => {
    const pokemon = makePokemon({
      trainingPoints: 2,
      knownMoveIds: ['graffio', 'braciere', 'muro-di-fumo', 'dragospiro'],
    });

    const res = teachMoveViaTutor(pokemon, 'fulmine', {
      tpCost: 3,
      replaceMoveId: 'graffio',
    });

    expect(res.ok).toBe(false);
    expect(res.errorIt).toContain('PA insufficienti');
    expect(res.updatedPokemon.knownMoveIds).toEqual(pokemon.knownMoveIds);
    expect(res.updatedPokemon.trainingPoints).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// 2. Controller handleToggleMove cap-swap & Master override tests
// ---------------------------------------------------------------------------

describe('useTeamTabController handleToggleMove cap swap', () => {
  const initialState = useGameStore.getState();
  let dom: MountedDom | null = null;

  beforeEach(() => {
    dom = createDomHarness();
    useGameStore.setState({
      ...initialState,
      team: [
        makePokemon({
          knownMoveIds: ['graffio', 'braciere', 'muro-di-fumo', 'dragospiro'],
          overcomeLimitMoveId: 'dragospiro',
        }),
      ],
      selectedTeamId: 'pkmn-1',
    });
  });

  afterEach(() => {
    dom?.unmount();
    dom = null;
    useGameStore.setState(initialState);
  });

  it('atomically swaps a known move at cap and clears overcomeLimitMoveId when replaced', () => {
    const data = makeGameData();
    let latestCtx: TeamTabCtx | null = null;

    function Probe() {
      latestCtx = useTeamTabController(data);
      return null;
    }

    dom!.render(<Probe />);
    expect(latestCtx).not.toBeNull();

    act(() => {
      latestCtx!.handleToggleMove('rogodenti', { replaceMoveId: 'dragospiro' });
    });

    const updated = useGameStore.getState().team[0];
    expect(updated.knownMoveIds).toEqual([
      'graffio',
      'braciere',
      'muro-di-fumo',
      'rogodenti',
    ]);
    expect(updated.overcomeLimitMoveId).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// 3. Direct moves modal trigger & inline held-item popover tests
// ---------------------------------------------------------------------------

describe('Direct moves modal trigger and inline held-item popover', () => {
  let dom: MountedDom | null = null;

  beforeEach(() => {
    dom = createDomHarness();
  });

  afterEach(() => {
    dom?.unmount();
    dom = null;
  });

  it('opens ManageMovesModal directly from PlayerSummarySheet via SquadraSubTab without entering edit mode', () => {
    const species = makeSpecies();
    const pokemon = makePokemon();
    const data = makeGameData(species);
    const derived = calculateDerivedStats(pokemon, species, 'videogame');
    const handleOpenMovesModal = vi.fn();
    const setIsEditMode = vi.fn();
    const trainer = normalizeTrainer({
      name: 'Alex',
      inventory: { avanzi: 1 },
    } as Partial<Trainer>);

    const ctx = {
      activeDefenseMode: 'videogame',
      blockedOverrideStatusId: null,
      clearDeleteConfirmTimer: vi.fn(),
      derived,
      effectiveSubTab: 'squadra',
      evolutionReadinessById: {},
      handleApplyStatus: vi.fn(),
      handleDepositToBox: vi.fn(),
      handleOpenAddModal: vi.fn(),
      handleOpenEvolveModal: vi.fn(),
      handleOpenMovesModal,
      handleRemoveStatus: vi.fn(),
      isArenaIdleForLivePlayer: false,
      isEditMode: false,
      isLive: false,
      isMasterControl: false,
      isPokedexAddLocked: false,
      isSelectedInArena: false,
      normalizedTrainer: trainer,
      pcBoxBusy: false,
      roomPlayerId: '',
      selectedEvolutionReadiness: null,
      selectedPokemon: pokemon,
      selectedSpecies: species,
      sendPokemonToArenaAsAttacker: vi.fn(),
      setActiveTab: vi.fn(),
      setArmedDeleteScopeKey: vi.fn(),
      setEvolveModalOpen: vi.fn(),
      setIsEditMode,
      setMovesModalOpen: vi.fn(),
      setRankUpBanner: vi.fn(),
      setRoomAttacker: vi.fn(),
      setRoomDialogOpen: vi.fn(),
      setSelectedTeamId: vi.fn(),
      setStatusFeedback: vi.fn(),
      setTrainerDialogOpen: vi.fn(),
      spending: { skillLimit: 2 },
      statusFeedback: null,
      team: [pokemon],
      uiRole: 'player',
      updatePokemon: vi.fn(),
      updateTrainer: vi.fn(),
    } as unknown as TeamTabCtx;

    dom!.render(<SquadraSubTab ctx={ctx} data={data} />);

    const manageBtn = findElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Gestisci'),
    )[0];
    expect(manageBtn).toBeDefined();

    clickElement(manageBtn);

    expect(handleOpenMovesModal).toHaveBeenCalledTimes(1);
    expect(setIsEditMode).not.toHaveBeenCalled();
  });

  it('toggles inline held-item popover, equips/swaps/unequips via syncPokemonHeldItem, and supports Master override', () => {
    const species = makeSpecies();
    let pokemon = makePokemon({ heldItem: 'avanzi' });
    const data = makeGameData(species);
    const derived = calculateDerivedStats(pokemon, species, 'videogame');
    let trainer = normalizeTrainer({
      name: 'Alex',
      inventory: { carbonella: 2, pozione: 3 },
    } as Partial<Trainer>);

    const updatePokemon = vi.fn(
      (_id: string, patch: Partial<PokemonInstance>) => {
        pokemon = { ...pokemon, ...patch };
      },
    );
    const updateTrainer = vi.fn((patch: Partial<Trainer>) => {
      trainer = { ...trainer, ...patch };
    });

    const renderSquadra = (isMasterControl: boolean) => {
      const ctx = {
        activeDefenseMode: 'videogame',
        blockedOverrideStatusId: null,
        clearDeleteConfirmTimer: vi.fn(),
        derived,
        effectiveSubTab: 'squadra',
        evolutionReadinessById: {},
        handleApplyStatus: vi.fn(),
        handleDepositToBox: vi.fn(),
        handleOpenAddModal: vi.fn(),
        handleOpenEvolveModal: vi.fn(),
        handleOpenMovesModal: vi.fn(),
        handleRemoveStatus: vi.fn(),
        isArenaIdleForLivePlayer: false,
        isEditMode: false,
        isLive: false,
        isMasterControl,
        isPokedexAddLocked: false,
        isSelectedInArena: false,
        normalizedTrainer: trainer,
        pcBoxBusy: false,
        roomPlayerId: '',
        selectedEvolutionReadiness: null,
        selectedPokemon: pokemon,
        selectedSpecies: species,
        sendPokemonToArenaAsAttacker: vi.fn(),
        setActiveTab: vi.fn(),
        setArmedDeleteScopeKey: vi.fn(),
        setEvolveModalOpen: vi.fn(),
        setIsEditMode: vi.fn(),
        setMovesModalOpen: vi.fn(),
        setRankUpBanner: vi.fn(),
        setRoomAttacker: vi.fn(),
        setRoomDialogOpen: vi.fn(),
        setSelectedTeamId: vi.fn(),
        setStatusFeedback: vi.fn(),
        setTrainerDialogOpen: vi.fn(),
        spending: { skillLimit: 2 },
        statusFeedback: null,
        team: [pokemon],
        uiRole: 'player',
        updatePokemon,
        updateTrainer,
      } as unknown as TeamTabCtx;

      dom!.render(<SquadraSubTab ctx={ctx} data={data} />);
    };

    renderSquadra(true);

    // Trigger held-item popover
    const heldTrigger = findElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Avanzi'),
    )[0];
    expect(heldTrigger).toBeDefined();
    clickElement(heldTrigger);

    // Shows current item details, Remove button, owned equippable Carbonella, excludes Pozione and unowned Bendascelta
    expect(dom!.container.textContent).toContain('Recupera 1 PS a fine round.');
    expect(dom!.container.textContent).toContain('Rimuovi');
    expect(dom!.container.textContent).toContain('Carbonella');
    expect(dom!.container.textContent).not.toContain('Pozione');
    expect(dom!.container.textContent).not.toContain('Bendascelta');

    // Swap Avanzi -> Carbonella
    const carbonellaBtn = findElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Carbonella'),
    )[0];
    clickElement(carbonellaBtn);

    expect(pokemon.heldItem).toBe('carbonella');
    expect(trainer.inventory?.carbonella).toBe(1);
    expect(trainer.inventory?.avanzi).toBe(1);
    expect(dom!.container.textContent).toContain(
      'Carbonella equipaggiato su Pyro',
    );

    // Re-render with updated pokemon & trainer, then unequip
    renderSquadra(true);
    const heldTrigger2 = findElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Carbonella'),
    )[0];
    clickElement(heldTrigger2);

    const removeBtn = findElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Rimuovi',
    )[0];
    clickElement(removeBtn);

    expect(pokemon.heldItem).toBeUndefined();
    expect(trainer.inventory?.carbonella).toBe(2);
    expect(dom!.container.textContent).toContain('riposto nello Zaino');

    // Re-render and test Master override toggle for unowned catalog item Bendascelta
    renderSquadra(true);
    const heldTrigger3 = findElements(
      dom!.container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.textContent.includes('Strumento') &&
        el.getAttribute('aria-expanded') === 'false',
    )[0];
    clickElement(heldTrigger3);

    const overrideCheckbox = findElements(
      dom!.container,
      (el) => el.tagName === 'INPUT' && el.type === 'checkbox',
    )[0];
    expect(overrideCheckbox).toBeDefined();
    toggleCheckbox(overrideCheckbox, true);

    expect(dom!.container.textContent).toContain('Bendascelta');
    const bandBtn = findElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Bendascelta'),
    )[0];
    const inventoryBeforeOverride = { ...trainer.inventory };

    clickElement(bandBtn);

    expect(pokemon.heldItem).toBe('bendascelta');
    expect(trainer.inventory).toEqual(inventoryBeforeOverride);
    expect(dom!.container.textContent).toContain('Override Master');
  });

  it('hides Master override checkbox when isMasterControl is false', () => {
    const species = makeSpecies();
    const pokemon = makePokemon();
    const data = makeGameData(species);
    const derived = calculateDerivedStats(pokemon, species, 'videogame');
    const trainer = normalizeTrainer({
      name: 'Alex',
      inventory: { avanzi: 1 },
    } as Partial<Trainer>);

    dom!.render(
      <PlayerSummarySheet
        data={data}
        pokemon={pokemon}
        species={species}
        derived={derived}
        skillLimit={2}
        physicalAttrs={[]}
        socialAttrs={[]}
        skillGroups={[]}
        trainer={trainer}
        isMasterControl={false}
        onSelectHeldItem={vi.fn()}
        onSendToArena={vi.fn()}
        onEdit={vi.fn()}
      />,
    );

    const trigger = findElements(
      dom!.container,
      (el) =>
        el.tagName === 'BUTTON' && el.getAttribute('aria-expanded') === 'false',
    )[0];
    clickElement(trigger);

    const checkboxes = findElements(
      dom!.container,
      (el) => el.tagName === 'INPUT' && el.type === 'checkbox',
    );
    expect(checkboxes).toHaveLength(0);
    expect(dom!.container.textContent).toContain('Avanzi');
  });
});

// ---------------------------------------------------------------------------
// 4. ManageMovesModal cap-swap UI tests
// ---------------------------------------------------------------------------

describe('ManageMovesModal cap swap flows', () => {
  let dom: MountedDom | null = null;

  beforeEach(() => {
    dom = createDomHarness();
  });

  afterEach(() => {
    dom?.unmount();
    dom = null;
  });

  function buildModalCtx(
    overrides: Partial<TeamTabCtx> = {},
  ): { ctx: TeamTabCtx; data: GameData; pokemon: PokemonInstance } {
    const species = makeSpecies();
    const pokemon = makePokemon({
      knownMoveIds: ['graffio', 'braciere', 'muro-di-fumo', 'dragospiro'],
      happiness: 4,
      loyalty: 4,
      trainingPoints: 10,
    });
    const data = makeGameData(species);
    const derived = calculateDerivedStats(pokemon, species, 'videogame');
    const filteredMoves = [
      {
        move: data.movesMap.rogodenti,
        rank: 'starter' as const,
        unlocked: true,
        isCurrentRank: true,
      },
      {
        move: data.movesMap.lanciafiamme,
        rank: 'rookie' as const,
        unlocked: false,
        isCurrentRank: false,
      },
    ];

    const ctx = {
      derived,
      effectiveMasterMoveOverride: false,
      filteredMoves,
      handleLearnOvercomeLimits: vi.fn().mockResolvedValue(true),
      handleMovesDialogCancel: vi.fn(),
      handleMovesDialogClose: vi.fn(),
      handleToggleMove: vi.fn(),
      isMasterControl: false,
      masterMoveOverride: false,
      moveCategoryFilter: '',
      moveCategoryId: 'cat',
      moveMode: 'species' as const,
      moveQuery: 'rogo',
      moveRankFilter: '',
      moveRankId: 'rank',
      moveSearchId: 'search',
      moveTypeFilter: '',
      moveTypeId: 'type',
      moveTypeOptions: ['Fire', 'Normal', 'Dragon', 'Electric'],
      moveVisibleCount: 60,
      moveWarnings: [],
      movesDialogRef: { current: null },
      movesModalOpen: true,
      movesTitleId: 'moves-title',
      overcomeError: null,
      preEvolutionSpecies: [],
      requestCloseMovesModal: vi.fn(),
      selectedPokemon: pokemon,
      selectedSpecies: species,
      setMasterMoveOverride: vi.fn(),
      setMoveCategoryFilter: vi.fn(),
      setMoveMode: vi.fn(),
      setMoveQuery: vi.fn(),
      setMoveRankFilter: vi.fn(),
      setMoveTypeFilter: vi.fn(),
      setMoveVisibleCount: vi.fn(),
      setMoveWarnings: vi.fn(),
      setMovesModalOpen: vi.fn(),
      setOvercomeError: vi.fn(),
      speciesMoveCount: 6,
      updatePokemon: vi.fn(),
      ...overrides,
    } as unknown as TeamTabCtx;

    return { ctx, data, pokemon };
  }

  it('shows replace buttons at move cap for Impara, Ricorda, and Supera Limiti and executes atomic swap while preserving filters', async () => {
    const { ctx, data } = buildModalCtx();

    dom!.render(<ManageMovesModal ctx={ctx} data={data} />);

    const buttons = () =>
      findElements(dom!.container, (el) => el.tagName === 'BUTTON');

    const replaceBtn = buttons().find(
      (b) => b.textContent.trim() === 'Sostituisci',
    );
    const rememberReplaceBtn = buttons().find((b) =>
      b.textContent.includes('Ricorda · Sost.'),
    );
    const overcomeReplaceBtn = buttons().find((b) =>
      b.textContent.includes('Supera Limiti · Sost.'),
    );

    expect(replaceBtn).toBeDefined();
    expect(replaceBtn?.disabled).toBe(false);
    expect(rememberReplaceBtn).toBeDefined();
    expect(overcomeReplaceBtn).toBeDefined();
    expect(overcomeReplaceBtn?.disabled).toBe(false);

    // 1) Toggle swap flow
    clickElement(replaceBtn);
    expect(dom!.container.textContent).toContain(
      'Sostituisci una mossa con Rogodenti',
    );
    const graffioChoice = buttons().find((b) =>
      b.textContent.includes('Graffio'),
    );
    clickElement(graffioChoice);
    expect(ctx.handleToggleMove).toHaveBeenCalledWith('rogodenti', {
      replaceMoveId: 'graffio',
    });
    expect(ctx.setMoveQuery).not.toHaveBeenCalled();

    // 2) Remember swap flow
    clickElement(rememberReplaceBtn);
    const braciereChoice = buttons().find((b) =>
      b.textContent.includes('Braciere'),
    );
    clickElement(braciereChoice);
    expect(ctx.updatePokemon).toHaveBeenCalledWith(
      'pkmn-1',
      expect.objectContaining({
        trainingPoints: 8,
        knownMoveIds: ['graffio', 'muro-di-fumo', 'dragospiro', 'rogodenti'],
      }),
    );

    // 3) Overcome Limits swap flow
    clickElement(overcomeReplaceBtn);
    const dragospiroChoice = buttons().find((b) =>
      b.textContent.includes('Dragospiro'),
    );
    await clickElementAsync(dragospiroChoice);
    expect(ctx.handleLearnOvercomeLimits).toHaveBeenCalledWith(
      'lanciafiamme',
      'rookie',
      { replaceMoveId: 'dragospiro' },
    );
  });

  it('shows Tutor replace flow at cap in all-moves mode and swaps atomically', () => {
    const { ctx, data } = buildModalCtx({
      moveMode: 'all',
      filteredMoves: [
        {
          move: makeMove('fulmine', 'Fulmine', { type: 'Electric', power: 3 }),
          rank: null,
          unlocked: true,
          isCurrentRank: false,
        },
      ] as unknown as TeamTabCtx['filteredMoves'],
    });

    dom!.render(<ManageMovesModal ctx={ctx} data={data} />);

    const buttons = () =>
      findElements(dom!.container, (el) => el.tagName === 'BUTTON');

    const tutorReplaceBtn = buttons().find((b) =>
      b.textContent.includes('Tutor · Sost. (3 PA)'),
    );
    expect(tutorReplaceBtn).toBeDefined();

    clickElement(tutorReplaceBtn);
    const graffioChoice = buttons().find((b) =>
      b.textContent.includes('Graffio'),
    );
    clickElement(graffioChoice);

    expect(ctx.updatePokemon).toHaveBeenCalledWith(
      'pkmn-1',
      expect.objectContaining({
        trainingPoints: 7,
        knownMoveIds: ['braciere', 'muro-di-fumo', 'dragospiro', 'fulmine'],
      }),
    );
  });

  it('preserves direct add-above-cap when Master move override is active', () => {
    const { ctx, data } = buildModalCtx({
      isMasterControl: true,
      masterMoveOverride: true,
      effectiveMasterMoveOverride: true,
    });

    dom!.render(<ManageMovesModal ctx={ctx} data={data} />);

    const learnBtn = findElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Impara',
    )[0];
    expect(learnBtn).toBeDefined();
    expect(learnBtn?.disabled).toBe(false);

    clickElement(learnBtn);

    expect(ctx.handleToggleMove).toHaveBeenCalledWith('rogodenti');
  });

  it('unlocks Supera Limiti when effectiveMasterMoveOverride is true despite low bond, low PA, and move cap', async () => {
    const blockedPokemon = makePokemon({
      knownMoveIds: ['graffio', 'braciere', 'muro-di-fumo', 'dragospiro'],
      happiness: 1,
      loyalty: 1,
      trainingPoints: 0,
    });

    const { ctx: playerCtx, data } = buildModalCtx({
      selectedPokemon: blockedPokemon,
      isMasterControl: false,
      masterMoveOverride: false,
      effectiveMasterMoveOverride: false,
    });
    dom!.render(<ManageMovesModal ctx={playerCtx} data={data} />);

    const blockedBtn = findElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Rango'),
    )[0];
    expect(blockedBtn).toBeDefined();
    expect(blockedBtn?.disabled).toBe(true);

    const { ctx: masterCtx } = buildModalCtx({
      selectedPokemon: blockedPokemon,
      isMasterControl: true,
      masterMoveOverride: true,
      effectiveMasterMoveOverride: true,
    });
    dom!.render(<ManageMovesModal ctx={masterCtx} data={data} />);

    const overcomeBtn = findElements(
      dom!.container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.textContent.includes('Supera Limiti (') &&
        !el.textContent.includes('Sost.'),
    )[0];
    expect(overcomeBtn).toBeDefined();
    expect(overcomeBtn?.disabled).toBe(false);

    await clickElementAsync(overcomeBtn);

    expect(masterCtx.handleLearnOvercomeLimits).toHaveBeenCalledWith(
      'lanciafiamme',
      'rookie',
    );
  });

  it('allows Tutor (3 PA) above cap and with low PA when effectiveMasterMoveOverride is true and surfaces warningsIt', () => {
    const lowTpAtCap = makePokemon({
      knownMoveIds: ['graffio', 'braciere', 'muro-di-fumo', 'dragospiro'],
      trainingPoints: 1,
    });
    const { ctx, data } = buildModalCtx({
      selectedPokemon: lowTpAtCap,
      isMasterControl: true,
      masterMoveOverride: true,
      effectiveMasterMoveOverride: true,
      moveMode: 'all',
      filteredMoves: [
        {
          move: makeMove('fulmine', 'Fulmine', { type: 'Electric', power: 3 }),
          rank: null,
          unlocked: true,
          isCurrentRank: false,
        },
      ] as unknown as TeamTabCtx['filteredMoves'],
    });

    dom!.render(<ManageMovesModal ctx={ctx} data={data} />);

    const tutorBtn = findElements(
      dom!.container,
      (el) =>
        el.tagName === 'BUTTON' && el.textContent.trim() === 'Tutor (3 PA)',
    )[0];
    expect(tutorBtn).toBeDefined();
    expect(tutorBtn?.disabled).toBe(false);

    clickElement(tutorBtn);

    expect(ctx.updatePokemon).toHaveBeenCalledWith(
      'pkmn-1',
      expect.objectContaining({
        trainingPoints: 0,
        knownMoveIds: [
          'graffio',
          'braciere',
          'muro-di-fumo',
          'dragospiro',
          'fulmine',
        ],
      }),
    );
    expect(ctx.setMoveWarnings).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.stringContaining('Override Master: superato il limite'),
        expect.stringContaining('Override Master: PA insufficienti'),
      ]),
    );
  });
});

describe('useTeamTabController Master move override for Impara and Supera Limiti', () => {
  const initialState = useGameStore.getState();
  let dom: MountedDom | null = null;

  beforeEach(() => {
    dom = createDomHarness();
    useGameStore.setState({
      ...initialState,
      uiRole: 'master',
      team: [
        makePokemon({
          knownMoveIds: ['graffio', 'braciere', 'muro-di-fumo', 'dragospiro'],
          happiness: 1,
          loyalty: 1,
          trainingPoints: 1,
        }),
      ],
      selectedTeamId: 'pkmn-1',
    });
  });

  afterEach(() => {
    dom?.unmount();
    dom = null;
    useGameStore.setState(initialState);
  });

  it('passes masterOverride in handleLearnOvercomeLimits, surfaces moveWarnings, and clears moveWarnings on forget', async () => {
    const data = makeGameData();
    let latestCtx: TeamTabCtx | null = null;

    function Probe() {
      latestCtx = useTeamTabController(data);
      return null;
    }

    dom!.render(<Probe />);
    expect(latestCtx).not.toBeNull();

    // Without override checkbox checked, Supera Limiti fails
    let okWithoutOverride = true;
    await act(async () => {
      okWithoutOverride = await latestCtx!.handleLearnOvercomeLimits(
        'lanciafiamme',
        'rookie',
      );
    });
    expect(okWithoutOverride).toBe(false);
    expect(latestCtx!.overcomeError).toContain('Felicità + Lealtà');

    // Enable Master override checkbox
    act(() => {
      latestCtx!.setMasterMoveOverride(true);
    });

    // Now Supera Limiti succeeds and surfaces soft warnings
    let okWithOverride = false;
    await act(async () => {
      okWithOverride = await latestCtx!.handleLearnOvercomeLimits(
        'lanciafiamme',
        'rookie',
      );
    });
    expect(okWithOverride).toBe(true);
    expect(useGameStore.getState().team[0].knownMoveIds).toContain(
      'lanciafiamme',
    );
    expect(useGameStore.getState().team[0].trainingPoints).toBe(0);
    expect(latestCtx!.moveWarnings.length).toBeGreaterThanOrEqual(3);

    // Impara above cap with override also sets soft warning, and forgetting clears it
    act(() => {
      latestCtx!.handleToggleMove('rogodenti');
    });
    expect(useGameStore.getState().team[0].knownMoveIds).toContain('rogodenti');
    expect(latestCtx!.moveWarnings).toEqual([
      expect.stringContaining('Override Master: superato il limite'),
    ]);

    act(() => {
      latestCtx!.handleToggleMove('rogodenti');
    });
    expect(useGameStore.getState().team[0].knownMoveIds).not.toContain(
      'rogodenti',
    );
    expect(latestCtx!.moveWarnings).toEqual([]);
  });
});
