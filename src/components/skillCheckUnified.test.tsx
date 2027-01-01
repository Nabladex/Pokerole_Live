import { act, createElement, type ReactNode } from 'react';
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

vi.mock('../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useGameStore')>();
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

vi.mock('../store/useRoomStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useRoomStore')>();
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

import {
  calculateTrainerDerivedStats,
  normalizeTrainer,
} from '../engine';
import type { GameData } from '../hooks/useGameData';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
} from '../i18n';
import { enMessages } from '../i18n/en';
import { buildFreshRoomDocument } from '../services/roomService';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  NpcTrainer,
  PokemonInstance,
  PokemonSpecies,
} from '../types';
import { SkillCheckDialog } from './SkillCheckDialog';
import {
  buildSkillCheckPokemonRoster,
  computeStandardPoolPreview,
  groupRosterPokemonOptions,
  rollCustomPoolSkillCheck,
} from './skillCheckHelpers';

function makePokemon(
  instanceId: string,
  nickname: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'zorua',
    nickname,
    rank: 'rookie',
    nature: 'Furba',
    abilityId: 'illusion',
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: {
      tough: 2,
      cool: 2,
      beauty: 2,
      cute: 2,
      clever: 3,
    },
    skills: {
      brawl: 1,
      channel: 1,
      clash: 1,
      evasion: 2,
      alert: 2,
      athletic: 1,
      nature: 1,
      stealth: 3,
      charm: 1,
      etiquette: 0,
      intimidate: 1,
      perform: 1,
    },
    currentHp: 5,
    lethalDamage: 0,
    currentWill: 3,
    knownMoveIds: [],
    statuses: [],
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    ...overrides,
  };
}

function makeSpecies(id = 'zorua', name = 'Zorua'): PokemonSpecies {
  return {
    id,
    dexNumber: 570,
    name,
    types: ['Dark'],
    baseHp: 3,
    attributes: {
      strength: { min: 1, max: 4 },
      dexterity: { min: 2, max: 5 },
      vitality: { min: 1, max: 4 },
      special: { min: 2, max: 5 },
      insight: { min: 1, max: 4 },
    },
    abilities: ['illusion'],
    learnset: [],
  } as unknown as PokemonSpecies;
}

function makeGameData(): GameData {
  const zorua = makeSpecies('zorua', 'Zorua');
  return {
    pokedex: [zorua],
    speciesMap: { zorua },
    moves: [],
    movesMap: {},
    abilities: [],
    abilitiesMap: {},
    items: [],
    itemsMap: {},
    typeChart: {} as GameData['typeChart'],
  };
}

class MinimalNode {
  nodeType: number;
  nodeName: string;
  ownerDocument: MinimalDocument | null;
  parentNode: MinimalNode | null = null;
  childNodes: MinimalNode[] = [];
  nodeValue: string | null = null;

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
    this.childNodes = [];
    if (val) {
      const txt = new MinimalNode(3, '#text', this.ownerDocument);
      txt.nodeValue = val;
      txt.parentNode = this;
      this.childNodes.push(txt);
    }
  }

  appendChild(child: MinimalNode): MinimalNode {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  insertBefore(child: MinimalNode, ref: MinimalNode | null): MinimalNode {
    if (!ref) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    const idx = this.childNodes.indexOf(ref);
    if (idx < 0) return this.appendChild(child);
    child.parentNode = this;
    this.childNodes.splice(idx, 0, child);
    return child;
  }

  removeChild(child: MinimalNode): MinimalNode {
    const idx = this.childNodes.indexOf(child);
    if (idx >= 0) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  addEventListener(): void {}
  removeEventListener(): void {}
}

class MinimalElement extends MinimalNode {
  tagName: string;
  style: Record<string, string> = {};
  attributesMap = new Map<string, string>();
  value = '';
  checked = false;
  disabled = false;
  open = false;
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

const initialGameState = useGameStore.getState();

describe('Unified skill-check rosters, Pool Nd6, and Secret Roll', () => {
  let dom: ReturnType<typeof createDomHarness> | null = null;

  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    setEnMessagesForTests(enMessages);
    setLanguage('it');
    useGameStore.setState(initialGameState, true);
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      playerId: 'host-1',
      roomDoc: null,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      errorMessage: null,
    });
  });

  afterEach(() => {
    dom?.unmount();
    dom = null;
    resetEnMessagesForTests();
    resetLanguageStoreForTests();
  });

  it('merges and deduplicates local team, wildRoster, and npcRoster by instanceId', () => {
    const teamPkmn = makePokemon('pk-team-1', 'Pikachu');
    const wildZorua = makePokemon('pk-wild-1', 'Zorua');
    const npcHoundoom = makePokemon('pk-npc-1', 'Houndoom');
    const duplicateActiveBattleNpc = makePokemon('pk-wild-1', 'Zorua (Dup)');

    const npcRoster: NpcTrainer[] = [
      {
        id: 'npc-rocket',
        name: 'Team Rocket',
        title: 'Recluta',
        rank: 'standard',
        team: [npcHoundoom, duplicateActiveBattleNpc],
      },
    ];

    const roster = buildSkillCheckPokemonRoster({
      isLive: false,
      isMasterOrLocal: true,
      roomPlayerId: 'local',
      localTeam: [teamPkmn],
      localWildRoster: [wildZorua],
      localNpcRoster: npcRoster,
      labels: { team: 'Squadra', wild: 'Selvatico', npcFallback: 'PNG' },
    });

    expect(roster.map((o) => o.pokemon.instanceId)).toEqual([
      'pk-team-1',
      'pk-wild-1',
      'pk-npc-1',
    ]);
    expect(roster.every((o) => o.isLocallyEditable)).toBe(true);

    const groups = groupRosterPokemonOptions(roster);
    expect(groups.map((g) => g.groupLabel)).toEqual([
      'Squadra',
      'Selvatico',
      'Team Rocket',
    ]);
  });

  it('merges live players, wildRoster, and npcRoster with deduplication and remote editability guard', () => {
    const doc = buildFreshRoomDocument({
      roomCode: 'LIVE-1',
      hostId: 'host-1',
      masterUid: 'host-uid',
      trainerName: 'Master',
      trainerRank: 'standard',
      defenseMode: 'videogame',
      patchId: 'p-1',
      now: 1000,
    });
    const playerStarter = makePokemon('pk-player-1', 'Eevee');
    const wildZorua = makePokemon('pk-wild-1', 'Zorua');
    const npcHoundoom = makePokemon('pk-npc-1', 'Houndoom');

    doc.players['player-2'] = {
      ...doc.players['host-1'],
      playerId: 'player-2',
      authUid: 'p2-uid',
      trainerName: 'Misty',
      role: 'player',
      team: [playerStarter],
      lastPatchId: 'p-2',
    };
    doc.wildRoster = [wildZorua, npcHoundoom];
    doc.npcRoster = [
      {
        id: 'npc-giovanni',
        name: 'Giovanni',
        title: 'Boss',
        rank: 'master',
        team: [npcHoundoom, makePokemon('pk-npc-2', 'Persian')],
      },
    ];

    const roster = buildSkillCheckPokemonRoster({
      isLive: true,
      isMasterOrLocal: true,
      roomPlayers: doc.players,
      roomWildRoster: doc.wildRoster,
      roomNpcRoster: doc.npcRoster,
      roomPlayerId: 'host-1',
      localTeam: [],
      localWildRoster: [],
      localNpcRoster: [],
      labels: { team: 'Team', wild: 'Wild', npcFallback: 'NPC' },
    });

    // npcHoundoom already appeared in wildRoster, so only Persian is added from Giovanni
    expect(roster.map((o) => o.pokemon.instanceId)).toEqual([
      'pk-player-1',
      'pk-wild-1',
      'pk-npc-1',
      'pk-npc-2',
    ]);
    const playerEntry = roster.find((o) => o.pokemon.instanceId === 'pk-player-1');
    const wildEntry = roster.find((o) => o.pokemon.instanceId === 'pk-wild-1');
    const npcEntry = roster.find((o) => o.pokemon.instanceId === 'pk-npc-2');
    expect(playerEntry?.isLocallyEditable).toBe(false);
    expect(wildEntry?.isLocallyEditable).toBe(true);
    expect(npcEntry?.isLocallyEditable).toBe(true);
    expect(npcEntry?.npcId).toBe('npc-giovanni');
  });

  it('evaluates Pool Nd6 checks with Corebook 4+ rules, clamping, bonus/penalty, and difficulty thresholds', () => {
    const labels = {
      defaultActor: 'Pool Nd6',
      succShort: 'succ.',
      succeeded: 'Succeeded',
      failed: 'Failed',
      critSucceeded: 'Critical Success!',
      critFailed: 'Critical Failure!',
      formatSummary: (p: {
        prefix: string;
        actor: string;
        pool: number;
        mod: string;
        required: number;
        net: number;
        succShort: string;
        outcome: string;
      }) =>
        `${p.prefix}${p.actor} — ${p.pool} d6${p.mod} (Difficulty: ${p.required}) → ${p.net} ${p.succShort} → ${p.outcome}`,
    };

    // Deterministic RNG cycling [1, 2, 3, 4, 5, 6] => 3 successes on 6d6
    const values = [0.0, 0.2, 0.4, 0.55, 0.75, 0.95];
    let idx = 0;
    const rng = () => values[idx++ % values.length] ?? 0.5;

    const passRes = rollCustomPoolSkillCheck(
      {
        label: 'Collapsing Bridge',
        dicePool: 6,
        bonusSuccesses: 1,
        requiredSuccesses: 4,
        contextLabel: 'Cave',
        labels,
      },
      rng,
    );

    expect(passRes.actorKind).toBe('custom');
    expect(passRes.dicePool).toBe(6);
    expect(passRes.diceRoll.successes).toBe(3);
    expect(passRes.netSuccesses).toBe(4);
    expect(passRes.succeeded).toBe(true);
    expect(passRes.summaryText).toContain('[Cave] Collapsing Bridge');
    expect(passRes.summaryText).toContain('4 succ.');
    expect(passRes.summaryText).toContain('Succeeded');

    // Penalty brings successes below difficulty -> fail
    const failRes = rollCustomPoolSkillCheck(
      {
        dicePool: 99, // clamps to 20
        bonusSuccesses: -2,
        requiredSuccesses: 3,
        labels,
      },
      () => 0.1, // all 1s => 0 successes
    );
    expect(failRes.dicePool).toBe(20);
    expect(failRes.netSuccesses).toBe(0);
    expect(failRes.succeeded).toBe(false);
    expect(failRes.isCriticalFailure).toBe(true);

    // computeStandardPoolPreview clamps custom pool to [1, 20]
    const trainer = normalizeTrainer({});
    const trainerDerived = calculateTrainerDerivedStats(trainer, 'videogame');
    expect(
      computeStandardPoolPreview({
        actorKind: 'custom',
        trainer,
        trainerDerived,
        trainerAttr: 'insight',
        trainerSkill: 'alert',
        pokemon: null,
        pokemonDerived: null,
        pokemonAttr: 'dexterity',
        pokemonSkill: 'stealth',
        extraDice: 0,
        customPool: 25,
      }),
    ).toBe(20);
    expect(
      computeStandardPoolPreview({
        actorKind: 'custom',
        trainer,
        trainerDerived,
        trainerAttr: 'insight',
        trainerSkill: 'alert',
        pokemon: null,
        pokemonDerived: null,
        pokemonAttr: 'dexterity',
        pokemonSkill: 'stealth',
        extraDice: 0,
        customPool: 0,
      }),
    ).toBe(1);
  });

  it('enables Pokemon mode with empty local team when Wild/NPC exist and hides Pool Nd6 + Secret Roll from live Players', () => {
    const wildZorua = makePokemon('pk-wild-1', 'Zorua', { currentWill: 3 });
    const npcHoundoom = makePokemon('pk-npc-1', 'Houndoom', { currentWill: 4 });
    useGameStore.setState({
      team: [],
      wildRoster: [wildZorua],
      npcRoster: [
        {
          id: 'npc-1',
          name: 'Team Rocket',
          title: 'Recluta',
          rank: 'standard',
          team: [npcHoundoom],
        },
      ],
    });

    const masterHtml = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: makeGameData(),
        initialMode: 'standard',
        extendedPrefillToken: 1,
        prefillActorKind: 'pokemon',
      }),
    );

    expect(masterHtml).toContain('Pokémon (2)');
    expect(masterHtml).toContain('Pool Nd6');
    expect(masterHtml).toContain('role="switch"');
    expect(masterHtml).toContain('Tiro Segreto (solo Master)');
    expect(masterHtml).toContain('label="Selvatico"');
    expect(masterHtml).toContain('label="Team Rocket"');
    expect(masterHtml).toContain('Selvatico · Zorua (PV 3)');
    expect(masterHtml).toContain('Team Rocket · Houndoom (PV 4)');

    // Live room Player: no Secret Roll toggle and no Pool Nd6 option
    const liveDoc = buildFreshRoomDocument({
      roomCode: 'ROOM-P',
      hostId: 'host-1',
      masterUid: 'host-uid',
      trainerName: 'Master',
      trainerRank: 'standard',
      defenseMode: 'videogame',
      patchId: 'p-1',
      now: 1000,
    });
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'ROOM-P',
      role: 'player',
      playerId: 'player-2',
      roomDoc: liveDoc,
    });

    const playerHtml = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: makeGameData(),
        initialMode: 'standard',
      }),
    );

    expect(playerHtml).not.toContain('role="switch"');
    expect(playerHtml).not.toContain('Tiro Segreto (solo Master)');
    expect(playerHtml).not.toContain('Pool Nd6');
  });

  it('suppresses room/combat log writes on Secret Roll and publishes once on Reveal to Log (Standard Pool Nd6 & Opposed)', async () => {
    const appendRoomLogSpy = vi.fn(async () => true);
    const liveDoc = buildFreshRoomDocument({
      roomCode: 'LIVE-SEC',
      hostId: 'host-1',
      masterUid: 'host-uid',
      trainerName: 'Master',
      trainerRank: 'standard',
      defenseMode: 'videogame',
      patchId: 'p-1',
      now: 1000,
    });
    useGameStore.setState({
      team: [],
      arena: {
        ...useGameStore.getState().arena,
        combatLog: [],
      },
    });
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'LIVE-SEC',
      role: 'master',
      playerId: 'host-1',
      roomDoc: liveDoc,
      appendRoomLog: appendRoomLogSpy,
    });

    dom = createDomHarness();
    dom.render(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: makeGameData(),
        initialMode: 'standard',
      }),
    );

    // 1. Switch actor to Pool Nd6
    const poolBtn = findElements(
      dom.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Pool Nd6'),
    )[0];
    expect(poolBtn).toBeDefined();
    act(() => {
      (getReactProps(poolBtn!).onClick as () => void)();
    });

    // 2. Toggle Secret Roll ON
    const switchBtn = findElements(
      dom.container,
      (el) => el.tagName === 'BUTTON' && el.getAttribute('role') === 'switch',
    )[0];
    expect(switchBtn).toBeDefined();
    expect(switchBtn?.getAttribute('aria-checked')).toBe('false');
    act(() => {
      (getReactProps(switchBtn!).onClick as () => void)();
    });
    expect(switchBtn?.getAttribute('aria-checked')).toBe('true');

    // 3. Roll Secret Check
    const rollBtn = findElements(
      dom.container,
      (el) =>
        el.tagName === 'BUTTON' && el.textContent.includes('Tira Prova Segreta'),
    )[0];
    expect(rollBtn).toBeDefined();
    await act(async () => {
      await (getReactProps(rollBtn!).onClick as () => Promise<void>)();
    });

    // Log must NOT have been written yet
    expect(appendRoomLogSpy).not.toHaveBeenCalled();
    expect(useGameStore.getState().arena.combatLog).toHaveLength(0);

    // 4. Reveal to Log button appears and publishes strictly once
    const revealBtn = findElements(
      dom.container,
      (el) =>
        el.tagName === 'BUTTON' && el.textContent.includes('Rivela nel Log'),
    )[0];
    expect(revealBtn).toBeDefined();
    act(() => {
      (getReactProps(revealBtn!).onClick as () => void)();
    });
    expect(appendRoomLogSpy).toHaveBeenCalledTimes(1);
    expect(appendRoomLogSpy).toHaveBeenCalledWith(
      'check',
      expect.stringContaining('Pool Nd6'),
    );

    // Button is replaced by Revealed badge (cannot publish twice)
    const remainingRevealBtns = findElements(
      dom.container,
      (el) =>
        el.tagName === 'BUTTON' && el.textContent.includes('Rivela nel Log'),
    );
    expect(remainingRevealBtns).toHaveLength(0);
    expect(dom.container.textContent).toContain('Rivelato nel Log');

    // 5. Switch to Opposed mode, verify Secret Roll still suppresses log, then Reveal publishes once
    const opposedTabBtn = findElements(
      dom.container,
      (el) =>
        el.tagName === 'BUTTON' && el.textContent.includes('Contrapposto'),
    )[0];
    expect(opposedTabBtn).toBeDefined();
    act(() => {
      (getReactProps(opposedTabBtn!).onClick as () => void)();
    });

    const rollOpposedBtn = findElements(
      dom.container,
      (el) =>
        el.tagName === 'BUTTON' &&
        el.textContent.includes('Tira Contrapposto Segreto'),
    )[0];
    expect(rollOpposedBtn).toBeDefined();
    await act(async () => {
      await (getReactProps(rollOpposedBtn!).onClick as () => Promise<void>)();
    });

    // Still only 1 call (from the earlier Standard reveal)
    expect(appendRoomLogSpy).toHaveBeenCalledTimes(1);

    const opposedRevealBtn = findElements(
      dom.container,
      (el) =>
        el.tagName === 'BUTTON' && el.textContent.includes('Rivela nel Log'),
    )[0];
    expect(opposedRevealBtn).toBeDefined();
    act(() => {
      (getReactProps(opposedRevealBtn!).onClick as () => void)();
    });
    expect(appendRoomLogSpy).toHaveBeenCalledTimes(2);
  });

  it('deducts Will locally for Wild/NPC Pokemon via updatePokemon without hard-blocking at 0 Will', async () => {
    const wildZorua = makePokemon('pk-wild-will', 'Zorua', { currentWill: 2 });
    useGameStore.setState({
      team: [],
      wildRoster: [wildZorua],
    });

    dom = createDomHarness();
    dom.render(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: makeGameData(),
        initialMode: 'standard',
        extendedPrefillToken: 1,
        prefillActorKind: 'pokemon',
        prefillPokemonId: 'pk-wild-will',
      }),
    );

    const spendWillInput = findElements(
      dom.container,
      (el) =>
        el.tagName === 'INPUT' &&
        (el.type === 'checkbox' || el.getAttribute('type') === 'checkbox'),
    )[0];
    expect(spendWillInput).toBeDefined();
    act(() => {
      (
        getReactProps(spendWillInput!).onChange as (e: {
          target: { checked: boolean };
        }) => void
      )({ target: { checked: true } });
    });

    const rollBtn = findElements(
      dom.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Tira Prova'),
    )[0];
    expect(rollBtn).toBeDefined();
    await act(async () => {
      await (getReactProps(rollBtn!).onClick as () => Promise<void>)();
    });

    expect(useGameStore.getState().wildRoster[0]?.currentWill).toBe(1);
  });

  it('hides Standard Will/Endure Pain controls for remote player Pokemon, resets stale Will state on switch, and never applies Will bonuses', async () => {
    const mathRandomSpy = vi.spyOn(Math, 'random').mockReturnValue(0.1); // all 1s => 0 dice successes
    try {
      const localTeamPkmn = makePokemon('pk-local-1', 'Pikachu', {
        currentWill: 4,
        currentHp: 1, // triggers pain penalty so Endure Pain is available
      });
      const remotePlayerPkmn = makePokemon('pk-remote-1', 'Eevee', {
        currentWill: 4,
        currentHp: 1,
      });

      const liveDoc = buildFreshRoomDocument({
        roomCode: 'LIVE-REM',
        hostId: 'host-1',
        masterUid: 'host-uid',
        trainerName: 'Master',
        trainerRank: 'standard',
        defenseMode: 'videogame',
        patchId: 'p-1',
        now: 1000,
      });
      liveDoc.players['host-1'].team = [localTeamPkmn];
      liveDoc.players['player-2'] = {
        ...liveDoc.players['host-1'],
        playerId: 'player-2',
        authUid: 'p2-uid',
        trainerName: 'Misty',
        role: 'player',
        team: [remotePlayerPkmn],
        lastPatchId: 'p-2',
      };

      const addRoomWildSpy = vi.fn(async () => true);
      const saveRoomWildBatchSpy = vi.fn(async () => true);
      const saveRoomNpcTrainerSpy = vi.fn(async () => true);
      const appendRoomLogSpy = vi.fn(
        async (_kind: string, _text: string) => true,
      );

      useGameStore.setState({ team: [localTeamPkmn], wildRoster: [], npcRoster: [] });
      useRoomStore.setState({
        status: 'connected',
        roomCode: 'LIVE-REM',
        role: 'master',
        playerId: 'host-1',
        roomDoc: liveDoc,
        addRoomWild: addRoomWildSpy,
        saveRoomWildBatch: saveRoomWildBatchSpy,
        saveRoomNpcTrainer: saveRoomNpcTrainerSpy,
        appendRoomLog: appendRoomLogSpy,
      });

      dom = createDomHarness();
      dom.render(
        createElement(SkillCheckDialog, {
          open: true,
          onClose: () => {},
          data: makeGameData(),
          initialMode: 'standard',
          extendedPrefillToken: 1,
          prefillActorKind: 'pokemon',
          prefillPokemonId: 'pk-local-1',
          prefillAttribute: 'strength',
        }),
      );

      // Local editable Pokemon shows Spend Will and Endure Pain controls
      const spendWillInput = findElements(
        dom.container,
        (el) =>
          el.tagName === 'INPUT' &&
          (el.type === 'checkbox' || el.getAttribute('type') === 'checkbox'),
      )[0];
      const ignorePainSelect = findElements(
        dom.container,
        (el) => el.tagName === 'SELECT' && el.getAttribute('id') === 'check-ignore-pain',
      )[0];
      expect(spendWillInput).toBeDefined();
      expect(ignorePainSelect).toBeDefined();

      // Enable Spend Will and Endure Pain on local Pokemon
      act(() => {
        (
          getReactProps(spendWillInput!).onChange as (e: {
            target: { checked: boolean };
          }) => void
        )({ target: { checked: true } });
        (
          getReactProps(ignorePainSelect!).onChange as (e: {
            target: { value: string };
          }) => void
        )({ target: { value: '1' } });
      });

      // Switch to non-editable remote player Pokemon
      const pkmnSelect = findElements(
        dom.container,
        (el) => el.tagName === 'SELECT' && el.getAttribute('id') === 'check-pkmn',
      )[0];
      expect(pkmnSelect).toBeDefined();
      act(() => {
        (
          getReactProps(pkmnSelect!).onChange as (e: {
            target: { value: string };
          }) => void
        )({ target: { value: 'pk-remote-1' } });
      });

      // Spend Will and Endure Pain controls must be hidden for remote player Pokemon
      expect(
        findElements(
          dom.container,
          (el) => el.tagName === 'SELECT' && el.getAttribute('id') === 'check-ignore-pain',
        ),
      ).toHaveLength(0);
      expect(dom.container.textContent).not.toContain('Spendi 1 PV');

      // Roll Standard check for remote Pokemon: 0 dice successes + no Will bonus => 0 net successes
      const rollBtn = findElements(
        dom.container,
        (el) => el.tagName === 'BUTTON' && el.textContent.includes('Tira Prova'),
      )[0];
      expect(rollBtn).toBeDefined();
      await act(async () => {
        await (getReactProps(rollBtn!).onClick as () => Promise<void>)();
      });

      expect(appendRoomLogSpy).toHaveBeenCalledTimes(1);
      const summary = String(appendRoomLogSpy.mock.calls[0]?.[1] ?? '');
      expect(summary).toContain('Eevee');
      expect(summary).not.toContain('+1 PV');
      expect(addRoomWildSpy).not.toHaveBeenCalled();
      expect(saveRoomWildBatchSpy).not.toHaveBeenCalled();
      expect(saveRoomNpcTrainerSpy).not.toHaveBeenCalled();
      expect(liveDoc.players['player-2'].team[0]?.currentWill).toBe(4);
      expect(useGameStore.getState().team[0]?.currentWill).toBe(4);

      // Switching back to local Pokemon must have reset spendWill & ignoredPainSuccesses
      act(() => {
        (
          getReactProps(pkmnSelect!).onChange as (e: {
            target: { value: string };
          }) => void
        )({ target: { value: 'pk-local-1' } });
      });
      const restoredSpendWill = findElements(
        dom.container,
        (el) =>
          el.tagName === 'INPUT' &&
          (el.type === 'checkbox' || el.getAttribute('type') === 'checkbox'),
      )[0];
      const restoredIgnorePain = findElements(
        dom.container,
        (el) => el.tagName === 'SELECT' && el.getAttribute('id') === 'check-ignore-pain',
      )[0];
      expect(getReactProps(restoredSpendWill!).checked).toBe(false);
      expect(getReactProps(restoredIgnorePain!).value).toBe(0);
    } finally {
      mathRandomSpy.mockRestore();
    }
  });

  it('persists Live Room Standard Will deductions for Wild, NPC, and local team Pokemon via the proper store paths', async () => {
    const localTeamPkmn = makePokemon('pk-team-live', 'Pikachu', { currentWill: 3 });
    const wildZorua = makePokemon('pk-wild-live', 'Zorua', {
      currentWill: 4,
      currentHp: 1, // pain penalty available for Endure Pain test
    });
    const npcHoundoom = makePokemon('pk-npc-live', 'Houndoom', { currentWill: 3 });
    const npcPersian = makePokemon('pk-npc-other', 'Persian', { currentWill: 5 });

    const liveDoc = buildFreshRoomDocument({
      roomCode: 'LIVE-STD',
      hostId: 'host-1',
      masterUid: 'host-uid',
      trainerName: 'Master',
      trainerRank: 'standard',
      defenseMode: 'videogame',
      patchId: 'p-1',
      now: 1000,
    });
    liveDoc.players['host-1'].team = [localTeamPkmn];
    liveDoc.wildRoster = [wildZorua];
    liveDoc.npcRoster = [
      {
        id: 'npc-giovanni',
        name: 'Giovanni',
        title: 'Boss',
        rank: 'master',
        team: [npcHoundoom, npcPersian],
      },
    ];

    const addRoomWildSpy = vi.fn(async (updated: PokemonInstance) => {
      const prev = useRoomStore.getState().roomDoc;
      if (prev) {
        useRoomStore.setState({
          roomDoc: {
            ...prev,
            wildRoster: prev.wildRoster.map((w) =>
              w.instanceId === updated.instanceId ? updated : w,
            ),
          },
        });
      }
      return true;
    });
    const saveRoomWildBatchSpy = vi.fn(async () => true);
    const saveRoomNpcTrainerSpy = vi.fn(async (updatedNpc: NpcTrainer) => {
      const prev = useRoomStore.getState().roomDoc;
      if (prev) {
        useRoomStore.setState({
          roomDoc: {
            ...prev,
            npcRoster: (prev.npcRoster ?? []).map((n) =>
              n.id === updatedNpc.id ? updatedNpc : n,
            ),
          },
        });
      }
      return true;
    });

    useGameStore.setState({ team: [localTeamPkmn], wildRoster: [], npcRoster: [] });
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'LIVE-STD',
      role: 'master',
      playerId: 'host-1',
      roomDoc: liveDoc,
      addRoomWild: addRoomWildSpy,
      saveRoomWildBatch: saveRoomWildBatchSpy,
      saveRoomNpcTrainer: saveRoomNpcTrainerSpy,
      appendRoomLog: vi.fn(async () => true),
    });

    dom = createDomHarness();
    dom.render(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: makeGameData(),
        initialMode: 'standard',
        extendedPrefillToken: 1,
        prefillActorKind: 'pokemon',
        prefillPokemonId: 'pk-wild-live',
        prefillAttribute: 'strength',
      }),
    );

    // 1. Wild Pokemon spends 1 Will + 1 Endure Pain = 2 Will -> persisted via addRoomWild
    const spendWillCheckbox = () =>
      findElements(
        dom!.container,
        (el) =>
          el.tagName === 'INPUT' &&
          (el.type === 'checkbox' || el.getAttribute('type') === 'checkbox'),
      )[0];
    const ignorePainSelect = findElements(
      dom.container,
      (el) => el.tagName === 'SELECT' && el.getAttribute('id') === 'check-ignore-pain',
    )[0];
    act(() => {
      (
        getReactProps(spendWillCheckbox()!).onChange as (e: {
          target: { checked: boolean };
        }) => void
      )({ target: { checked: true } });
      (
        getReactProps(ignorePainSelect!).onChange as (e: {
          target: { value: string };
        }) => void
      )({ target: { value: '1' } });
    });

    const rollBtn = () =>
      findElements(
        dom!.container,
        (el) => el.tagName === 'BUTTON' && el.textContent.includes('Tira Prova'),
      )[0];
    await act(async () => {
      await (getReactProps(rollBtn()!).onClick as () => Promise<void>)();
    });

    expect(addRoomWildSpy).toHaveBeenCalledTimes(1);
    expect(addRoomWildSpy.mock.calls[0]?.[0]).toMatchObject({
      instanceId: 'pk-wild-live',
      currentWill: 2,
    });
    expect(useRoomStore.getState().roomDoc?.wildRoster[0]?.currentWill).toBe(2);
    expect(saveRoomWildBatchSpy).not.toHaveBeenCalled();

    // 2. Switch to NPC Pokemon and spend 1 Will -> persisted via saveRoomNpcTrainer
    const pkmnSelect = findElements(
      dom.container,
      (el) => el.tagName === 'SELECT' && el.getAttribute('id') === 'check-pkmn',
    )[0];
    act(() => {
      (
        getReactProps(pkmnSelect!).onChange as (e: {
          target: { value: string };
        }) => void
      )({ target: { value: 'pk-npc-live' } });
    });
    act(() => {
      (
        getReactProps(spendWillCheckbox()!).onChange as (e: {
          target: { checked: boolean };
        }) => void
      )({ target: { checked: true } });
    });
    await act(async () => {
      await (getReactProps(rollBtn()!).onClick as () => Promise<void>)();
    });

    expect(saveRoomNpcTrainerSpy).toHaveBeenCalledTimes(1);
    const updatedNpc = saveRoomNpcTrainerSpy.mock.calls[0]?.[0];
    expect(updatedNpc?.id).toBe('npc-giovanni');
    expect(updatedNpc?.team.find((p) => p.instanceId === 'pk-npc-live')?.currentWill).toBe(2);
    expect(updatedNpc?.team.find((p) => p.instanceId === 'pk-npc-other')?.currentWill).toBe(5);
    expect(
      useRoomStore.getState().roomDoc?.npcRoster?.[0]?.team[0]?.currentWill,
    ).toBe(2);

    // 3. Switch to local team Pokemon and spend 1 Will -> deducted via useGameStore.updatePokemon
    act(() => {
      (
        getReactProps(pkmnSelect!).onChange as (e: {
          target: { value: string };
        }) => void
      )({ target: { value: 'pk-team-live' } });
    });
    act(() => {
      (
        getReactProps(spendWillCheckbox()!).onChange as (e: {
          target: { checked: boolean };
        }) => void
      )({ target: { checked: true } });
    });
    await act(async () => {
      await (getReactProps(rollBtn()!).onClick as () => Promise<void>)();
    });

    expect(useGameStore.getState().team[0]?.currentWill).toBe(2);
    expect(addRoomWildSpy).toHaveBeenCalledTimes(1);
    expect(saveRoomNpcTrainerSpy).toHaveBeenCalledTimes(1);
  });

  it('persists and aggregates Live Room Opposed Will deductions for Wild batches and NPC trainers', async () => {
    const wildA = makePokemon('pk-wild-a', 'Zorua A', { currentWill: 3 });
    const wildB = makePokemon('pk-wild-b', 'Zorua B', { currentWill: 4 });
    const npcPkmnA = makePokemon('pk-npc-a', 'Houndoom', { currentWill: 3 });
    const npcPkmnB = makePokemon('pk-npc-b', 'Persian', { currentWill: 5 });

    const liveDoc = buildFreshRoomDocument({
      roomCode: 'LIVE-OPP',
      hostId: 'host-1',
      masterUid: 'host-uid',
      trainerName: 'Master',
      trainerRank: 'standard',
      defenseMode: 'videogame',
      patchId: 'p-1',
      now: 1000,
    });
    liveDoc.wildRoster = [wildA, wildB];
    liveDoc.npcRoster = [
      {
        id: 'npc-boss',
        name: 'Giovanni',
        title: 'Boss',
        rank: 'master',
        team: [npcPkmnA, npcPkmnB],
      },
    ];

    const addRoomWildSpy = vi.fn(async (updated: PokemonInstance) => {
      const prev = useRoomStore.getState().roomDoc;
      if (prev) {
        useRoomStore.setState({
          roomDoc: {
            ...prev,
            wildRoster: prev.wildRoster.map((w) =>
              w.instanceId === updated.instanceId ? updated : w,
            ),
          },
        });
      }
      return true;
    });
    const saveRoomWildBatchSpy = vi.fn(async (batch: readonly PokemonInstance[]) => {
      const prev = useRoomStore.getState().roomDoc;
      if (prev) {
        const byId = new Map(batch.map((w) => [w.instanceId, w]));
        useRoomStore.setState({
          roomDoc: {
            ...prev,
            wildRoster: prev.wildRoster.map((w) => byId.get(w.instanceId) ?? w),
          },
        });
      }
      return true;
    });
    const saveRoomNpcTrainerSpy = vi.fn(async (updatedNpc: NpcTrainer) => {
      const prev = useRoomStore.getState().roomDoc;
      if (prev) {
        useRoomStore.setState({
          roomDoc: {
            ...prev,
            npcRoster: (prev.npcRoster ?? []).map((n) =>
              n.id === updatedNpc.id ? updatedNpc : n,
            ),
          },
        });
      }
      return true;
    });

    useGameStore.setState({ team: [], wildRoster: [], npcRoster: [] });
    useRoomStore.setState({
      status: 'connected',
      roomCode: 'LIVE-OPP',
      role: 'master',
      playerId: 'host-1',
      roomDoc: liveDoc,
      addRoomWild: addRoomWildSpy,
      saveRoomWildBatch: saveRoomWildBatchSpy,
      saveRoomNpcTrainer: saveRoomNpcTrainerSpy,
      appendRoomLog: vi.fn(async () => true),
    });

    dom = createDomHarness();
    dom.render(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: makeGameData(),
        initialMode: 'standard',
      }),
    );

    // Switch to Opposed tab
    const opposedTabBtn = findElements(
      dom.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.includes('Contrapposto'),
    )[0];
    act(() => {
      (getReactProps(opposedTabBtn!).onClick as () => void)();
    });

    // Switch both Side A and Side B source buttons to Pokémon
    const pokemonSourceBtns = findElements(
      dom.container,
      (el) => el.tagName === 'BUTTON' && el.textContent.trim() === 'Pokémon',
    );
    expect(pokemonSourceBtns.length).toBeGreaterThanOrEqual(2);
    act(() => {
      (getReactProps(pokemonSourceBtns[0]!).onClick as () => void)();
      (getReactProps(pokemonSourceBtns[1]!).onClick as () => void)();
    });

    const getSideSelect = (id: string) =>
      findElements(
        dom!.container,
        (el) => el.tagName === 'SELECT' && el.getAttribute('id') === id,
      )[0];
    const getWillCheckboxes = () =>
      findElements(
        dom!.container,
        (el) =>
          el.tagName === 'INPUT' &&
          (el.type === 'checkbox' || el.getAttribute('type') === 'checkbox'),
      );
    const rollOpposedBtn = () =>
      findElements(
        dom!.container,
        (el) =>
          el.tagName === 'BUTTON' &&
          el.textContent.includes('Tira Contrapposto'),
      )[0];

    // Scenario A: Two distinct Wild Pokemon both spend Will -> single saveRoomWildBatch call
    act(() => {
      (
        getReactProps(getSideSelect('opp-a-pk-sel')!).onChange as (e: {
          target: { value: string };
        }) => void
      )({ target: { value: 'wild:pk-wild-a' } });
      (
        getReactProps(getSideSelect('opp-b-pk-sel')!).onChange as (e: {
          target: { value: string };
        }) => void
      )({ target: { value: 'wild:pk-wild-b' } });
    });
    const wildCheckboxes = getWillCheckboxes();
    expect(wildCheckboxes).toHaveLength(2);
    act(() => {
      (
        getReactProps(wildCheckboxes[0]!).onChange as (e: {
          target: { checked: boolean };
        }) => void
      )({ target: { checked: true } });
      (
        getReactProps(wildCheckboxes[1]!).onChange as (e: {
          target: { checked: boolean };
        }) => void
      )({ target: { checked: true } });
    });

    await act(async () => {
      await (getReactProps(rollOpposedBtn()!).onClick as () => Promise<void>)();
    });

    expect(saveRoomWildBatchSpy).toHaveBeenCalledTimes(1);
    expect(addRoomWildSpy).not.toHaveBeenCalled();
    expect(saveRoomWildBatchSpy.mock.calls[0]?.[0]).toEqual([
      expect.objectContaining({ instanceId: 'pk-wild-a', currentWill: 2 }),
      expect.objectContaining({ instanceId: 'pk-wild-b', currentWill: 3 }),
    ]);
    expect(useRoomStore.getState().roomDoc?.wildRoster[0]?.currentWill).toBe(2);
    expect(useRoomStore.getState().roomDoc?.wildRoster[1]?.currentWill).toBe(3);

    // Scenario B: Same Wild Pokemon on both sides spends Will twice -> aggregated cost=2 via addRoomWild
    act(() => {
      (
        getReactProps(getSideSelect('opp-a-pk-sel')!).onChange as (e: {
          target: { value: string };
        }) => void
      )({ target: { value: 'wild:pk-wild-a' } });
      (
        getReactProps(getSideSelect('opp-b-pk-sel')!).onChange as (e: {
          target: { value: string };
        }) => void
      )({ target: { value: 'wild:pk-wild-a' } });
    });
    const sameWildCheckboxes = getWillCheckboxes();
    act(() => {
      (
        getReactProps(sameWildCheckboxes[0]!).onChange as (e: {
          target: { checked: boolean };
        }) => void
      )({ target: { checked: true } });
      (
        getReactProps(sameWildCheckboxes[1]!).onChange as (e: {
          target: { checked: boolean };
        }) => void
      )({ target: { checked: true } });
    });
    await act(async () => {
      await (getReactProps(rollOpposedBtn()!).onClick as () => Promise<void>)();
    });

    expect(addRoomWildSpy).toHaveBeenCalledTimes(1);
    expect(addRoomWildSpy.mock.calls[0]?.[0]).toMatchObject({
      instanceId: 'pk-wild-a',
      currentWill: 0,
    });
    expect(useRoomStore.getState().roomDoc?.wildRoster[0]?.currentWill).toBe(0);

    // Scenario C: Two Pokemon from the same NPC trainer both spend Will -> single saveRoomNpcTrainer call
    act(() => {
      (
        getReactProps(getSideSelect('opp-a-pk-sel')!).onChange as (e: {
          target: { value: string };
        }) => void
      )({ target: { value: 'npc:npc-boss:pk-npc-a' } });
      (
        getReactProps(getSideSelect('opp-b-pk-sel')!).onChange as (e: {
          target: { value: string };
        }) => void
      )({ target: { value: 'npc:npc-boss:pk-npc-b' } });
    });
    const npcCheckboxes = getWillCheckboxes();
    act(() => {
      (
        getReactProps(npcCheckboxes[0]!).onChange as (e: {
          target: { checked: boolean };
        }) => void
      )({ target: { checked: true } });
      (
        getReactProps(npcCheckboxes[1]!).onChange as (e: {
          target: { checked: boolean };
        }) => void
      )({ target: { checked: true } });
    });
    await act(async () => {
      await (getReactProps(rollOpposedBtn()!).onClick as () => Promise<void>)();
    });

    expect(saveRoomNpcTrainerSpy).toHaveBeenCalledTimes(1);
    const savedNpc = saveRoomNpcTrainerSpy.mock.calls[0]?.[0];
    expect(savedNpc?.id).toBe('npc-boss');
    expect(savedNpc?.team).toEqual([
      expect.objectContaining({ instanceId: 'pk-npc-a', currentWill: 2 }),
      expect.objectContaining({ instanceId: 'pk-npc-b', currentWill: 4 }),
    ]);
    expect(useRoomStore.getState().roomDoc?.npcRoster?.[0]?.team[0]?.currentWill).toBe(2);
    expect(useRoomStore.getState().roomDoc?.npcRoster?.[0]?.team[1]?.currentWill).toBe(4);
  });
});
