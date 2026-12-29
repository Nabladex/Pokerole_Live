import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return {
    ...actual,
    useSyncExternalStore: <T,>(
      subscribe: (onStoreChange: () => void) => () => void,
      getSnapshot: () => T,
    ) => actual.useSyncExternalStore(subscribe, getSnapshot, getSnapshot),
  };
});

import {
  RANK_CONFIGS,
  calculateDerivedStats,
  normalizeTrainer,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import {
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnDataOverlayForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../../i18n';
import { enMessages } from '../../i18n/en';
import type {
  AbilityData,
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';
import { EditorIdentitySection } from './EditorIdentitySection';
import editorIdentitySource from './EditorIdentitySection.tsx?raw';
import { PokemonEditorPanel } from './PokemonEditorPanel';
import pokemonEditorSource from './PokemonEditorPanel.tsx?raw';
import type { TeamTabCtx } from './useTeamTabController';

const EMPTY_TYPE_CHART = {} as TypeChart;

const SPECIES_PIKACHU: PokemonSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 3,
  attributes: {
    strength: { min: 2, max: 4 },
    dexterity: { min: 2, max: 5 },
    vitality: { min: 2, max: 4 },
    special: { min: 2, max: 4 },
    insight: { min: 2, max: 4 },
  },
  abilities: ['static'],
  suggestedRank: 'rookie',
  evolutiveStage: 'Second',
  descriptionIt: 'Pokémon Topo Elettrico.',
  evolutionInfoIt: 'Evolve con Pietratuono',
  heightM: 0.4,
  weightKg: 6.0,
  learnset: [],
};

const SPECIES_RAICHU: PokemonSpecies = {
  ...SPECIES_PIKACHU,
  id: 'raichu',
  dexNumber: 26,
  name: 'Raichu',
  evolutionInfoIt: 'Stadio finale',
};

const ABILITY_STATIC: AbilityData = {
  id: 'static',
  name: 'Static',
  nameIt: 'Statico',
  effectIt: 'Può paralizzare chi colpisce a contatto.',
  descriptionIt: 'Può paralizzare chi colpisce a contatto.',
};

const MOVE_THUNDERBOLT: MoveData = {
  id: 'fulmine',
  name: 'Thunderbolt',
  nameIt: 'Fulmine',
  type: 'Electric',
  category: 'Special',
  power: 3,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['channel'],
  damageAttributes: ['special'],
  target: 'single',
  effectIt: 'Può paralizzare il bersaglio.',
};

const ITEM_LEFTOVERS: ItemData = {
  id: 'avanzi',
  nameIt: 'Avanzi',
  category: 'held',
  price: 2000,
  effectIt: 'Recupera 1 PS a fine round.',
  isHeldUsable: true,
};

const ITEM_MAGNET: ItemData = {
  id: 'calamita',
  nameIt: 'Calamita',
  category: 'held',
  price: 1500,
  effectIt: 'Potenzia le mosse di tipo Elettro.',
  isHeldUsable: true,
};

const ITEM_METAL_COAT: ItemData = {
  id: 'metalcoperta',
  nameIt: 'Metalcoperta',
  category: 'held',
  price: 1800,
  effectIt: 'Potenzia le mosse Acciaio.',
  isHeldUsable: true,
  tradeEvolutionItem: true,
};

const ITEM_THUNDER_STONE: ItemData = {
  id: 'pietratuono',
  nameIt: 'Pietratuono',
  category: 'evolution',
  price: 2500,
  effectIt: 'Fa evolvere alcuni Pokémon di tipo Elettro.',
};

const MOCK_DATA: GameData = {
  pokedex: [SPECIES_PIKACHU, SPECIES_RAICHU],
  speciesMap: {
    pikachu: SPECIES_PIKACHU,
    raichu: SPECIES_RAICHU,
  },
  moves: [MOVE_THUNDERBOLT],
  movesMap: {
    fulmine: MOVE_THUNDERBOLT,
  },
  abilities: [ABILITY_STATIC],
  abilitiesMap: {
    static: ABILITY_STATIC,
  },
  items: [ITEM_LEFTOVERS, ITEM_MAGNET, ITEM_METAL_COAT, ITEM_THUNDER_STONE],
  itemsMap: {
    avanzi: ITEM_LEFTOVERS,
    calamita: ITEM_MAGNET,
    metalcoperta: ITEM_METAL_COAT,
    pietratuono: ITEM_THUNDER_STONE,
  },
  typeChart: EMPTY_TYPE_CHART,
};

const MOCK_EN_OVERLAY = {
  species: {
    pikachu: {
      name: 'Pikachu',
      evolutionInfo: 'Evolves with Thunder Stone',
    },
    raichu: {
      name: 'Raichu',
      evolutionInfo: 'Final stage',
    },
  },
  moves: {
    fulmine: {
      name: 'Thunderbolt',
      effect: 'May paralyze the target.',
    },
  },
  abilities: {
    static: {
      name: 'Static',
      effect: 'May paralyze foes on contact.',
    },
  },
  items: {
    avanzi: {
      name: 'Leftovers',
      effect: 'Restores 1 HP at the end of each round.',
    },
    calamita: {
      name: 'Magnet',
      effect: 'Boosts Electric-type moves.',
    },
    metalcoperta: {
      name: 'Metal Coat',
      effect: 'Boosts Steel-type moves.',
    },
    pietratuono: {
      name: 'Thunder Stone',
      effect: 'Evolves certain Electric-type Pokémon.',
    },
  },
};

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'pikachu',
    nickname: 'Sparky',
    rank: 'starter',
    nature: 'Allegra',
    abilityId: 'static',
    happiness: 3,
    loyalty: 4,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: {
      tough: 1,
      cool: 2,
      beauty: 1,
      cute: 2,
      clever: 1,
    },
    skills: {
      brawl: 1,
      evasion: 1,
    },
    knownMoveIds: ['fulmine'],
    currentHp: 5,
    currentWill: 4,
    statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    trainingPoints: 6,
    canGigamax: true,
    heldItem: 'avanzi',
    ...overrides,
  };
}

function makeEditorCtx(overrides: Partial<TeamTabCtx> = {}): TeamTabCtx {
  const pokemon = overrides.selectedPokemon ?? makePokemon();
  const trainer = overrides.normalizedTrainer ?? {
    ...normalizeTrainer({}),
    rank: 'starter' as const,
    inventory: {
      avanzi: 2,
      calamita: 1,
      metalcoperta: 1,
      pietratuono: 1,
    },
  };
  const derived =
    overrides.derived ??
    calculateDerivedStats(pokemon, SPECIES_PIKACHU, 'videogame', MOCK_DATA.itemsMap);
  const spending = overrides.spending ?? {
    spentAttributePoints: 0,
    attributeBudget: 2,
    spentSocialPoints: 0,
    socialBudget: 2,
    spentSkillPoints: 2,
    skillBudget: 5,
    skillLimit: 1,
  };

  return {
    derived,
    editAccordions: {
      identity: true,
      stats: false,
      moves: false,
      progression: false,
    },
    effectiveMasterRankCeilingOverride: false,
    effectiveSubTab: 'squadra',
    evolveBusy: false,
    handleDeleteSelectedPokemon: vi.fn(),
    handleDepositToBox: vi.fn(),
    handleInflictStatus: vi.fn(),
    handleOneClickStoneEvolve: vi.fn(),
    handleOpenEvolveModal: vi.fn(),
    handleOpenMovesModal: vi.fn(),
    handleRankUp: vi.fn(),
    handleRetrain: vi.fn(),
    isArenaIdleForLivePlayer: false,
    isDeleteArmed: false,
    isDisobedient: true,
    isEditMode: true,
    isLive: false,
    isMasterControl: true,
    isSelectedInArena: false,
    nextRankConfig: RANK_CONFIGS.rookie,
    normalizedTrainer: trainer,
    pcBoxBusy: false,
    progressionNotice: 'Notice',
    rankUpBanner: {
      previousRank: 'starter',
      newRank: 'rookie',
      gainedAttributePoints: 2,
      gainedSocialPoints: 2,
      gainedSkillPoints: 2,
      newSkillLimit: 2,
      newlyUnlockedMoveIds: ['fulmine'],
    },
    roomPlayerId: 'player-1',
    selectedEvolutionReadiness: {
      isReady: true,
      summaryIt: 'Sparky è pronto ad evolversi (Pietratuono).',
      readyOptions: [
        {
          targetSpecies: SPECIES_RAICHU,
          isReady: true,
          requiredStoneItemId: 'pietratuono',
          reasonIt: 'Pietratuono disponibile',
        },
      ],
      allOptions: [],
    },
    selectedPokemon: pokemon,
    selectedSpecies: SPECIES_PIKACHU,
    sendPokemonToArenaAsAttacker: vi.fn(),
    setActiveTab: vi.fn(),
    setMasterRankCeilingOverride: vi.fn(),
    setProgressionNotice: vi.fn(),
    setRankUpBanner: vi.fn(),
    setRoomAttacker: vi.fn(),
    setSpendTpOnRankUp: vi.fn(),
    setStatusToAdd: vi.fn(),
    spendTpOnRankUp: true,
    spending,
    statusFeedback: null,
    statusToAdd: 'burn1',
    team: [pokemon],
    toggleEditAccordion: vi.fn(),
    trainer,
    uiRole: 'master',
    updatePokemon: vi.fn(),
    updateTrainer: vi.fn(),
    wouldExceedTrainerRank: true,
    ...overrides,
  } as unknown as TeamTabCtx;
}

// ---------------------------------------------------------------------------
// Minimal DOM harness for interactive held-item search & sort verification
// ---------------------------------------------------------------------------

class MiniNode {
  nodeType: number;
  nodeName: string;
  nodeValue: string | null = null;
  parentNode: MiniNode | null = null;
  childNodes: MiniNode[] = [];
  ownerDocument: MiniDoc | null;
  listeners = new Map<string, Set<(event: MiniEvent) => void>>();

  constructor(nodeType: number, nodeName: string, ownerDocument: MiniDoc | null) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.ownerDocument = ownerDocument;
  }

  addEventListener(type: string, handler: (event: MiniEvent) => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(handler);
  }

  removeEventListener(type: string, handler: (event: MiniEvent) => void): void {
    this.listeners.get(type)?.delete(handler);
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

  appendChild<T extends MiniNode>(child: T): T {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  insertBefore<T extends MiniNode>(child: T, ref: MiniNode | null): T {
    if (!ref) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    const idx = this.childNodes.indexOf(ref);
    if (idx < 0) return this.appendChild(child);
    child.parentNode = this;
    this.childNodes.splice(idx, 0, child);
    return child;
  }

  removeChild<T extends MiniNode>(child: T): T {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }
}

class MiniElement extends MiniNode {
  tagName: string;
  namespaceURI = 'http://www.w3.org/1999/xhtml';
  attributes = new Map<string, string>();
  style: Record<string, string> = {};
  private _value = '';
  private _checked = false;
  type = '';
  disabled = false;
  options: MiniElement[] = [];

  constructor(tagName: string, ownerDocument: MiniDoc) {
    super(1, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
  }

  get id(): string {
    return this.attributes.get('id') ?? '';
  }

  set id(val: string) {
    this.attributes.set('id', String(val));
  }

  get className(): string {
    return this.attributes.get('class') ?? '';
  }

  set className(val: string) {
    this.attributes.set('class', String(val));
  }

  get value(): string {
    return this._value;
  }

  set value(val: string) {
    this._value = String(val ?? '');
  }

  get checked(): boolean {
    return this._checked;
  }

  set checked(val: boolean) {
    this._checked = Boolean(val);
  }

  setAttribute(name: string, val: string): void {
    const s = String(val);
    this.attributes.set(name, s);
    if (name === 'type') this.type = s;
    if (name === 'disabled') this.disabled = true;
  }

  setAttributeNS(_ns: string | null, name: string, val: string): void {
    this.setAttribute(name, val);
  }

  removeAttribute(name: string): void {
    this.attributes.delete(name);
    if (name === 'disabled') this.disabled = false;
  }

  getAttribute(name: string): string | null {
    return this.attributes.get(name) ?? null;
  }

  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }

  dispatchEvent(event: MiniEvent): boolean {
    event.target = this;
    const chain: MiniNode[] = [this];
    let parent = this.parentNode;
    while (parent) {
      chain.push(parent);
      parent = parent.parentNode;
    }
    for (const cur of chain) {
      if (cur instanceof MiniElement) {
        event.currentTarget = cur;
        const handlers = cur.listeners.get(event.type);
        if (handlers) {
          for (const h of [...handlers]) h(event);
        }
      }
      if (!event.bubbles) break;
    }
    return !event.defaultPrevented;
  }

  focus(): void {
    if (this.ownerDocument) this.ownerDocument.activeElement = this;
  }

  queryAll(predicate: (el: MiniElement) => boolean): MiniElement[] {
    const out: MiniElement[] = [];
    const walk = (node: MiniNode) => {
      if (node instanceof MiniElement) {
        if (predicate(node)) out.push(node);
      }
      for (const c of node.childNodes) walk(c);
    };
    walk(this);
    return out;
  }
}

class MiniEvent {
  type: string;
  bubbles: boolean;
  cancelable: boolean;
  defaultPrevented = false;
  target: MiniElement | null = null;
  currentTarget: MiniElement | null = null;

  constructor(type: string, init?: { bubbles?: boolean; cancelable?: boolean }) {
    this.type = type;
    this.bubbles = init?.bubbles ?? true;
    this.cancelable = init?.cancelable ?? true;
  }

  preventDefault(): void {
    this.defaultPrevented = true;
  }

  stopPropagation(): void {
    this.bubbles = false;
  }
}

class MiniDoc extends MiniNode {
  defaultView: unknown = null;
  documentElement: MiniElement;
  body: MiniElement;
  activeElement: MiniElement | null = null;

  constructor() {
    super(9, '#document', null);
    this.documentElement = new MiniElement('html', this);
    this.body = new MiniElement('body', this);
    this.documentElement.appendChild(this.body);
    this.appendChild(this.documentElement);
  }

  createElement(tag: string): MiniElement {
    return new MiniElement(tag, this);
  }

  createElementNS(_ns: string, tag: string): MiniElement {
    return new MiniElement(tag, this);
  }

  createTextNode(text: string): MiniNode {
    const n = new MiniNode(3, '#text', this);
    n.nodeValue = String(text);
    return n;
  }
}

function setInputValueAndDispatch(input: MiniElement, nextValue: string): void {
  const reactPropsKey = Object.keys(input).find((k) =>
    k.startsWith('__reactProps$'),
  );
  input.value = nextValue;
  if (reactPropsKey) {
    const props = (input as unknown as Record<string, Record<string, unknown>>)[
      reactPropsKey
    ];
    const onChange = props?.onChange as
      | ((e: { target: MiniElement; currentTarget: MiniElement }) => void)
      | undefined;
    if (onChange) {
      onChange({ target: input, currentTarget: input });
      return;
    }
  }
  input.dispatchEvent(new MiniEvent('input', { bubbles: true }));
}

function toggleCheckbox(checkbox: MiniElement, checked: boolean): void {
  const reactPropsKey = Object.keys(checkbox).find((k) =>
    k.startsWith('__reactProps$'),
  );
  checkbox.checked = checked;
  if (reactPropsKey) {
    const props = (
      checkbox as unknown as Record<string, Record<string, unknown>>
    )[reactPropsKey];
    const onChange = props?.onChange as
      | ((e: { target: MiniElement; currentTarget: MiniElement }) => void)
      | undefined;
    if (onChange) {
      onChange({ target: checkbox, currentTarget: checkbox });
      return;
    }
  }
  checkbox.dispatchEvent(new MiniEvent('click', { bubbles: true }));
}

describe('PokemonEditorPanel & EditorIdentitySection i18n (PR 1/3)', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests(MOCK_EN_OVERLAY);
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    vi.unstubAllGlobals();
  });

  it('renders PokemonEditorPanel in Italian preserving exact legacy copy and canonical nature keys', () => {
    setLanguage('it');
    const html = renderToStaticMarkup(
      createElement(PokemonEditorPanel, {
        ctx: makeEditorCtx(),
        data: MOCK_DATA,
      }),
    );

    expect(html).toContain('aria-label="Scheda di Sparky"');
    expect(html).toContain('Scheda Pokémon — Sparky');
    expect(html).toContain(
      'Passaggio di Rango completato: Iniziale → Principiante!',
    );
    expect(html).toContain('Nuove mosse disponibili: Fulmine.');
    expect(html).toContain('Scegli Nuove Mosse');
    expect(html).toContain('Soprannome (Pikachu #025)');
    expect(html).toContain('Abilità');
    expect(html).toContain('Statico');
    expect(html).toContain('Natura');
    expect(html).toContain('<option value="Allegra" selected="">Allegra</option>');
    expect(html).toContain('title="Fattore Gigamax attivo"');
    expect(html).toContain('Pronto ad evolversi');
    expect(html).toContain('Oltre Rango Allenatore (Iniziale)');
    expect(html).toContain('Override Master');
    expect(html).toContain('Sali a Principiante');
    expect(html).toContain('>Evolvi<');
    expect(html).toContain('Riallena (');
    expect(html).toContain('Invia in Arena');
    expect(html).toContain('Deposita nel Box');
    expect(html).toContain('Usa Pietratuono → Evolvi in Raichu');
    expect(html).toContain('Apri Evoluzione');
    expect(html).toContain('Disobbedienza (pag. 29):');
  });

  it('renders PokemonEditorPanel in English while keeping canonical Italian nature option values', () => {
    setLanguage('en');
    const html = renderToStaticMarkup(
      createElement(PokemonEditorPanel, {
        ctx: makeEditorCtx(),
        data: MOCK_DATA,
      }),
    );

    expect(html).toContain('aria-label="Sheet for Sparky"');
    expect(html).toContain('Pokémon Sheet — Sparky');
    expect(html).toContain('Rank Up complete: Starter → Rookie!');
    expect(html).toContain('New moves available: Thunderbolt.');
    expect(html).toContain('Choose New Moves');
    expect(html).toContain('aria-label="Close Rank Up notice"');
    expect(html).toContain('Nickname (Pikachu #025)');
    expect(html).toContain('>Ability<');
    expect(html).toContain('>Static<');
    expect(html).toContain('>Nature<');
    // Canonical Italian nature value preserved while displaying English label
    expect(html).toContain('<option value="Allegra" selected="">Jolly</option>');
    expect(html).toContain('title="Gigantamax Factor active"');
    expect(html).toContain('Ready to evolve');
    expect(html).toContain('Exceeds Trainer Rank (Starter)');
    expect(html).toContain('Master Override');
    expect(html).toContain('Rank Up to Rookie');
    expect(html).toContain('>Evolve<');
    expect(html).toContain('Retrain (');
    expect(html).toContain('Send to Arena');
    expect(html).toContain('Deposit to Box');
    expect(html).toContain('Use Thunder Stone → Evolve into Raichu');
    expect(html).toContain('Sparky can evolve using Thunder Stone!');
    expect(html).not.toContain('Sparky è pronto ad evolversi');
    expect(html).not.toContain('lang="it"');
    expect(html).toContain('Open Evolution');
    expect(html).toContain('Disobedience (p. 29):');
    expect(html).toContain('aria-label="Close progression notice"');
  });

  it('localizes the evolution readiness banner in English across all EvolutionTriggerKind variants', () => {
    setLanguage('en');

    const cases: Array<{
      name: string;
      pokemonOverrides?: Partial<PokemonInstance>;
      readiness: Record<string, unknown>;
      expectedText: string;
    }> = [
      {
        name: 'rank-or-tp (TP met)',
        pokemonOverrides: { trainingPoints: 30 },
        readiness: {
          isReady: true,
          triggerKind: 'rank-or-tp',
          requiredTp: 30,
          requiredRank: null,
          requiredStoneItemId: null,
          requiredHappiness: null,
          requiredLoyalty: null,
          readyOptions: [],
          allOptions: [],
          summaryIt: 'Sparky è pronto ad evolversi (PA sufficienti).',
        },
        expectedText: 'Sparky is ready to evolve (enough TP: 30/30 TP).',
      },
      {
        name: 'rank-or-tp (Rank met)',
        pokemonOverrides: { trainingPoints: 0, rank: 'rookie' },
        readiness: {
          isReady: true,
          triggerKind: 'rank-or-tp',
          requiredTp: 30,
          requiredRank: 'rookie',
          requiredStoneItemId: null,
          requiredHappiness: null,
          requiredLoyalty: null,
          readyOptions: [],
          allOptions: [],
          summaryIt: 'Sparky è pronto ad evolversi (Rango raggiunto).',
        },
        expectedText:
          'Sparky is ready to evolve (Rank reached: Rookie ≥ Rookie).',
      },
      {
        name: 'happiness',
        pokemonOverrides: { happiness: 4 },
        readiness: {
          isReady: true,
          triggerKind: 'happiness',
          requiredTp: 0,
          requiredRank: null,
          requiredStoneItemId: null,
          requiredHappiness: 4,
          requiredLoyalty: null,
          readyOptions: [],
          allOptions: [],
          summaryIt: 'Sparky è pronto ad evolversi per Felicità (4/4)!',
        },
        expectedText: 'Sparky is ready to evolve through Happiness (4/4)!',
      },
      {
        name: 'loyalty',
        pokemonOverrides: { loyalty: 5 },
        readiness: {
          isReady: true,
          triggerKind: 'loyalty',
          requiredTp: 0,
          requiredRank: null,
          requiredStoneItemId: null,
          requiredHappiness: null,
          requiredLoyalty: 4,
          readyOptions: [],
          allOptions: [],
          summaryIt: 'Sparky è pronto ad evolversi per Lealtà (5/4)!',
        },
        expectedText: 'Sparky is ready to evolve through Loyalty (5/4)!',
      },
      {
        name: 'trade',
        readiness: {
          isReady: true,
          triggerKind: 'trade',
          requiredTp: 0,
          requiredRank: null,
          requiredStoneItemId: null,
          requiredHappiness: null,
          requiredLoyalty: null,
          readyOptions: [],
          allOptions: [],
          summaryIt: 'Richiede uno Scambio.',
        },
        expectedText: 'Sparky is ready to evolve via Trade.',
      },
      {
        name: 'special (Beauty)',
        pokemonOverrides: {
          socialAttributes: {
            tough: 1,
            cool: 2,
            beauty: 5,
            cute: 2,
            clever: 1,
          },
        },
        readiness: {
          isReady: true,
          triggerKind: 'special',
          requiredTp: 0,
          requiredRank: null,
          requiredStoneItemId: null,
          requiredHappiness: null,
          requiredLoyalty: null,
          readyOptions: [
            {
              targetSpecies: { ...SPECIES_RAICHU, id: 'milotic', name: 'Milotic' },
              triggerKind: 'special',
              isReady: true,
              requiredStoneItemId: null,
              reasonIt: 'Bellezza sufficiente (5/5).',
            },
          ],
          allOptions: [],
          summaryIt: 'Sparky è pronto ad evolversi per Bellezza (5/5)!',
        },
        expectedText: 'Sparky is ready to evolve through Beauty (5/5)!',
      },
    ];

    for (const tc of cases) {
      const html = renderToStaticMarkup(
        createElement(PokemonEditorPanel, {
          ctx: makeEditorCtx({
            selectedPokemon: makePokemon(tc.pokemonOverrides),
            selectedEvolutionReadiness:
              tc.readiness as unknown as TeamTabCtx['selectedEvolutionReadiness'],
          }),
          data: MOCK_DATA,
        }),
      );
      expect(html, tc.name).toContain(tc.expectedText);
      expect(html, tc.name).not.toContain('lang="it"');
    }
  });

  it('renders EditorIdentitySection in English with localized ability, held item, evolution info, statuses, and combat stats', () => {
    setLanguage('en');
    const pokemon = makePokemon({
      currentHp: 2,
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const ctx = makeEditorCtx({ selectedPokemon: pokemon });
    const html = renderToStaticMarkup(
      createElement(EditorIdentitySection, {
        ctx,
        data: MOCK_DATA,
        selectedPokemon: pokemon,
        selectedSpecies: SPECIES_PIKACHU,
        derived: ctx.derived!,
      }),
    );

    expect(html).toContain('1. Identity, HP/Will, Nature &amp; Held Item');
    expect(html).toContain('Ability Effect — Static');
    expect(html).toContain('May paralyze foes on contact.');
    expect(html).toContain('Held Item');
    expect(html).toContain('Leftovers');
    expect(html).toContain('Restores 1 HP at the end of each round.');
    expect(html).toContain('Search items in Bag...');
    expect(html).toContain('Metal Coat (Trade)');
    expect(html).toContain('Pokédex Data • Base HP 3');
    expect(html).toContain('Evolves with Thunder Stone');
    expect(html).toContain('Hit Points (HP)');
    expect(html).toContain('Heal 100%');
    expect(html).toContain('Half HP (-1 success)');
    expect(html).toContain('Will (WP)');
    expect(html).toContain('Training Points (TP)');
    expect(html).toContain('Happiness (0–5)');
    expect(html).toContain('Loyalty (0–5)');
    expect(html).toContain('Status Conditions');
    expect(html).toContain('Paralysis');
    expect(html).toContain('aria-label="Remove Paralysis"');
    expect(html).toContain('Burn 1');
    expect(html).toContain('>Apply<');
    expect(html).toContain('Base Initiative');
    expect(html).toContain('Sp. Defense');
    expect(html).toContain('Evasion Pool');
    expect(html).toContain('Clash Pool');
    expect(html).toContain('Move Limit');
  });

  it('filters held items by localized English name/effect and sorts with compareLocalizedText under Master Override', () => {
    setLanguage('en');
    const doc = new MiniDoc();
    const container = doc.createElement('div');
    doc.body.appendChild(container);
    const win = {
      document: doc,
      HTMLIFrameElement: class {},
      HTMLElement: MiniElement,
      Element: MiniElement,
      Node: MiniNode,
      Event: MiniEvent,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    doc.defaultView = win;
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('HTMLElement', MiniElement);
    vi.stubGlobal('HTMLIFrameElement', win.HTMLIFrameElement);
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

    const pokemon = makePokemon({ heldItem: undefined });
    // Own none in bag so Master Override catalog sorting applies across all 3 equippable items
    const trainer = {
      ...normalizeTrainer({}),
      inventory: {},
    };
    const ctx = makeEditorCtx({
      selectedPokemon: pokemon,
      normalizedTrainer: trainer,
      isMasterControl: true,
    });

    let root: Root | null = null;
    try {
      act(() => {
        root = createRoot(container as unknown as Element);
        root.render(
          createElement(EditorIdentitySection, {
            ctx,
            data: MOCK_DATA,
            selectedPokemon: pokemon,
            selectedSpecies: SPECIES_PIKACHU,
            derived: ctx.derived!,
          }),
        );
      });

      // Enable Master Override to list full catalog sorted in English
      const checkboxes = container.queryAll(
        (el) => el.tagName === 'INPUT' && el.type === 'checkbox',
      );
      expect(checkboxes.length).toBe(1);
      act(() => {
        toggleCheckbox(checkboxes[0], true);
      });

      // In English: Leftovers, Magnet, Metal Coat (alphabetical EN order)
      const catalogButtons = container.queryAll(
        (el) =>
          el.tagName === 'BUTTON' &&
          (el.textContent.includes('Leftovers') ||
            el.textContent.includes('Magnet') ||
            el.textContent.includes('Metal Coat')),
      );
      expect(catalogButtons.map((b) => b.textContent)).toEqual([
        'LeftoversCatalog',
        'MagnetCatalog',
        'Metal Coat (Trade)Catalog',
      ]);

      // Search by English effect text ("Electric-type") -> matches only Magnet
      const searchInput = container.queryAll(
        (el) => el.tagName === 'INPUT' && el.id === 'pkmn-held-item',
      )[0];
      expect(searchInput).toBeDefined();
      act(() => {
        setInputValueAndDispatch(searchInput, 'electric-type');
      });

      const afterEffectQuery = container.queryAll(
        (el) =>
          el.tagName === 'BUTTON' &&
          (el.textContent.includes('Leftovers') ||
            el.textContent.includes('Magnet') ||
            el.textContent.includes('Metal Coat')),
      );
      expect(afterEffectQuery.map((b) => b.textContent)).toEqual([
        'MagnetCatalog',
      ]);

      // Search by English name ("leftovers") -> matches only Leftovers
      act(() => {
        setInputValueAndDispatch(searchInput, 'leftovers');
      });
      const afterNameQuery = container.queryAll(
        (el) =>
          el.tagName === 'BUTTON' &&
          (el.textContent.includes('Leftovers') ||
            el.textContent.includes('Magnet') ||
            el.textContent.includes('Metal Coat')),
      );
      expect(afterNameQuery.map((b) => b.textContent)).toEqual([
        'LeftoversCatalog',
      ]);
    } finally {
      if (root) {
        act(() => {
          root!.unmount();
        });
      }
    }
  });

  it('enforces source-level i18n contracts on PokemonEditorPanel.tsx and EditorIdentitySection.tsx', () => {
    expect(pokemonEditorSource).toContain('useI18n');
    expect(pokemonEditorSource).not.toContain('RANK_CONFIGS');
    expect(pokemonEditorSource).not.toMatch(/\bnameIt\b/);

    expect(editorIdentitySource).toContain('useI18n');
    expect(editorIdentitySource).toContain('compareLocalizedText');
    expect(editorIdentitySource).toContain('getLocalizedStatusLabel');
    expect(editorIdentitySource).not.toContain('STATUS_LABELS_IT');
    expect(editorIdentitySource).not.toMatch(/localeCompare\([^)]*['"]it['"]/);
    expect(editorIdentitySource).not.toMatch(
      /\.(?:nameIt|effectIt|evolutionInfoIt)\b/,
    );
  });
});
