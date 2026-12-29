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

vi.mock('../../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useGameStore')>();
  const bound = Object.assign(
    <T,>(
      selector?: (state: ReturnType<typeof actual.useGameStore.getState>) => T,
    ) => {
      const state = actual.useGameStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useGameStore,
  );
  return { ...actual, useGameStore: bound };
});

vi.mock('../../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../store/useRoomStore')>();
  const bound = Object.assign(
    <T,>(
      selector?: (state: ReturnType<typeof actual.useRoomStore.getState>) => T,
    ) => {
      const state = actual.useRoomStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useRoomStore,
  );
  return { ...actual, useRoomStore: bound };
});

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
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type {
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';
import { TeamTab } from '../TeamTab';
import teamTabSource from '../TeamTab.tsx?raw';
import {
  ATTR_SHORT_IT,
  PHYSICAL_ATTRS,
  SKILL_GROUPS,
  SKILL_SHORT_IT,
  SOCIAL_ATTRS,
  getLocalizedPhysicalAttrs,
  getLocalizedSkillGroups,
  getLocalizedSocialAttrs,
  getLocalizedTeamAttributeLabel,
  getLocalizedTeamAttributeLabels,
  getLocalizedTeamSkillLabel,
  getLocalizedTeamSkillLabels,
  resolveTargetEvolutionItemStatus,
} from './helpers';
import helpersSource from './helpers.ts?raw';
import {
  useTeamTabController,
  type TeamTabCtx,
} from './useTeamTabController';
import controllerSource from './useTeamTabController.ts?raw';

const SPECIES_EEVEE: PokemonSpecies = {
  id: 'eevee',
  dexNumber: 133,
  name: 'Eevee',
  types: ['Normal'],
  baseHp: 4,
  attributes: {
    strength: { min: 2, max: 4 },
    dexterity: { min: 2, max: 4 },
    vitality: { min: 2, max: 4 },
    special: { min: 2, max: 4 },
    insight: { min: 2, max: 4 },
  },
  abilities: ['run-away'],
  suggestedRank: 'starter',
  evolutiveStage: 'First',
  descriptionIt: 'Pokémon Evoluzione.',
  evolutionInfoIt: 'Evolve con Pietraidrica, Pietratuono o Pietrafocaia',
  heightM: 0.3,
  weightKg: 6.5,
  learnset: [],
};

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

const ITEM_WATER_STONE: ItemData = {
  id: 'pietraidrica',
  nameIt: 'Pietraidrica',
  category: 'evolution',
  price: 2500,
  effectIt: 'Fa evolvere alcuni Pokémon di tipo Acqua.',
};

const MOVE_TACKLE: MoveData = {
  id: 'azione',
  name: 'Tackle',
  nameIt: 'Azione',
  type: 'Normal',
  category: 'Physical',
  power: 2,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['brawl'],
  damageAttributes: ['strength'],
  target: 'single',
  effectIt: 'Un attacco fisico di base.',
};

const MOCK_TYPE_CHART: TypeChart = {
  Water: {
    nameIt: 'Acqua',
    weaknesses: [],
    resistances: [],
    immunities: [],
  },
  Bug: {
    nameIt: 'Coleottero',
    weaknesses: [],
    resistances: [],
    immunities: [],
  },
  Fire: {
    nameIt: 'Fuoco',
    weaknesses: [],
    resistances: [],
    immunities: [],
  },
  Fight: {
    nameIt: 'Lotta',
    weaknesses: [],
    resistances: [],
    immunities: [],
  },
} as unknown as TypeChart;

const MOCK_DATA: GameData = {
  pokedex: [SPECIES_EEVEE, SPECIES_PIKACHU],
  speciesMap: {
    eevee: SPECIES_EEVEE,
    pikachu: SPECIES_PIKACHU,
  },
  moves: [MOVE_TACKLE],
  movesMap: {
    azione: MOVE_TACKLE,
  },
  abilities: [],
  abilitiesMap: {},
  items: [ITEM_WATER_STONE],
  itemsMap: {
    pietraidrica: ITEM_WATER_STONE,
  },
  typeChart: MOCK_TYPE_CHART,
};

const MOCK_EN_OVERLAY = {
  species: {
    eevee: { name: 'Eevee' },
    pikachu: { name: 'Pikachu' },
  },
  moves: {
    azione: { name: 'Tackle' },
  },
  abilities: {},
  items: {
    pietraidrica: { name: 'Water Stone' },
  },
};

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'eevee',
    nickname: 'Vee',
    rank: 'starter',
    attributes: {
      strength: 2,
      dexterity: 2,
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
      channel: 0,
      clash: 0,
      evasion: 1,
      alert: 0,
      athletic: 0,
      nature: 0,
      stealth: 0,
      charm: 0,
      etiquette: 0,
      intimidate: 0,
      perform: 0,
    },
    currentHp: 6,
    currentWill: 4,
    trainingPoints: 10,
    happiness: 3,
    loyalty: 3,
    nature: 'Docile',
    abilityId: 'run-away',
    knownMoveIds: ['azione'],
    statuses: [],
    ...overrides,
  };
}

const initialGameState = useGameStore.getState();

function mountController(data: GameData) {
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const prevAct = (globalThis as Record<string, unknown>)
    .IS_REACT_ACT_ENVIRONMENT;

  class MinimalNode {
    nodeType = 1;
    parentNode: MinimalNode | null = null;
    childNodes: MinimalNode[] = [];
    ownerDocument: unknown = null;
    appendChild(child: MinimalNode) {
      child.parentNode = this;
      this.childNodes.push(child);
      return child;
    }
    removeChild(child: MinimalNode) {
      const idx = this.childNodes.indexOf(child);
      if (idx >= 0) this.childNodes.splice(idx, 1);
      child.parentNode = null;
      return child;
    }
    insertBefore(child: MinimalNode, before: MinimalNode | null) {
      child.parentNode = this;
      const idx = before ? this.childNodes.indexOf(before) : -1;
      if (idx >= 0) this.childNodes.splice(idx, 0, child);
      else this.childNodes.push(child);
      return child;
    }
  }

  class MinimalElement extends MinimalNode {
    tagName: string;
    nodeName: string;
    namespaceURI = 'http://www.w3.org/1999/xhtml';
    style: Record<string, string> = {};
    attributes: Record<string, string> = {};
    lang = '';
    constructor(tag: string) {
      super();
      this.tagName = tag.toUpperCase();
      this.nodeName = this.tagName;
    }
    setAttribute(k: string, v: string) {
      this.attributes[k] = String(v);
    }
    removeAttribute(k: string) {
      delete this.attributes[k];
    }
    addEventListener() {}
    removeEventListener() {}
  }

  const doc: Record<string, unknown> = {
    nodeType: 9,
    documentElement: new MinimalElement('html'),
    body: new MinimalElement('body'),
    createElement(tag: string) {
      const el = new MinimalElement(tag);
      el.ownerDocument = doc;
      return el;
    },
    createTextNode(text: string) {
      const node = new MinimalNode();
      node.nodeType = 3;
      (node as unknown as { nodeValue: string }).nodeValue = text;
      node.ownerDocument = doc;
      return node;
    },
    addEventListener() {},
    removeEventListener() {},
  };

  const fakeWindow: Record<string, unknown> = {
    document: doc,
    requestAnimationFrame: (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    },
    cancelAnimationFrame: () => {},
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

  const container = (doc.createElement as (tag: string) => MinimalElement)(
    'div',
  );
  let latestCtx: TeamTabCtx | null = null;
  function Harness() {
    latestCtx = useTeamTabController(data);
    return null;
  }
  const root: Root = createRoot(container as unknown as Element);
  act(() => {
    root.render(createElement(Harness));
  });
  return {
    getCtx(): TeamTabCtx {
      if (!latestCtx) throw new Error('Controller not mounted');
      return latestCtx;
    },
    rerender() {
      act(() => {
        root.render(createElement(Harness));
      });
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
        (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT =
          prevAct;
      }
    },
  };
}

describe('Team tab shell, helpers, and controller i18n (PR 1/2)', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests(MOCK_EN_OVERLAY);
    useGameStore.setState(initialGameState, true);
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      playerId: 'player-1',
      roomDoc: null,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      errorMessage: null,
    });
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
  });

  describe('helpers.ts localized getters', () => {
    it('returns Italian and English attribute and skill labels via rulesLabels', () => {
      expect(getLocalizedPhysicalAttrs('it').map((a) => a.label)).toEqual([
        'Forza',
        'Destrezza',
        'Vitalità',
        'Speciale',
        'Percezione',
      ]);
      expect(getLocalizedPhysicalAttrs('en').map((a) => a.label)).toEqual([
        'Strength',
        'Dexterity',
        'Vitality',
        'Special',
        'Insight',
      ]);

      expect(getLocalizedSocialAttrs('en').map((a) => a.label)).toEqual([
        'Tough',
        'Cool',
        'Beauty',
        'Cute',
        'Clever',
      ]);

      const enGroups = getLocalizedSkillGroups('en');
      expect(enGroups.map((g) => g.title)).toEqual([
        'Combat',
        'Survival',
        'Social',
      ]);
      expect(enGroups[0]?.items.map((i) => i.label)).toEqual([
        'Brawl',
        'Channel',
        'Clash',
        'Evasion',
      ]);

      expect(getLocalizedTeamAttributeLabel('will', 'en')).toBe('Will');
      expect(getLocalizedTeamAttributeLabel('will', 'it')).toBe('Volontà');
      expect(getLocalizedTeamSkillLabel('charm', 'en')).toBe('Allure');
      expect(getLocalizedTeamSkillLabel('charm', 'it')).toBe('Fascino');

      expect(getLocalizedTeamAttributeLabels('en').strength).toBe('Strength');
      expect(getLocalizedTeamSkillLabels('en').stealth).toBe('Stealth');

      // Backward-compatible Italian exports remain intact for untouched sub-tabs
      expect(PHYSICAL_ATTRS).toEqual(getLocalizedPhysicalAttrs('it'));
      expect(SOCIAL_ATTRS).toEqual(getLocalizedSocialAttrs('it'));
      expect(SKILL_GROUPS).toEqual(getLocalizedSkillGroups('it'));
      expect(ATTR_SHORT_IT).toEqual(getLocalizedTeamAttributeLabels('it'));
      expect(SKILL_SHORT_IT).toEqual(getLocalizedTeamSkillLabels('it'));
    });

    it('localizes resolveTargetEvolutionItemStatus missing-item warning in IT and EN', () => {
      const eevee = makePokemon({ nickname: 'Vee', speciesId: 'eevee' });

      const itStatus = resolveTargetEvolutionItemStatus(
        eevee,
        SPECIES_EEVEE,
        'vaporeon',
        {},
        MOCK_DATA.itemsMap,
        'it',
      );
      expect(itStatus.warning).toContain('Pietraidrica non trovato su Vee');

      const enStatus = resolveTargetEvolutionItemStatus(
        eevee,
        SPECIES_EEVEE,
        'vaporeon',
        {},
        MOCK_DATA.itemsMap,
        'en',
      );
      expect(enStatus.warning).toContain(
        'Water Stone not found on Vee or in your Bag',
      );
    });
  });

  describe('TeamTab.tsx shell rendering', () => {
    it('renders headings, Pokémon Center controls, indicators, and sub-tabs in English and Italian', () => {
      const injuredMon = makePokemon({
        instanceId: 'pkmn-injured',
        statuses: [
          { id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 },
        ],
      });
      useGameStore.setState({
        team: [injuredMon],
        box: [makePokemon({ instanceId: 'pkmn-box', nickname: 'Boxy' })],
        trainer: {
          ...useGameStore.getState().trainer,
          eggs: [
            {
              id: 'egg-1',
              label: 'Mystery Egg',
              totalDays: 5,
              daysRemaining: 0,
              createdAt: 1000,
            },
          ],
        },
      });

      setLanguage('en');
      const enHtml = renderToStaticMarkup(
        createElement(TeamTab, { data: MOCK_DATA }),
      );
      expect(enHtml).toContain('Team &amp; Pokémon Sheets');
      expect(enHtml).toContain(
        'Manage your team (max 6), distribute points within species limits, and Rank Up in one click.',
      );
      expect(enHtml).toContain('Pokémon Center');
      expect(enHtml).toContain('Add from Pokédex (1/6)');
      expect(enHtml).toContain('1 injured Pokémon — Open Medicine Check');
      expect(enHtml).toContain('1 Egg ready!');
      expect(enHtml).toContain('PC Box');
      expect(enHtml).toContain('Eggs &amp; Daycare');
      expect(enHtml).toContain('1 ready');
      expect(enHtml).toContain('aria-label="Pokémon Team sections"');
      // All four team sub-tabs are migrated: no lang="it" fallback wrapper on root or sub-tabs
      // (only the unlocalized ManageMovesModal and EvolutionModal <dialog>s emit lang="it" in EN)
      const withoutPreloads = enHtml.replace(/^(?:<link\b[^>]*\/?>)+/i, '');
      expect(withoutPreloads.startsWith('<div class=')).toBe(true);
      const withoutUnlocalizedDialogs = enHtml.replace(
        /<dialog\b[^>]*\blang="it"[^>]*>[\s\S]*?<\/dialog>/g,
        '',
      );
      expect(withoutUnlocalizedDialogs).not.toContain('lang="it"');

      setLanguage('it');
      const itHtml = renderToStaticMarkup(
        createElement(TeamTab, { data: MOCK_DATA }),
      );
      expect(itHtml).toContain('Squadra &amp; Schede Pokémon');
      expect(itHtml).toContain('Centro Pokémon');
      expect(itHtml).toContain('Aggiungi dal Pokédex (1/6)');
      expect(itHtml).toContain('1 Pokémon ferito — Apri Prova Medicina');
      expect(itHtml).toContain('1 Uovo pronto!');
      expect(itHtml).toContain('Box PC');
      expect(itHtml).toContain('Uova &amp; Pensione');
      expect(itHtml).not.toContain('lang="it"');
    });
  });

  describe('useTeamTabController.ts localization', () => {
    it('sorts moveTypeOptions using locale-aware compareLocalizedText in IT vs EN', () => {
      setLanguage('it');
      const harness = mountController(MOCK_DATA);
      try {
        // IT labels: Acqua (Water), Coleottero (Bug), Fuoco (Fire), Lotta (Fight)
        expect(harness.getCtx().moveTypeOptions).toEqual([
          'Water',
          'Bug',
          'Fire',
          'Fight',
        ]);

        act(() => {
          setLanguage('en');
        });
        // EN labels: Bug, Fighting, Fire, Water
        expect(harness.getCtx().moveTypeOptions).toEqual([
          'Bug',
          'Fight',
          'Fire',
          'Water',
        ]);
      } finally {
        harness.unmount();
      }
    });

    it('emits localized status feedback with getLocalizedStatusLabel in IT and EN', () => {
      const eevee = makePokemon({
        instanceId: 'pkmn-1',
        speciesId: 'eevee',
        nickname: 'Vee',
      });
      useGameStore.setState({
        team: [eevee],
        selectedTeamId: 'pkmn-1',
      });

      setLanguage('en');
      const harness = mountController(MOCK_DATA);
      try {
        act(() => {
          harness.getCtx().handleApplyStatus('paralysis');
        });
        expect(harness.getCtx().statusFeedback).toBe('Applied Paralysis.');

        act(() => {
          setLanguage('it');
        });
        act(() => {
          harness.getCtx().handleApplyStatus('burn1', { masterOverride: true });
        });
        expect(harness.getCtx().statusFeedback).toBe(
          'Applicato Bruciatura 1° (Override Master) (−1 PS immediati).',
        );
      } finally {
        harness.unmount();
      }
    });

    it('emits localized Pokémon Center and PC Box feedback in English', async () => {
      const mon1 = makePokemon({
        instanceId: 'pkmn-1',
        nickname: 'Vee',
        currentHp: 2,
      });
      const mon2 = makePokemon({
        instanceId: 'pkmn-2',
        speciesId: 'pikachu',
        nickname: 'Pika',
      });
      useGameStore.setState({
        team: [mon1, mon2],
        selectedTeamId: 'pkmn-1',
      });

      setLanguage('en');
      const harness = mountController(MOCK_DATA);
      try {
        await act(async () => {
          await harness.getCtx().handlePokemonCenterHeal();
        });
        expect(harness.getCtx().centerNotice?.ok).toBe(true);
        expect(harness.getCtx().centerNotice?.text).toContain(
          'Pokémon Center:',
        );
        expect(harness.getCtx().centerNotice?.text).toContain(
          'healed to 100%',
        );

        await act(async () => {
          await harness.getCtx().handleDepositToBox('pkmn-2', 'Pika');
        });
        expect(harness.getCtx().pcBoxNotice).toEqual({
          scope: 'local',
          ok: true,
          text: 'Pika deposited to PC Box.',
        });
      } finally {
        harness.unmount();
      }
    });
  });

  describe('static source hygiene', () => {
    it('contains zero STATUS_LABELS_IT imports and zero hardcoded Italian localeCompare calls in PR 1 files', () => {
      expect(controllerSource).not.toContain('STATUS_LABELS_IT');
      expect(controllerSource).not.toMatch(/localeCompare\([^)]*['"]it['"]/);
      expect(controllerSource).toContain('useI18n');
      expect(controllerSource).toContain('getLocalizedStatusLabel');
      expect(controllerSource).toContain('getLocalizedTypeLabel');
      expect(controllerSource).toContain('compareLocalizedText');

      expect(teamTabSource).toContain('useI18n');
      expect(teamTabSource).not.toContain('Squadra &amp; Schede Pokémon');
      expect(teamTabSource).not.toContain('Centro Pokémon');

      expect(helpersSource).toContain('getLocalizedAttributeLabel');
      expect(helpersSource).toContain('getLocalizedSkillLabel');
      expect(helpersSource).toContain('getLocalizedItemName');
    });
  });
});
