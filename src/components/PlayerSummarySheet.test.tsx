import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateDerivedStats, inflictStatus } from '../engine';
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
import { useGameStore } from '../store/useGameStore';
import type { PokemonInstance, PokemonSpecies } from '../types';
import { PlayerSummarySheet } from './PlayerSummarySheet';
import { SHOP_OPEN_EVENT, type ShopOpenEventDetail } from './shopEvents';
import { TeamTab } from './TeamTab';
import { PHYSICAL_ATTRS, SKILL_GROUPS, SOCIAL_ATTRS } from './team/helpers';
import { SquadraSubTab } from './team/SquadraSubTab';
import type { TeamTabCtx } from './team/useTeamTabController';

function makeSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'charmander',
    dexNumber: 4,
    name: 'Charmander',
    types: ['Fire'],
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
    learnset: [],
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
    rank: 'rookie',
    abilityId: 'blaze',
    nature: 'Audace',
    attributes: {
      strength: 2,
      dexterity: 2,
      vitality: 2,
      special: 2,
      insight: 2,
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
    happiness: 2,
    loyalty: 3,
    trainingPoints: 1,
    statuses: [],
    knownMoveIds: [],
    ...overrides,
  } as unknown as PokemonInstance;
}

function makeGameData(species: PokemonSpecies): GameData {
  return {
    pokedex: [species],
    speciesMap: { [species.id]: species },
    moves: [],
    movesMap: {},
    abilities: [],
    abilitiesMap: {
      blaze: {
        id: 'blaze',
        nameIt: 'Aiutofuoco',
        descriptionIt: 'Potenzia le mosse Fuoco in difficoltà.',
        effectIt: '+1 dado danno alle mosse Fuoco a PS bassi.',
      },
    },
    items: [],
    itemsMap: {},
    typeChart: {
      Fire: {
        nameIt: 'Fuoco',
        weaknesses: ['Water'],
        resistances: ['Fire'],
        immunities: [],
      },
      Water: {
        nameIt: 'Acqua',
        weaknesses: ['Electric'],
        resistances: ['Fire'],
        immunities: [],
      },
    },
  } as unknown as GameData;
}

describe('inflictStatus Master free override', () => {
  it('blocks Fire-type burn by default, but allows force-apply with masterOverride: true', () => {
    const species = makeSpecies({ types: ['Fire'] });
    const pokemon = makePokemon({ currentHp: 5 });

    const blocked = inflictStatus(pokemon, species, 'burn1');
    expect(blocked.applied).toBe(false);
    expect(blocked.blockedReason).toContain('immune');

    const forced = inflictStatus(pokemon, species, 'burn1', {
      masterOverride: true,
    });
    expect(forced.applied).toBe(true);
    expect(forced.appliedId).toBe('burn1');
    expect(forced.immediateDamage).toBe(1);
    expect(forced.updatedPokemon.currentHp).toBe(4);
    expect(forced.updatedPokemon.statuses.some((s) => s.id === 'burn1')).toBe(true);
    expect(forced.warningIt).toContain('Override Master');
  });

  it('blocks ability-immune sleep by default, but allows force-apply with masterOverride: true', () => {
    const species = makeSpecies({ types: ['Normal'] });
    const pokemon = makePokemon({ abilityId: 'insonnia', currentHp: 5 });

    const blocked = inflictStatus(pokemon, species, 'sleep');
    expect(blocked.applied).toBe(false);
    expect(blocked.blockedReason).toBeTruthy();

    const forced = inflictStatus(pokemon, species, 'sleep', {
      masterOverride: true,
    });
    expect(forced.applied).toBe(true);
    expect(forced.updatedPokemon.statuses.some((s) => s.id === 'sleep')).toBe(true);
    expect(forced.warningIt).toContain('Override Master');
  });

  it('still prevents duplicate identical statuses even with masterOverride: true', () => {
    const species = makeSpecies({ types: ['Normal'] });
    const pokemon = makePokemon({
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });

    const dup = inflictStatus(pokemon, species, 'paralysis', {
      masterOverride: true,
    });
    expect(dup.applied).toBe(false);
    expect(dup.blockedReason).toContain('già affetto');
  });
});

describe('useGameStore trainerDialogOpen state', () => {
  beforeEach(() => {
    useGameStore.getState().setTrainerDialogOpen(false);
  });

  it('toggles trainerDialogOpen and resets it during resetLocalSession', () => {
    expect(useGameStore.getState().trainerDialogOpen).toBe(false);
    useGameStore.getState().setTrainerDialogOpen(true);
    expect(useGameStore.getState().trainerDialogOpen).toBe(true);
    useGameStore.getState().resetLocalSession();
    expect(useGameStore.getState().trainerDialogOpen).toBe(false);
  });
});

describe('PlayerSummarySheet inline vitals, multi-status bar, and bond dots', () => {
  it('renders compact PS/PV steppers, all active status pills with remove buttons, override CTA, and interactive bond dots', () => {
    const species = makeSpecies();
    const pokemon = makePokemon({
      currentHp: 3,
      currentWill: 2,
      happiness: 2,
      loyalty: 4,
      statuses: [
        { id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 },
        { id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 },
        { id: 'confusion', roundsElapsed: 0, treatmentSuccesses: 0 },
      ],
    });
    const data = makeGameData(species);
    const derived = calculateDerivedStats(pokemon, species, 'videogame');

    const html = renderToStaticMarkup(
      <PlayerSummarySheet
        data={data}
        pokemon={pokemon}
        species={species}
        derived={derived}
        skillLimit={2}
        physicalAttrs={PHYSICAL_ATTRS}
        socialAttrs={SOCIAL_ATTRS}
        skillGroups={SKILL_GROUPS}
        onSendToArena={vi.fn()}
        onEdit={vi.fn()}
        onAdjustHp={vi.fn()}
        onAdjustWill={vi.fn()}
        onApplyStatus={vi.fn()}
        onRemoveStatus={vi.fn()}
        statusFeedback="Pyro è immune a Bruciatura 1° per il proprio Tipo."
        blockedOverrideStatusId="burn1"
        onDismissStatusFeedback={vi.fn()}
        onSetHappiness={vi.fn()}
        onSetLoyalty={vi.fn()}
      />,
    );

    // Inline HP and Will steppers
    expect(html).toContain('aria-label="Riduci PS"');
    expect(html).toContain('aria-label="Aumenta PS"');
    expect(html).toContain('aria-label="Riduci PV"');
    expect(html).toContain('aria-label="Aumenta PV"');

    // Full multi-status pill bar showing all 3 statuses with individual remove buttons
    expect(html).toContain('Stato (3)');
    expect(html).toContain('Paralisi');
    expect(html).toContain('aria-label="Rimuovi Paralisi"');
    expect(html).toContain('Bruciatura 1°');
    expect(html).toContain('aria-label="Rimuovi Bruciatura 1°"');
    expect(html).toContain('Confusione');
    expect(html).toContain('aria-label="Rimuovi Confusione"');

    // Inline feedback and Master override CTA
    expect(html).toContain('Pyro è immune a Bruciatura 1° per il proprio Tipo.');
    expect(html).toContain('Forza (Override Master)');

    // Interactive Felicità & Lealtà dot tracks (0–5)
    expect(html).toContain('aria-label="Felicità: 1"');
    expect(html).toContain('aria-label="Felicità: 5"');
    expect(html).toContain('aria-label="Lealtà: 1"');
    expect(html).toContain('aria-label="Lealtà: 5"');
  });
});

describe('SquadraSubTab interactive trainer card', () => {
  it('renders the trainer profile card as a clickable button with Scheda affordance', () => {
    const species = makeSpecies();
    const pokemon = makePokemon();
    const data = makeGameData(species);
    const derived = calculateDerivedStats(pokemon, species, 'videogame');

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
      handleRemoveStatus: vi.fn(),
      isArenaIdleForLivePlayer: false,
      isEditMode: false,
      isLive: false,
      isPokedexAddLocked: false,
      isSelectedInArena: false,
      normalizedTrainer: useGameStore.getState().trainer,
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
      updatePokemon: vi.fn(),
    } as unknown as TeamTabCtx;

    const html = renderToStaticMarkup(<SquadraSubTab ctx={ctx} data={data} />);

    expect(html).toContain('title="Apri scheda Allenatore Alex"');
    expect(html).toContain('Scheda');
    expect(html).not.toContain('<section aria-label="Profilo Allenatore Alex"');
  });

  it('renders physical attributes, skills, and social attributes as roll buttons when onOpenSkillCheck is provided', () => {
    const species = makeSpecies();
    const pokemon = makePokemon();
    const data = makeGameData(species);
    const derived = calculateDerivedStats(pokemon, species, 'videogame');

    const html = renderToStaticMarkup(
      <PlayerSummarySheet
        data={data}
        pokemon={pokemon}
        species={species}
        derived={derived}
        skillLimit={2}
        physicalAttrs={PHYSICAL_ATTRS}
        socialAttrs={SOCIAL_ATTRS}
        skillGroups={SKILL_GROUPS}
        onSendToArena={vi.fn()}
        onEdit={vi.fn()}
        onOpenSkillCheck={vi.fn()}
      />,
    );

    // Physical attribute roll button
    expect(html).toContain('title="Tira prova: Forza"');
    // Skill roll button
    expect(html).toContain('title="Tira prova: Atletica"');
    // Social attribute roll button
    expect(html).toContain('title="Tira prova: Grinta"');
  });

  it('forwards onOpenSkillCheck from SquadraSubTab into PlayerSummarySheet', () => {
    const species = makeSpecies();
    const pokemon = makePokemon();
    const data = makeGameData(species);
    const derived = calculateDerivedStats(pokemon, species, 'videogame');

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
      handleRemoveStatus: vi.fn(),
      isArenaIdleForLivePlayer: false,
      isEditMode: false,
      isLive: false,
      isPokedexAddLocked: false,
      isSelectedInArena: false,
      normalizedTrainer: useGameStore.getState().trainer,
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
      updatePokemon: vi.fn(),
    } as unknown as TeamTabCtx;

    const html = renderToStaticMarkup(
      <SquadraSubTab ctx={ctx} data={data} onOpenSkillCheck={vi.fn()} />,
    );

    expect(html).toContain('title="Tira prova: Forza"');
    expect(html).toContain('title="Tira prova: Grinta"');
  });
});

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

function createDomHarness() {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevAct = (globalThis as Record<string, unknown>)
    .IS_REACT_ACT_ENVIRONMENT;

  const dispatchedEvents: Array<{ type: string; detail: unknown }> = [];
  const doc = new MinimalDocument();
  const fakeWindow: Record<string, unknown> = {
    document: doc,
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: (event: Event) => {
      dispatchedEvents.push({
        type: event.type,
        detail: (event as CustomEvent).detail,
      });
      return true;
    },
    Node: MinimalNode,
    Element: MinimalElement,
    HTMLElement: MinimalElement,
    HTMLIFrameElement: class {},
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
    dispatchedEvents,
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

describe('Bag shortcuts in PlayerSummarySheet and TeamTab', () => {
  let dom: ReturnType<typeof createDomHarness> | null = null;

  beforeEach(() => {
    setLanguage('it');
    useGameStore.getState().resetLocalSession();
    dom = createDomHarness();
  });

  afterEach(() => {
    dom?.unmount();
    dom = null;
    resetLanguageStoreForTests();
  });

  it('dispatches SHOP_OPEN_EVENT with category "healing" when the selected Pokémon is injured', () => {
    const species = makeSpecies();
    const pokemon = makePokemon({ currentHp: 2, statuses: [] });
    const data = makeGameData(species);
    const derived = calculateDerivedStats(pokemon, species, 'videogame');

    expect(pokemon.currentHp).toBeLessThan(derived.maxHp);

    dom?.render(
      <PlayerSummarySheet
        data={data}
        pokemon={pokemon}
        species={species}
        derived={derived}
        skillLimit={2}
        physicalAttrs={PHYSICAL_ATTRS}
        socialAttrs={SOCIAL_ATTRS}
        skillGroups={SKILL_GROUPS}
        onSendToArena={vi.fn()}
        onEdit={vi.fn()}
      />,
    );

    const bagButtons = findElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Zaino',
    );
    expect(bagButtons).toHaveLength(1);

    const onClick = getReactProps(bagButtons[0]!).onClick as
      | (() => void)
      | undefined;
    expect(typeof onClick).toBe('function');

    act(() => {
      onClick?.();
    });

    expect(dom?.dispatchedEvents).toEqual([
      {
        type: SHOP_OPEN_EVENT,
        detail: {
          tab: 'bag',
          category: 'healing',
          contextTitle: null,
        } satisfies ShopOpenEventDetail,
      },
    ]);
  });

  it('dispatches SHOP_OPEN_EVENT with category "status" when afflicted at full HP', () => {
    const species = makeSpecies();
    const basePokemon = makePokemon();
    const derived = calculateDerivedStats(basePokemon, species, 'videogame');
    const afflictedPokemon = makePokemon({
      currentHp: derived.maxHp,
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const data = makeGameData(species);

    dom?.render(
      <PlayerSummarySheet
        data={data}
        pokemon={afflictedPokemon}
        species={species}
        derived={derived}
        skillLimit={2}
        physicalAttrs={PHYSICAL_ATTRS}
        socialAttrs={SOCIAL_ATTRS}
        skillGroups={SKILL_GROUPS}
        onSendToArena={vi.fn()}
        onEdit={vi.fn()}
      />,
    );

    const bagButton = findElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Zaino',
    )[0];
    expect(bagButton).toBeDefined();

    act(() => {
      (getReactProps(bagButton!).onClick as (() => void) | undefined)?.();
    });

    expect(dom?.dispatchedEvents).toEqual([
      {
        type: SHOP_OPEN_EVENT,
        detail: {
          tab: 'bag',
          category: 'status',
          contextTitle: null,
        } satisfies ShopOpenEventDetail,
      },
    ]);
  });

  it('dispatches SHOP_OPEN_EVENT with category "all" when healthy at full HP', () => {
    const species = makeSpecies();
    const basePokemon = makePokemon();
    const derived = calculateDerivedStats(basePokemon, species, 'videogame');
    const healthyPokemon = makePokemon({
      currentHp: derived.maxHp,
      statuses: [],
    });
    const data = makeGameData(species);

    dom?.render(
      <PlayerSummarySheet
        data={data}
        pokemon={healthyPokemon}
        species={species}
        derived={derived}
        skillLimit={2}
        physicalAttrs={PHYSICAL_ATTRS}
        socialAttrs={SOCIAL_ATTRS}
        skillGroups={SKILL_GROUPS}
        onSendToArena={vi.fn()}
        onEdit={vi.fn()}
      />,
    );

    const bagButton = findElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Zaino',
    )[0];
    expect(bagButton).toBeDefined();

    act(() => {
      (getReactProps(bagButton!).onClick as (() => void) | undefined)?.();
    });

    expect(dom?.dispatchedEvents).toEqual([
      {
        type: SHOP_OPEN_EVENT,
        detail: {
          tab: 'bag',
          category: 'all',
          contextTitle: null,
        } satisfies ShopOpenEventDetail,
      },
    ]);
  });

  it('invokes onOpenBag callback when provided instead of dispatching directly', () => {
    const species = makeSpecies();
    const pokemon = makePokemon({ currentHp: 1 });
    const data = makeGameData(species);
    const derived = calculateDerivedStats(pokemon, species, 'videogame');
    const onOpenBag = vi.fn();

    dom?.render(
      <PlayerSummarySheet
        data={data}
        pokemon={pokemon}
        species={species}
        derived={derived}
        skillLimit={2}
        physicalAttrs={PHYSICAL_ATTRS}
        socialAttrs={SOCIAL_ATTRS}
        skillGroups={SKILL_GROUPS}
        onSendToArena={vi.fn()}
        onEdit={vi.fn()}
        onOpenBag={onOpenBag}
      />,
    );

    const bagButton = findElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Zaino',
    )[0];
    expect(bagButton).toBeDefined();

    act(() => {
      (getReactProps(bagButton!).onClick as (() => void) | undefined)?.();
    });

    expect(onOpenBag).toHaveBeenCalledWith({
      tab: 'bag',
      category: 'healing',
      contextTitle: null,
    });
    expect(dom?.dispatchedEvents).toEqual([]);
  });

  it('renders and triggers the companion Bag chip in TeamTab when injuredPokemonCount > 0 without changing selectedTeamId', () => {
    const species = makeSpecies();
    const baseDerived = calculateDerivedStats(
      makePokemon(),
      species,
      'videogame',
    );
    const healthySelected = makePokemon({
      instanceId: 'pkmn-healthy',
      nickname: 'Sano',
      currentHp: baseDerived.maxHp,
      statuses: [],
    });
    const injuredTeammate = makePokemon({
      instanceId: 'pkmn-injured',
      nickname: 'Ferito',
      currentHp: 1,
      lethalDamage: 1,
      statuses: [],
    });
    const data = makeGameData(species);

    useGameStore.setState({
      team: [healthySelected, injuredTeammate],
      selectedTeamId: healthySelected.instanceId,
      uiRole: 'player',
    });

    dom?.render(<TeamTab data={data} onOpenSkillCheck={vi.fn()} />);

    const openBagButtons = findElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Apri Zaino',
    );
    expect(openBagButtons).toHaveLength(1);

    act(() => {
      (getReactProps(openBagButtons[0]!).onClick as (() => void) | undefined)?.();
    });

    expect(dom?.dispatchedEvents).toEqual([
      {
        type: SHOP_OPEN_EVENT,
        detail: {
          tab: 'bag',
          category: 'healing',
          contextTitle: null,
        } satisfies ShopOpenEventDetail,
      },
    ]);
    expect(useGameStore.getState().selectedTeamId).toBe(
      healthySelected.instanceId,
    );
  });

  it('omits the companion Bag chip in TeamTab when no Pokémon are injured', () => {
    const species = makeSpecies();
    const baseDerived = calculateDerivedStats(
      makePokemon(),
      species,
      'videogame',
    );
    const healthyPokemon = makePokemon({
      instanceId: 'pkmn-healthy',
      currentHp: baseDerived.maxHp,
      statuses: [],
    });
    const data = makeGameData(species);

    useGameStore.setState({
      team: [healthyPokemon],
      selectedTeamId: healthyPokemon.instanceId,
      uiRole: 'player',
    });

    dom?.render(<TeamTab data={data} onOpenSkillCheck={vi.fn()} />);

    const openBagButtons = findElements(
      dom!.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Apri Zaino',
    );
    expect(openBagButtons).toHaveLength(0);
  });

  it('sorts equippable held items by active English locale under Master Override', () => {
    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests({
      species: {},
      moves: {},
      abilities: {},
      items: {
        avanzi: {
          name: 'Leftovers',
          effect: 'Restores 1 HP at end of round.',
        },
        'fascia-scelta': {
          name: 'Choice Band',
          effect: 'Boosts physical move damage.',
        },
      },
    });
    setLanguage('en');

    try {
      const species = makeSpecies();
      const pokemon = makePokemon({ heldItem: undefined });
      const avanzi = {
        id: 'avanzi',
        nameIt: 'Avanzi',
        category: 'held',
        price: 2000,
        effectIt: 'Recupera 1 PS a fine round.',
        isHeldUsable: true,
      };
      const fasciaScelta = {
        id: 'fascia-scelta',
        nameIt: 'Fascia Scelta',
        category: 'held',
        price: 2500,
        effectIt: 'Potenzia il danno fisico.',
        isHeldUsable: true,
      };
      const data = {
        ...makeGameData(species),
        items: [avanzi, fasciaScelta],
        itemsMap: { avanzi, 'fascia-scelta': fasciaScelta },
      } as unknown as GameData;
      const derived = calculateDerivedStats(pokemon, species, 'videogame');

      dom?.render(
        <PlayerSummarySheet
          data={data}
          pokemon={pokemon}
          species={species}
          derived={derived}
          skillLimit={2}
          physicalAttrs={PHYSICAL_ATTRS}
          socialAttrs={SOCIAL_ATTRS}
          skillGroups={SKILL_GROUPS}
          trainer={{
            ...useGameStore.getState().trainer,
            inventory: {},
          }}
          isMasterControl
          onSelectHeldItem={vi.fn()}
          onSendToArena={vi.fn()}
          onEdit={vi.fn()}
        />,
      );

      // Open the held-item picker popover
      const manageBtn = findElements(
        dom!.container,
        (el) =>
          el.tagName === 'BUTTON' && el.textContent.includes('Held Item'),
      )[0];
      expect(manageBtn).toBeDefined();
      act(() => {
        (getReactProps(manageBtn!).onClick as (() => void) | undefined)?.();
      });

      // Enable Master Override to list full catalog sorted in English
      const overrideCheckbox = findElements(
        dom!.container,
        (el) =>
          el.tagName === 'INPUT' && getReactProps(el).type === 'checkbox',
      )[0];
      expect(overrideCheckbox).toBeDefined();
      act(() => {
        (
          getReactProps(overrideCheckbox!).onChange as
            | ((e: { target: { checked: boolean } }) => void)
            | undefined
        )?.({ target: { checked: true } });
      });

      // In Italian: Avanzi < Fascia Scelta. In English: Choice Band < Leftovers.
      const itemButtons = findElements(
        dom!.container,
        (el) =>
          el.tagName === 'BUTTON' &&
          (el.textContent.includes('Choice Band') ||
            el.textContent.includes('Leftovers')),
      );
      expect(itemButtons.map((b) => b.textContent)).toEqual([
        expect.stringContaining('Choice Band'),
        expect.stringContaining('Leftovers'),
      ]);
    } finally {
      dom?.unmount();
      dom = null;
      resetEnDataOverlayForTests();
      resetEnMessagesForTests();
      resetLanguageStoreForTests();
    }
  });
});
