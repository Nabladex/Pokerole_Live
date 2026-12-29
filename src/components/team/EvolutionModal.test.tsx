import { act, isValidElement, type ReactElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { normalizeTrainer } from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import { resetLanguageStoreForTests, setLanguage } from '../../i18n';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type {
  ItemData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';
import { EvolutionModal } from './EvolutionModal';
import { useTeamTabController, type TeamTabCtx } from './useTeamTabController';

function makeSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'pikachu',
    dexNumber: 25,
    name: 'Pikachu',
    types: ['Electric'],
    baseHp: 4,
    suggestedRank: 'starter',
    evolutiveStage: 'First',
    evolutionInfoIt: 'Pietratuono → Raichu',
    heightM: 0.4,
    weightKg: 6.0,
    attributes: {
      strength: { min: 1, max: 3 },
      dexterity: { min: 2, max: 5 },
      vitality: { min: 1, max: 3 },
      special: { min: 2, max: 4 },
      insight: { min: 1, max: 3 },
    },
    abilities: ['Static'],
    learnset: [],
    ...overrides,
  } as unknown as PokemonSpecies;
}

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'pikachu',
    nickname: 'Sparky',
    rank: 'starter',
    abilityId: 'static',
    nature: 'Hardy',
    heldItem: '',
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 2,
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
    knownMoveIds: [],
    currentHp: 6,
    currentWill: 4,
    statuses: [],
    lethalDamage: 0,
    happiness: 2,
    loyalty: 2,
    trainingPoints: 5,
    ...overrides,
  };
}

function makeGameData(): {
  data: GameData;
  pikachu: PokemonSpecies;
  raichu: PokemonSpecies;
  eevee: PokemonSpecies;
  thunderStone: ItemData;
} {
  const pikachu = makeSpecies({
    id: 'pikachu',
    dexNumber: 25,
    name: 'Pikachu',
    evolutionInfoIt: 'Pietratuono → Raichu',
  });
  const raichu = makeSpecies({
    id: 'raichu',
    dexNumber: 26,
    name: 'Raichu',
    evolutionInfoIt: 'Evoluzione finale',
    baseHp: 5,
    attributes: {
      strength: { min: 2, max: 5 },
      dexterity: { min: 2, max: 6 },
      vitality: { min: 2, max: 4 },
      special: { min: 2, max: 5 },
      insight: { min: 2, max: 4 },
    },
  });
  const eevee = makeSpecies({
    id: 'eevee',
    dexNumber: 133,
    name: 'Eevee',
    types: ['Normal'],
    evolutionInfoIt: 'Pietra evolutiva',
  });
  const thunderStone = {
    id: 'thunder-stone',
    nameIt: 'Pietratuono',
    category: 'evolution',
  } as unknown as ItemData;

  const data: GameData = {
    pokedex: [pikachu, raichu, eevee],
    speciesMap: {
      pikachu,
      raichu,
      eevee,
    },
    moves: [],
    movesMap: {},
    typeChart: {} as TypeChart,
    abilities: [],
    abilitiesMap: {},
    items: [thunderStone],
    itemsMap: {
      'thunder-stone': thunderStone,
    },
  };

  return { data, pikachu, raichu, eevee, thunderStone };
}

function makeModalCtx(overrides: Partial<TeamTabCtx> = {}): TeamTabCtx {
  const { pikachu, raichu } = makeGameData();
  const pokemon = makePokemon({ trainingPoints: 5 });
  return {
    evolutionCandidates: [raichu],
    evolutionItemStatus: null,
    evolveBusy: false,
    evolveConsumeItem: false,
    evolveError: null,
    evolveFreeRetrain: false,
    evolveTargetId: 'raichu',
    evolveTitleId: 'evolve-modal-title',
    evolveTpCost: 10,
    evolveTpCostDraft: '10',
    handleCloseEvolveModal: vi.fn(),
    handleConfirmEvolve: vi.fn(),
    handleOneClickStoneEvolve: vi.fn(),
    handleSelectEvolveTarget: vi.fn(),
    isEvolveDialogOpen: true,
    normalizedTrainer: normalizeTrainer(useGameStore.getState().trainer),
    selectedEvolutionReadiness: null,
    selectedPokemon: pokemon,
    selectedSpecies: pikachu,
    setEvolveConsumeItem: vi.fn(),
    setEvolveError: vi.fn(),
    setEvolveFreeRetrain: vi.fn(),
    setEvolveTpCost: vi.fn(),
    setEvolveTpCostDraft: vi.fn(),
    ...overrides,
  } as unknown as TeamTabCtx;
}

function findElements(
  node: ReactNode,
  predicate: (el: ReactElement<Record<string, unknown>>) => boolean,
): Array<ReactElement<Record<string, unknown>>> {
  const found: Array<ReactElement<Record<string, unknown>>> = [];
  const visit = (current: ReactNode) => {
    if (Array.isArray(current)) {
      current.forEach(visit);
      return;
    }
    if (!isValidElement<Record<string, unknown>>(current)) return;
    if (predicate(current)) {
      found.push(current);
    }
    if (current.props && 'action' in current.props) {
      visit(current.props.action as ReactNode);
    }
    if (current.props && 'children' in current.props) {
      visit(current.props.children as ReactNode);
    }
  };
  visit(node);
  return found;
}

// Minimal DOM container sufficient for mounting a headless React hook harness in Node.
class MinimalNode {
  nodeType: number;
  nodeName: string;
  ownerDocument: MinimalDocument | null;
  parentNode: MinimalNode | null = null;
  childNodes: MinimalNode[] = [];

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

  constructor(tagName: string, ownerDocument: MinimalDocument) {
    super(1, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
  }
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

  createTextNode(text: string): MinimalNode {
    const node = new MinimalNode(3, '#text', this);
    (node as unknown as { nodeValue: string }).nodeValue = text;
    return node;
  }

  createComment(text: string): MinimalNode {
    const node = new MinimalNode(8, '#comment', this);
    (node as unknown as { nodeValue: string }).nodeValue = text;
    return node;
  }
}

function mountControllerHarness(data: GameData) {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevAct = (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;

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
  };
  fakeWindow.window = fakeWindow;
  fakeWindow.self = fakeWindow;
  doc.defaultView = fakeWindow;

  (globalThis as Record<string, unknown>).window = fakeWindow;
  (globalThis as Record<string, unknown>).document = doc;
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

  let latestCtx: TeamTabCtx | null = null;
  function Harness() {
    latestCtx = useTeamTabController(data);
    return null;
  }

  const container = doc.createElement('div');
  const root: Root = createRoot(container as unknown as Element);

  act(() => {
    root.render(<Harness />);
  });

  return {
    getCtx(): TeamTabCtx {
      if (!latestCtx) throw new Error('Controller harness did not render');
      return latestCtx;
    },
    unmount() {
      act(() => {
        root.unmount();
      });
      if (prevWindow === undefined) {
        delete (globalThis as Record<string, unknown>).window;
      } else {
        (globalThis as Record<string, unknown>).window = prevWindow;
      }
      if (prevDocument === undefined) {
        delete (globalThis as Record<string, unknown>).document;
      } else {
        (globalThis as Record<string, unknown>).document = prevDocument;
      }
      if (prevAct === undefined) {
        delete (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;
      } else {
        (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = prevAct;
      }
    },
  };
}

describe('EvolutionModal inline error banner', () => {
  it('renders role="alert" with the error message and semantic crimson tokens when evolveError is set', () => {
    const { data } = makeGameData();
    const errorMessage = 'PA insufficienti per evolvere Sparky (servono 10 PA).';
    const ctx = makeModalCtx({ evolveError: errorMessage });

    const html = renderToStaticMarkup(<EvolutionModal ctx={ctx} data={data} />);

    expect(html).toContain('role="alert"');
    expect(html).toContain(errorMessage);
    expect(html).toContain('border-[var(--pr-accent-crimson)]/45');
    expect(html).toContain('bg-[var(--pr-chip-crimson-bg)]');
    expect(html).toContain('text-[var(--pr-accent-crimson-text)]');
    expect(html).toContain('aria-label="Chiudi errore evoluzione"');
  });

  it('keeps an empty sr-only role="alert" live region without visible banner or dismiss button when evolveError is null', () => {
    const { data } = makeGameData();
    const ctx = makeModalCtx({ evolveError: null });

    const html = renderToStaticMarkup(<EvolutionModal ctx={ctx} data={data} />);

    expect(html).toContain(
      '<div class="sr-only"><span role="alert" aria-live="assertive" aria-atomic="true"></span></div>',
    );
    expect(html).not.toContain('bg-[var(--pr-chip-crimson-bg)]');
    expect(html).not.toContain('Chiudi errore evoluzione');
  });

  function captureModalTree(ctx: TeamTabCtx, data: GameData): ReactNode {
    let captured: ReactNode = null;
    function Probe() {
      captured = EvolutionModal({ ctx, data });
      return null;
    }
    renderToStaticMarkup(<Probe />);
    return captured;
  }

  it('dismisses the inline alert by calling setEvolveError(null)', () => {
    const { data } = makeGameData();
    const setEvolveError = vi.fn();
    const ctx = makeModalCtx({
      evolveError: 'Errore evoluzione',
      setEvolveError,
    });

    const tree = captureModalTree(ctx, data);
    const dismissButtons = findElements(
      tree,
      (el) =>
        el.type === 'button' &&
        el.props['aria-label'] === 'Chiudi errore evoluzione',
    );
    expect(dismissButtons).toHaveLength(1);

    const onClick = dismissButtons[0].props.onClick as () => void;
    onClick();
    expect(setEvolveError).toHaveBeenCalledTimes(1);
    expect(setEvolveError).toHaveBeenCalledWith(null);
  });

  it('routes backdrop clicks through requestCloseEvolveModal and respects evolveBusy', () => {
    const { data } = makeGameData();
    const handleCloseEvolveModal = vi.fn();

    const idleTree = captureModalTree(
      makeModalCtx({ evolveBusy: false, handleCloseEvolveModal }),
      data,
    );
    const idleDialog = findElements(idleTree, (el) => el.type === 'dialog')[0];
    const idleOnClick = idleDialog.props.onClick as (e: {
      target: unknown;
      currentTarget: unknown;
    }) => void;

    const dialogTarget = {};
    // Clicking inside the dialog should not close
    idleOnClick({ target: {}, currentTarget: dialogTarget });
    expect(handleCloseEvolveModal).not.toHaveBeenCalled();

    // Clicking the backdrop calls handleCloseEvolveModal
    idleOnClick({ target: dialogTarget, currentTarget: dialogTarget });
    expect(handleCloseEvolveModal).toHaveBeenCalledTimes(1);

    // Clicking the backdrop while busy does not close
    handleCloseEvolveModal.mockClear();
    const busyTree = captureModalTree(
      makeModalCtx({ evolveBusy: true, handleCloseEvolveModal }),
      data,
    );
    const busyDialog = findElements(busyTree, (el) => el.type === 'dialog')[0];
    const busyOnClick = busyDialog.props.onClick as (e: {
      target: unknown;
      currentTarget: unknown;
    }) => void;
    busyOnClick({ target: dialogTarget, currentTarget: dialogTarget });
    expect(handleCloseEvolveModal).not.toHaveBeenCalled();
  });
});

describe('useTeamTabController evolveError lifecycle', () => {
  const initialGameState = useGameStore.getState();
  const initialRoomState = useRoomStore.getState();
  let harness: ReturnType<typeof mountControllerHarness> | null = null;

  beforeEach(() => {
    setLanguage('it');
    useGameStore.setState({
      ...initialGameState,
      team: [
        makePokemon({ instanceId: 'pkmn-1', speciesId: 'pikachu', trainingPoints: 5 }),
        makePokemon({ instanceId: 'pkmn-2', speciesId: 'eevee', nickname: 'Fluffy', trainingPoints: 20 }),
      ],
      selectedTeamId: 'pkmn-1',
      trainer: normalizeTrainer({
        ...initialGameState.trainer,
        inventory: {},
      }),
    });
    useRoomStore.setState({
      ...initialRoomState,
      status: 'disconnected',
      roomCode: null,
      roomDoc: null,
      role: 'player',
      playerId: '',
    });
  });

  afterEach(() => {
    harness?.unmount();
    harness = null;
    resetLanguageStoreForTests();
    useGameStore.setState(initialGameState);
    useRoomStore.setState(initialRoomState);
  });

  it('sets evolveError on local confirm failure and clears it on target change, close, reopen, or success', async () => {
    const { data } = makeGameData();
    harness = mountControllerHarness(data);

    // Open modal and attempt confirm with cost 10 when Pokemon only has 5 PA
    act(() => {
      harness!.getCtx().handleOpenEvolveModal();
    });
    act(() => {
      harness!.getCtx().handleSelectEvolveTarget('raichu');
      harness!.getCtx().setEvolveTpCost(10);
    });

    await act(async () => {
      await harness!.getCtx().handleConfirmEvolve({
        preventDefault: vi.fn(),
      } as unknown as React.FormEvent);
    });

    expect(harness.getCtx().evolveError).toBeTruthy();
    expect(harness.getCtx().progressionNotice).toBe(harness.getCtx().evolveError);

    // Changing evolution target clears evolveError
    act(() => {
      harness!.getCtx().handleSelectEvolveTarget('eevee');
    });
    expect(harness.getCtx().evolveError).toBeNull();

    // Trigger failure again, then verify handleCloseEvolveModal clears evolveError
    act(() => {
      harness!.getCtx().handleSelectEvolveTarget('raichu');
      harness!.getCtx().setEvolveTpCost(10);
    });
    await act(async () => {
      await harness!.getCtx().handleConfirmEvolve({
        preventDefault: vi.fn(),
      } as unknown as React.FormEvent);
    });
    expect(harness.getCtx().evolveError).toBeTruthy();

    act(() => {
      harness!.getCtx().handleCloseEvolveModal();
    });
    expect(harness.getCtx().evolveError).toBeNull();

    // Trigger failure again, then verify handleOpenEvolveModal clears evolveError
    act(() => {
      harness!.getCtx().setEvolveError('Errore residuo');
    });
    expect(harness.getCtx().evolveError).toBe('Errore residuo');
    act(() => {
      harness!.getCtx().handleOpenEvolveModal();
    });
    expect(harness.getCtx().evolveError).toBeNull();

    // Successful evolution clears evolveError
    act(() => {
      harness!.getCtx().handleSelectEvolveTarget('raichu');
      harness!.getCtx().setEvolveTpCost(0);
      harness!.getCtx().setEvolveError('Errore precedente');
    });
    await act(async () => {
      await harness!.getCtx().handleConfirmEvolve({
        preventDefault: vi.fn(),
      } as unknown as React.FormEvent);
    });
    expect(harness.getCtx().evolveError).toBeNull();
    expect(useGameStore.getState().team[0].speciesId).toBe('raichu');
  });

  it('sets evolveError when one-click stone evolution lacks the required stone and clears on success', async () => {
    const { data, raichu } = makeGameData();
    harness = mountControllerHarness(data);

    act(() => {
      harness!.getCtx().handleOpenEvolveModal();
    });

    // Missing thunder-stone in heldItem and inventory
    await act(async () => {
      await harness!.getCtx().handleOneClickStoneEvolve(raichu, 'thunder-stone');
    });

    expect(harness.getCtx().evolveError).toBe(
      'Nessun Pietratuono disponibile nello Zaino.',
    );
    expect(harness.getCtx().progressionNotice).toBe(
      'Nessun Pietratuono disponibile nello Zaino.',
    );

    // Add thunder-stone to inventory and retry: should succeed and clear evolveError
    act(() => {
      useGameStore.setState({
        trainer: normalizeTrainer({
          ...useGameStore.getState().trainer,
          inventory: { 'thunder-stone': 1 },
        }),
      });
    });

    await act(async () => {
      await harness!.getCtx().handleOneClickStoneEvolve(raichu, 'thunder-stone');
    });

    expect(harness.getCtx().evolveError).toBeNull();
    expect(useGameStore.getState().team[0].speciesId).toBe('raichu');
  });

  it('scopes evolveError to selectionScopeKey so switching Pokemon hides stale errors', async () => {
    const { data, raichu } = makeGameData();
    harness = mountControllerHarness(data);

    await act(async () => {
      await harness!.getCtx().handleOneClickStoneEvolve(raichu, 'thunder-stone');
    });
    expect(harness.getCtx().evolveError).toBe(
      'Nessun Pietratuono disponibile nello Zaino.',
    );

    act(() => {
      useGameStore.setState({ selectedTeamId: 'pkmn-2' });
    });
    expect(harness.getCtx().evolveError).toBeNull();
  });

  it('sets evolveError on Live Room evolution failures and clears it on Live Room success', async () => {
    const { data, raichu } = makeGameData();
    const evolveRoomPokemonMock = vi.fn();

    useGameStore.setState({
      trainer: normalizeTrainer({
        ...initialGameState.trainer,
        inventory: { 'thunder-stone': 1 },
      }),
    });

    useRoomStore.setState({
      status: 'connected',
      roomCode: 'TEST01',
      role: 'player',
      playerId: 'player-1',
      roomDoc: {
        roomCode: 'TEST01',
        defenseMode: 'videogame',
        players: {
          'player-1': {
            playerId: 'player-1',
            displayName: 'Ash',
            trainer: normalizeTrainer({
              ...initialGameState.trainer,
              inventory: { 'thunder-stone': 1 },
            }),
            team: [makePokemon({ instanceId: 'pkmn-1', speciesId: 'pikachu', trainingPoints: 20 })],
            box: [],
            eggs: [],
          },
        },
        arena: initialGameState.arena,
        combatLog: [],
      } as unknown as ReturnType<typeof useRoomStore.getState>['roomDoc'],
      evolveRoomPokemon: evolveRoomPokemonMock,
    });

    harness = mountControllerHarness(data);

    act(() => {
      harness!.getCtx().handleOpenEvolveModal();
      harness!.getCtx().handleSelectEvolveTarget('raichu');
    });

    // Live Room confirm failure
    evolveRoomPokemonMock.mockResolvedValueOnce({
      ok: false,
      messageIt: 'Permessi insufficienti nella stanza.',
    });
    await act(async () => {
      await harness!.getCtx().handleConfirmEvolve({
        preventDefault: vi.fn(),
      } as unknown as React.FormEvent);
    });
    expect(harness.getCtx().evolveError).toBe(
      'Permessi insufficienti nella stanza.',
    );

    // Live Room stone evolve failure
    evolveRoomPokemonMock.mockResolvedValueOnce({
      ok: false,
      messageIt: 'Pietra evolutiva non sincronizzata.',
    });
    await act(async () => {
      await harness!.getCtx().handleOneClickStoneEvolve(raichu, 'thunder-stone');
    });
    expect(harness.getCtx().evolveError).toBe(
      'Pietra evolutiva non sincronizzata.',
    );

    // Live Room stone evolve success clears evolveError
    evolveRoomPokemonMock.mockResolvedValueOnce({
      ok: true,
      messageIt: 'Sparky si è evoluto in Raichu!',
    });
    await act(async () => {
      await harness!.getCtx().handleOneClickStoneEvolve(raichu, 'thunder-stone');
    });
    expect(harness.getCtx().evolveError).toBeNull();
  });
});
