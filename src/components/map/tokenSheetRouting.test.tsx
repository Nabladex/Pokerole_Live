import { act, memo, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameData } from '../../hooks/useGameData';
import { createDefaultRoomMapState } from '../../services/roomHelpers';
import { buildFreshRoomDocument } from '../../services/roomService';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import type {
  MapToken,
  NpcTrainer,
  PokemonInstance,
  RoomMapScene,
  Trainer,
  TypeChart,
} from '../../types';
import { MapSidebar, type RoomTokenSourcePlayer } from './MapSidebar';
import {
  resolveTokenLiveSheet,
  type ResolvedTokenView,
  type TokenSheetResolveContext,
} from './tokenSheetResolver';

const MINIMAL_GAME_DATA: GameData = {
  pokedex: [],
  speciesMap: {},
  moves: [],
  movesMap: {},
  typeChart: {} as TypeChart,
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
};

const captured: {
  lastSidebarProps: Record<string, unknown> | null;
  lastInspectorProps: Record<string, unknown> | null;
} = {
  lastSidebarProps: null,
  lastInspectorProps: null,
};

vi.mock('./MapCanvas', () => ({
  MapCanvas: memo(function MockMapCanvas() {
    return <div data-testid="mock-map-canvas" />;
  }),
}));

vi.mock('./MapSidebar', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./MapSidebar')>();
  return {
    ...actual,
    MapSidebar: memo(function SpyMapSidebar(
      props: React.ComponentProps<typeof actual.MapSidebar>,
    ) {
      captured.lastSidebarProps = props as unknown as Record<string, unknown>;
      return <actual.MapSidebar {...props} />;
    }),
  };
});

vi.mock('./HotspotPopover', () => ({
  HotspotPopover: function MockHotspotPopover() {
    return null;
  },
}));

vi.mock('./MapEditorModal', () => ({
  MapEditorModal: function MockMapEditorModal() {
    return null;
  },
}));

vi.mock('./HotspotEditorModal', () => ({
  HotspotEditorModal: function MockHotspotEditorModal() {
    return null;
  },
}));

vi.mock('../MasterPlayerInspectorDialog', () => ({
  MasterPlayerInspectorDialog: function MockMasterPlayerInspectorDialog(
    props: Record<string, unknown>,
  ) {
    captured.lastInspectorProps = props;
    return <div data-testid="mock-inspector-dialog" />;
  },
}));

vi.mock('../ui/IconButton', () => ({
  IconButton: function MockIconButton(props: {
    label: string;
    icon?: ReactNode;
  }) {
    return <button type="button" aria-label={props.label} />;
  },
}));

import { MapTab } from '../MapTab';

function makeTrainer(overrides: Partial<Trainer> = {}): Trainer {
  return {
    name: 'Ash',
    ageGroup: 'teen',
    rank: 'starter',
    nature: 'Audace',
    concept: 'Allenatore',
    dexterity: 2,
    strength: 2,
    vitality: 2,
    insight: 2,
    throwSkill: 2,
    money: 500,
    badges: 0,
    currentHp: 5,
    currentWill: 3,
    statuses: [],
    ...overrides,
  };
}

function makePokemon(
  instanceId: string,
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId,
    speciesId: 'pikachu',
    nickname: 'Pikachu',
    rank: 'starter',
    nature: 'Audace',
    abilityId: 'static',
    happiness: 2,
    loyalty: 2,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: { tough: 1, cool: 2, beauty: 1, cute: 3, clever: 2 },
    skills: {},
    knownMoveIds: [],
    currentHp: 5,
    currentWill: 3,
    statuses: [],
    trainingPoints: 0,
    ...overrides,
  };
}

function makeToken(overrides: Partial<MapToken> = {}): MapToken {
  return {
    id: 'tok_1',
    kind: 'pokemon',
    name: 'Token',
    affiliation: 'ally',
    x: 50,
    y: 50,
    size: 1,
    currentHp: 5,
    maxHp: 6,
    currentWill: 3,
    maxWill: 4,
    movementCells: 4,
    initiative: 5,
    statuses: [],
    ...overrides,
  };
}

function makeScene(tokens: MapToken[]): RoomMapScene {
  return {
    id: 'map_test',
    name: 'Arena Test',
    mode: 'exploration',
    backgroundKind: 'preset',
    presetId: 'summer-resort-town',
    aspectRatio: 1.5,
    showGrid: true,
    snapToGrid: true,
    gridCols: 10,
    gridRows: 8,
    metersPerCell: 1.5,
    terrain: {},
    fogEnabled: false,
    fogCells: [],
    tokens,
    hotspots: [],
    updatedAt: 1000,
  };
}

function renderSidebarHtml(params: {
  token: MapToken;
  resolved: ResolvedTokenView;
  isMaster: boolean;
  isRoomLive: boolean;
  currentPlayerId: string;
  playersForLibrary: RoomTokenSourcePlayer[];
  wildRoster?: PokemonInstance[];
  npcRoster?: NpcTrainer[];
}): string {
  const scene = makeScene([params.token]);
  return renderToStaticMarkup(
    <MapSidebar
      scene={scene}
      resolvedById={{ [params.token.id]: params.resolved }}
      isMaster={params.isMaster}
      isRoomLive={params.isRoomLive}
      currentPlayerId={params.currentPlayerId}
      selectedToken={params.token}
      playersForLibrary={params.playersForLibrary}
      wildRoster={params.wildRoster ?? []}
      npcRoster={params.npcRoster ?? []}
      onSelectToken={vi.fn()}
      onPatchToken={vi.fn()}
      onDuplicateToken={vi.fn()}
      onAdjustTokenHp={vi.fn()}
      onAdjustTokenWill={vi.fn()}
      onToggleTokenStatus={vi.fn()}
      onClearTokenStatuses={vi.fn()}
      onUploadTokenAvatar={vi.fn()}
      onLinkTokenToSheet={vi.fn()}
      onOpenLinkedSheet={vi.fn()}
      onDeleteToken={vi.fn()}
      onAddTokenFromPokemon={vi.fn()}
      onAddTokenFromTrainer={vi.fn()}
      onAddGenericToken={vi.fn()}
      onClickHotspot={vi.fn()}
      onAddHotspot={vi.fn()}
      onEditHotspot={vi.fn()}
    />,
  );
}

describe('MapSidebar Apri Scheda button gating and labels', () => {
  const npcMon = makePokemon('npc_pk_1', { nickname: 'Persian' });
  const npc: NpcTrainer = {
    id: 'npc_1',
    name: 'Giovanni',
    title: 'Boss',
    rank: 'master',
    team: [npcMon],
  };
  const wildMon = makePokemon('wild_1', { nickname: 'Zubat' });
  const p1Mon = makePokemon('p1_pk_1', { nickname: 'Charizard' });
  const p2Mon = makePokemon('p2_pk_1', { nickname: 'Starmie' });

  const livePlayersForMaster: RoomTokenSourcePlayer[] = [
    { playerId: 'p1', trainerName: 'Red', team: [p1Mon] },
    { playerId: 'p2', trainerName: 'Misty', team: [p2Mon] },
  ];

  const liveCtx: TokenSheetResolveContext = {
    isRoomLive: true,
    localPlayerId: 'p1',
    localTrainer: makeTrainer({ name: 'Red' }),
    localTeam: [p1Mon],
    players: {
      p1: {
        playerId: 'p1',
        trainerName: 'Red',
        trainerRank: 'ace',
        role: 'player',
        joinedAt: 10,
        lastPatchId: '1',
        team: [p1Mon],
        trainerSheet: makeTrainer({ name: 'Red' }),
        updatedAt: 20,
      },
      p2: {
        playerId: 'p2',
        trainerName: 'Misty',
        trainerRank: 'ace',
        role: 'player',
        joinedAt: 11,
        lastPatchId: '2',
        team: [p2Mon],
        trainerSheet: makeTrainer({ name: 'Misty' }),
        updatedAt: 21,
      },
    },
    wildRoster: [wildMon],
    npcRoster: [npc],
    speciesMap: {},
    defenseMode: 'videogame',
  };

  const offlineCtx: TokenSheetResolveContext = {
    isRoomLive: false,
    localPlayerId: 'local',
    localTrainer: makeTrainer({ name: 'Ash' }),
    localTeam: [p1Mon],
    players: {},
    wildRoster: [wildMon],
    npcRoster: [npc],
    speciesMap: {},
    defenseMode: 'videogame',
  };

  it('shows accurate labels for Master across NPC, NPC Pokemon, wild Pokemon, and Live Room player tokens', () => {
    const npcToken = makeToken({ id: 't_npc', kind: 'npc', linkedNpcId: 'npc_1' });
    const npcPkmnToken = makeToken({
      id: 't_npc_pk',
      linkedPokemonRefId: 'npc:npc_1:npc_pk_1',
    });
    const wildToken = makeToken({
      id: 't_wild',
      linkedPokemonRefId: 'wild:wild_1',
    });
    const p1TrainerToken = makeToken({
      id: 't_p1_tr',
      kind: 'trainer',
      linkedTrainerPlayerId: 'p1',
    });
    const p1PkmnToken = makeToken({
      id: 't_p1_pk',
      linkedPokemonRefId: 'p1:p1_pk_1',
    });

    const npcHtml = renderSidebarHtml({
      token: npcToken,
      resolved: resolveTokenLiveSheet(npcToken, liveCtx),
      isMaster: true,
      isRoomLive: true,
      currentPlayerId: 'host',
      playersForLibrary: livePlayersForMaster,
      npcRoster: [npc],
    });
    expect(npcHtml).toContain('Apri Scheda PNG');
    expect(npcHtml).not.toContain('Apri Scheda Pokémon');

    const npcPkmnHtml = renderSidebarHtml({
      token: npcPkmnToken,
      resolved: resolveTokenLiveSheet(npcPkmnToken, liveCtx),
      isMaster: true,
      isRoomLive: true,
      currentPlayerId: 'host',
      playersForLibrary: livePlayersForMaster,
      npcRoster: [npc],
    });
    expect(npcPkmnHtml).toContain('Apri Scheda Pokémon');

    const wildHtml = renderSidebarHtml({
      token: wildToken,
      resolved: resolveTokenLiveSheet(wildToken, liveCtx),
      isMaster: true,
      isRoomLive: true,
      currentPlayerId: 'host',
      playersForLibrary: livePlayersForMaster,
      wildRoster: [wildMon],
    });
    expect(wildHtml).toContain('Apri Scheda Pokémon');

    const trainerHtml = renderSidebarHtml({
      token: p1TrainerToken,
      resolved: resolveTokenLiveSheet(p1TrainerToken, liveCtx),
      isMaster: true,
      isRoomLive: true,
      currentPlayerId: 'host',
      playersForLibrary: livePlayersForMaster,
    });
    expect(trainerHtml).toContain('Apri Scheda Allenatore');

    const pkmnHtml = renderSidebarHtml({
      token: p1PkmnToken,
      resolved: resolveTokenLiveSheet(p1PkmnToken, liveCtx),
      isMaster: true,
      isRoomLive: true,
      currentPlayerId: 'host',
      playersForLibrary: livePlayersForMaster,
    });
    expect(pkmnHtml).toContain('Apri Scheda Pokémon');
  });

  it('hides Apri Scheda for Live Room players on other player, NPC, NPC Pokemon, and wild tokens, while showing it for own tokens', () => {
    const ownTrainer = makeToken({
      id: 't_own_tr',
      kind: 'trainer',
      linkedTrainerPlayerId: 'p1',
    });
    const ownPkmn = makeToken({
      id: 't_own_pk',
      linkedPokemonRefId: 'p1:p1_pk_1',
    });
    const otherTrainer = makeToken({
      id: 't_other_tr',
      kind: 'trainer',
      linkedTrainerPlayerId: 'p2',
    });
    const otherPkmn = makeToken({
      id: 't_other_pk',
      linkedPokemonRefId: 'p2:p2_pk_1',
    });
    const npcToken = makeToken({ id: 't_npc', kind: 'npc', linkedNpcId: 'npc_1' });
    const npcPkmnToken = makeToken({
      id: 't_npc_pk',
      linkedPokemonRefId: 'npc:npc_1:npc_pk_1',
    });
    const wildToken = makeToken({
      id: 't_wild',
      linkedPokemonRefId: 'wild:wild_1',
    });

    const ownLibrary: RoomTokenSourcePlayer[] = [
      { playerId: 'p1', trainerName: 'Red', team: [p1Mon] },
    ];

    expect(
      renderSidebarHtml({
        token: ownTrainer,
        resolved: resolveTokenLiveSheet(ownTrainer, liveCtx),
        isMaster: false,
        isRoomLive: true,
        currentPlayerId: 'p1',
        playersForLibrary: ownLibrary,
      }),
    ).toContain('Apri Scheda Allenatore');

    expect(
      renderSidebarHtml({
        token: ownPkmn,
        resolved: resolveTokenLiveSheet(ownPkmn, liveCtx),
        isMaster: false,
        isRoomLive: true,
        currentPlayerId: 'p1',
        playersForLibrary: ownLibrary,
      }),
    ).toContain('Apri Scheda Pokémon');

    for (const forbidden of [
      otherTrainer,
      otherPkmn,
      npcToken,
      npcPkmnToken,
      wildToken,
    ]) {
      const html = renderSidebarHtml({
        token: forbidden,
        resolved: resolveTokenLiveSheet(forbidden, liveCtx),
        isMaster: false,
        isRoomLive: true,
        currentPlayerId: 'p1',
        playersForLibrary: ownLibrary,
      });
      expect(html).not.toContain('Apri Scheda');
    }
  });

  it('hides Apri Scheda for offline players on NPC, NPC Pokemon, and wild tokens, while showing it for own local tokens', () => {
    const localTrainer = makeToken({
      id: 't_local_tr',
      kind: 'trainer',
      linkedTrainerPlayerId: 'local',
    });
    const localPkmn = makeToken({
      id: 't_local_pk',
      linkedPokemonRefId: 'local:p1_pk_1',
    });
    const npcToken = makeToken({ id: 't_npc', kind: 'npc', linkedNpcId: 'npc_1' });
    const npcPkmnToken = makeToken({
      id: 't_npc_pk',
      linkedPokemonRefId: 'npc:npc_1:npc_pk_1',
    });
    const wildToken = makeToken({
      id: 't_wild',
      linkedPokemonRefId: 'wild:wild_1',
    });

    const localLibrary: RoomTokenSourcePlayer[] = [
      { playerId: 'local', trainerName: 'Ash', team: [p1Mon] },
    ];

    expect(
      renderSidebarHtml({
        token: localTrainer,
        resolved: resolveTokenLiveSheet(localTrainer, offlineCtx),
        isMaster: false,
        isRoomLive: false,
        currentPlayerId: 'local',
        playersForLibrary: localLibrary,
      }),
    ).toContain('Apri Scheda Allenatore');

    expect(
      renderSidebarHtml({
        token: localPkmn,
        resolved: resolveTokenLiveSheet(localPkmn, offlineCtx),
        isMaster: false,
        isRoomLive: false,
        currentPlayerId: 'local',
        playersForLibrary: localLibrary,
      }),
    ).toContain('Apri Scheda Pokémon');

    for (const forbidden of [npcToken, npcPkmnToken, wildToken]) {
      const html = renderSidebarHtml({
        token: forbidden,
        resolved: resolveTokenLiveSheet(forbidden, offlineCtx),
        isMaster: false,
        isRoomLive: false,
        currentPlayerId: 'local',
        playersForLibrary: localLibrary,
      });
      expect(html).not.toContain('Apri Scheda');
    }
  });
});

// Minimal Node DOM shim for rendering MapTab via react-dom/client
class FakeNode {
  nodeType: number;
  nodeName: string;
  ownerDocument: FakeDocument | null;
  parentNode: FakeNode | null = null;
  childNodes: FakeNode[] = [];
  nodeValue: string | null = null;

  constructor(
    nodeType: number,
    nodeName: string,
    ownerDocument: FakeDocument | null,
  ) {
    this.nodeType = nodeType;
    this.nodeName = nodeName;
    this.ownerDocument = ownerDocument;
  }

  get firstChild(): FakeNode | null {
    return this.childNodes[0] ?? null;
  }

  get lastChild(): FakeNode | null {
    return this.childNodes[this.childNodes.length - 1] ?? null;
  }

  get nextSibling(): FakeNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx >= 0 ? (this.parentNode.childNodes[idx + 1] ?? null) : null;
  }

  get previousSibling(): FakeNode | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.childNodes.indexOf(this);
    return idx > 0 ? (this.parentNode.childNodes[idx - 1] ?? null) : null;
  }

  appendChild<T extends FakeNode>(child: T): T {
    if (child.parentNode) child.parentNode.removeChild(child);
    child.parentNode = this;
    this.childNodes.push(child);
    return child;
  }

  insertBefore<T extends FakeNode>(child: T, ref: FakeNode | null): T {
    if (!ref) return this.appendChild(child);
    if (child.parentNode) child.parentNode.removeChild(child);
    const idx = this.childNodes.indexOf(ref);
    child.parentNode = this;
    if (idx === -1) this.childNodes.push(child);
    else this.childNodes.splice(idx, 0, child);
    return child;
  }

  removeChild<T extends FakeNode>(child: T): T {
    const idx = this.childNodes.indexOf(child);
    if (idx !== -1) {
      this.childNodes.splice(idx, 1);
      child.parentNode = null;
    }
    return child;
  }

  addEventListener(): void {}
  removeEventListener(): void {}
}

class FakeText extends FakeNode {
  constructor(text: string, ownerDocument: FakeDocument | null) {
    super(3, '#text', ownerDocument);
    this.nodeValue = text;
  }
}

class FakeComment extends FakeNode {
  constructor(data: string, ownerDocument: FakeDocument | null) {
    super(8, '#comment', ownerDocument);
    this.nodeValue = data;
  }
}

class FakeElement extends FakeNode {
  tagName: string;
  namespaceURI: string;
  attributes = new Map<string, string>();
  style: Record<string, unknown> = {
    setProperty: () => {},
    removeProperty: () => {},
  };
  className = '';
  id = '';
  value = '';
  defaultValue = '';
  checked = false;
  defaultChecked = false;
  disabled = false;
  selected = false;
  type = '';
  name = '';

  constructor(
    tagName: string,
    ownerDocument: FakeDocument,
    namespaceURI = 'http://www.w3.org/1999/xhtml',
  ) {
    super(1, tagName.toUpperCase(), ownerDocument);
    this.tagName = tagName.toUpperCase();
    this.namespaceURI = namespaceURI;
  }

  get children(): FakeElement[] {
    return this.childNodes.filter((n): n is FakeElement => n.nodeType === 1);
  }

  get options(): FakeElement[] {
    return this.children.filter((c) => c.tagName === 'OPTION');
  }

  setAttribute(key: string, value: string): void {
    this.attributes.set(key, String(value));
  }

  getAttribute(key: string): string | null {
    return this.attributes.get(key) ?? null;
  }

  removeAttribute(key: string): void {
    this.attributes.delete(key);
  }

  hasAttribute(key: string): boolean {
    return this.attributes.has(key);
  }

  focus(): void {}
  blur(): void {}
}

class FakeDocument extends FakeNode {
  defaultView: Record<string, unknown>;
  body: FakeElement;
  documentElement: FakeElement;
  activeElement: FakeElement | null = null;

  constructor(defaultView: Record<string, unknown>) {
    super(9, '#document', null);
    this.defaultView = defaultView;
    this.documentElement = new FakeElement('html', this);
    this.body = new FakeElement('body', this);
    this.documentElement.appendChild(this.body);
  }

  createElement(tag: string): FakeElement {
    return new FakeElement(tag, this);
  }

  createElementNS(ns: string, tag: string): FakeElement {
    return new FakeElement(tag, this, ns);
  }

  createTextNode(text: string): FakeText {
    return new FakeText(text, this);
  }

  createComment(data: string): FakeComment {
    return new FakeComment(data, this);
  }
}

function installFakeDom(): { container: FakeElement; cleanup: () => void } {
  const prevWindow = globalThis.window;
  const prevDocument = globalThis.document;
  const prevNode = globalThis.Node;
  const prevElement = globalThis.Element;
  const prevHTMLElement = globalThis.HTMLElement;
  const prevActEnv = (globalThis as Record<string, unknown>)
    .IS_REACT_ACT_ENVIRONMENT;

  const fakeWindow: Record<string, unknown> = {
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
    setTimeout: (...args: Parameters<typeof setTimeout>) => setTimeout(...args),
    clearTimeout: (id: ReturnType<typeof setTimeout>) => clearTimeout(id),
    Node: FakeNode,
    Element: FakeElement,
    HTMLElement: FakeElement,
    HTMLIFrameElement: class FakeIFrameElement {},
    SVGElement: FakeElement,
    navigator: { userAgent: 'node' },
  };
  const fakeDoc = new FakeDocument(fakeWindow);
  fakeWindow.document = fakeDoc;
  fakeWindow.window = fakeWindow;
  fakeWindow.self = fakeWindow;

  Object.defineProperty(globalThis, 'window', {
    value: fakeWindow,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'document', {
    value: fakeDoc,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'Node', {
    value: FakeNode,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'Element', {
    value: FakeElement,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'HTMLElement', {
    value: FakeElement,
    configurable: true,
    writable: true,
  });
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;

  const container = fakeDoc.createElement('div');
  fakeDoc.body.appendChild(container);

  return {
    container,
    cleanup: () => {
      Object.defineProperty(globalThis, 'window', {
        value: prevWindow,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'document', {
        value: prevDocument,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'Node', {
        value: prevNode,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'Element', {
        value: prevElement,
        configurable: true,
        writable: true,
      });
      Object.defineProperty(globalThis, 'HTMLElement', {
        value: prevHTMLElement,
        configurable: true,
        writable: true,
      });
      (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT =
        prevActEnv;
    },
  };
}

describe('MapTab handleOpenLinkedSheet routing', () => {
  let dom: ReturnType<typeof installFakeDom>;
  let root: Root | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    captured.lastSidebarProps = null;
    captured.lastInspectorProps = null;
    useGameStore.getState().resetLocalSession();
    useGameStore.getState().setActiveTab('map');
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      playerId: 'local',
      roomDoc: null,
      isOnline: true,
      hasHydratedRemoteSelf: false,
      errorMessage: null,
    });
    dom = installFakeDom();
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root!.unmount();
      });
      root = null;
    }
    dom.cleanup();
  });

  function setupLiveRoom(role: 'master' | 'player', currentPlayerId: string) {
    const npcMon = makePokemon('npc_pk_1', { nickname: 'Persian' });
    const npc: NpcTrainer = {
      id: 'npc_1',
      name: 'Giovanni',
      title: 'Boss',
      rank: 'master',
      team: [npcMon],
    };
    const wildMon = makePokemon('wild_1', { nickname: 'Zubat' });
    const p1Mon = makePokemon('p1_pk_1', { nickname: 'Charizard' });
    const p2Mon = makePokemon('p2_pk_1', { nickname: 'Starmie' });

    const doc = buildFreshRoomDocument({
      roomCode: 'ROUTE-1',
      hostId: 'host-1',
      masterUid: 'host-uid',
      trainerName: 'Master',
      trainerRank: 'starter',
      defenseMode: 'videogame',
      patchId: 'patch-1',
      now: 1000,
    });

    doc.players['player-1'] = {
      ...doc.players['host-1']!,
      playerId: 'player-1',
      authUid: 'p1-uid',
      trainerName: 'Red',
      role: 'player',
      team: [p1Mon],
      lastPatchId: 'patch-p1',
    };
    doc.players['player-2'] = {
      ...doc.players['host-1']!,
      playerId: 'player-2',
      authUid: 'p2-uid',
      trainerName: 'Misty',
      role: 'player',
      team: [p2Mon],
      lastPatchId: 'patch-p2',
    };
    doc.wildRoster = [wildMon];
    doc.npcRoster = [npc];

    const mapState = createDefaultRoomMapState(1000);
    mapState.maps[0] = {
      ...mapState.maps[0],
      id: 'map-1',
      tokens: [
        makeToken({
          id: 'tok-p1-trainer',
          kind: 'trainer',
          linkedTrainerPlayerId: 'player-1',
          ownerPlayerId: 'player-1',
        }),
        makeToken({
          id: 'tok-p1-pkmn',
          linkedPokemonRefId: 'player-1:p1_pk_1',
          ownerPlayerId: 'player-1',
        }),
        makeToken({
          id: 'tok-p2-trainer',
          kind: 'trainer',
          linkedTrainerPlayerId: 'player-2',
          ownerPlayerId: 'player-2',
        }),
        makeToken({
          id: 'tok-npc',
          kind: 'npc',
          affiliation: 'npc',
          linkedNpcId: 'npc_1',
        }),
        makeToken({
          id: 'tok-npc-pkmn',
          affiliation: 'enemy',
          linkedPokemonRefId: 'npc:npc_1:npc_pk_1',
        }),
        makeToken({
          id: 'tok-wild',
          affiliation: 'wild',
          linkedPokemonRefId: 'wild:wild_1',
        }),
      ],
    };
    mapState.activeMapId = 'map-1';
    doc.mapState = mapState;

    useRoomStore.setState({
      status: 'connected',
      roomCode: doc.roomCode,
      role,
      playerId: currentPlayerId,
      roomDoc: doc,
      isOnline: true,
    });
  }

  it('dispatches Live Room Master clicks to inspector for players and master tab for NPC/NPC-Pokemon/wild', async () => {
    setupLiveRoom('master', 'host-1');

    await act(async () => {
      root = createRoot(dom.container as unknown as HTMLElement);
      root.render(<MapTab data={MINIMAL_GAME_DATA} />);
    });

    const resolvedById = captured.lastSidebarProps!.resolvedById as Record<
      string,
      ResolvedTokenView
    >;
    const onOpenLinkedSheet = captured.lastSidebarProps!.onOpenLinkedSheet as (
      rv: ResolvedTokenView,
    ) => void;

    // Connected player trainer -> inspector on trainer tab
    await act(async () => {
      onOpenLinkedSheet(resolvedById['tok-p1-trainer']);
    });
    expect(captured.lastInspectorProps?.initialTab).toBe('trainer');
    expect(
      (captured.lastInspectorProps?.player as { playerId: string })?.playerId,
    ).toBe('player-1');
    expect(useGameStore.getState().activeTab).toBe('map');

    // Connected player Pokemon -> inspector on team tab
    await act(async () => {
      onOpenLinkedSheet(resolvedById['tok-p1-pkmn']);
    });
    expect(captured.lastInspectorProps?.initialTab).toBe('team');
    expect(
      (captured.lastInspectorProps?.player as { playerId: string })?.playerId,
    ).toBe('player-1');

    // NPC token -> master tab
    useGameStore.getState().setActiveTab('map');
    await act(async () => {
      onOpenLinkedSheet(resolvedById['tok-npc']);
    });
    expect(useGameStore.getState().activeTab).toBe('master');

    // NPC team Pokemon token -> master tab
    useGameStore.getState().setActiveTab('map');
    await act(async () => {
      onOpenLinkedSheet(resolvedById['tok-npc-pkmn']);
    });
    expect(useGameStore.getState().activeTab).toBe('master');

    // Wild Pokemon token -> master tab
    useGameStore.getState().setActiveTab('map');
    await act(async () => {
      onOpenLinkedSheet(resolvedById['tok-wild']);
    });
    expect(useGameStore.getState().activeTab).toBe('master');
  });

  it('dispatches Live Room player clicks to team only for own tokens and no-ops for other player/NPC/wild tokens', async () => {
    setupLiveRoom('player', 'player-1');

    await act(async () => {
      root = createRoot(dom.container as unknown as HTMLElement);
      root.render(<MapTab data={MINIMAL_GAME_DATA} />);
    });

    const resolvedById = captured.lastSidebarProps!.resolvedById as Record<
      string,
      ResolvedTokenView
    >;
    const onOpenLinkedSheet = captured.lastSidebarProps!.onOpenLinkedSheet as (
      rv: ResolvedTokenView,
    ) => void;

    // Unsupported tokens must NOT jump to team or master
    for (const id of ['tok-p2-trainer', 'tok-npc', 'tok-npc-pkmn', 'tok-wild']) {
      useGameStore.getState().setActiveTab('map');
      await act(async () => {
        onOpenLinkedSheet(resolvedById[id]);
      });
      expect(useGameStore.getState().activeTab).toBe('map');
      expect(captured.lastInspectorProps).toBeNull();
    }

    // Own trainer and Pokemon tokens -> team tab
    for (const id of ['tok-p1-trainer', 'tok-p1-pkmn']) {
      useGameStore.getState().setActiveTab('map');
      await act(async () => {
        onOpenLinkedSheet(resolvedById[id]);
      });
      expect(useGameStore.getState().activeTab).toBe('team');
    }
  });

  it('dispatches offline clicks strictly by role (Master -> master for NPC/wild, team for own; player -> team for own, no-op for NPC/wild)', async () => {
    const npcMon = makePokemon('npc_pk_1', { nickname: 'Persian' });
    const npc: NpcTrainer = {
      id: 'npc_1',
      name: 'Giovanni',
      title: 'Boss',
      rank: 'master',
      team: [npcMon],
    };
    const wildMon = makePokemon('wild_1', { nickname: 'Zubat' });
    const localMon = makePokemon('local_pk_1', { nickname: 'Pikachu' });

    const mapState = createDefaultRoomMapState(1000);
    mapState.maps[0] = {
      ...mapState.maps[0],
      id: 'map-offline',
      tokens: [
        makeToken({
          id: 'tok-local-trainer',
          kind: 'trainer',
          linkedTrainerPlayerId: 'local',
        }),
        makeToken({
          id: 'tok-local-pkmn',
          linkedPokemonRefId: 'local:local_pk_1',
        }),
        makeToken({ id: 'tok-npc', kind: 'npc', linkedNpcId: 'npc_1' }),
        makeToken({
          id: 'tok-npc-pkmn',
          linkedPokemonRefId: 'npc:npc_1:npc_pk_1',
        }),
        makeToken({ id: 'tok-wild', linkedPokemonRefId: 'wild:wild_1' }),
      ],
    };
    mapState.activeMapId = 'map-offline';

    useGameStore.setState({
      uiRole: 'player',
      activeTab: 'map',
      trainer: makeTrainer({ name: 'Ash' }),
      team: [localMon],
      wildRoster: [wildMon],
      npcRoster: [npc],
      mapState,
    });

    await act(async () => {
      root = createRoot(dom.container as unknown as HTMLElement);
      root.render(<MapTab data={MINIMAL_GAME_DATA} />);
    });

    let resolvedById = captured.lastSidebarProps!.resolvedById as Record<
      string,
      ResolvedTokenView
    >;
    let onOpenLinkedSheet = captured.lastSidebarProps!.onOpenLinkedSheet as (
      rv: ResolvedTokenView,
    ) => void;

    // Offline player: NPC, NPC Pokemon, wild -> no-op
    for (const id of ['tok-npc', 'tok-npc-pkmn', 'tok-wild']) {
      useGameStore.getState().setActiveTab('map');
      await act(async () => {
        onOpenLinkedSheet(resolvedById[id]);
      });
      expect(useGameStore.getState().activeTab).toBe('map');
    }

    // Offline player: own trainer & Pokemon -> team
    for (const id of ['tok-local-trainer', 'tok-local-pkmn']) {
      useGameStore.getState().setActiveTab('map');
      await act(async () => {
        onOpenLinkedSheet(resolvedById[id]);
      });
      expect(useGameStore.getState().activeTab).toBe('team');
    }

    // Switch to offline Master
    await act(async () => {
      useGameStore.setState({ uiRole: 'master', activeTab: 'map' });
    });

    resolvedById = captured.lastSidebarProps!.resolvedById as Record<
      string,
      ResolvedTokenView
    >;
    onOpenLinkedSheet = captured.lastSidebarProps!.onOpenLinkedSheet as (
      rv: ResolvedTokenView,
    ) => void;

    // Offline Master: NPC, NPC Pokemon, wild -> master
    for (const id of ['tok-npc', 'tok-npc-pkmn', 'tok-wild']) {
      useGameStore.getState().setActiveTab('map');
      await act(async () => {
        onOpenLinkedSheet(resolvedById[id]);
      });
      expect(useGameStore.getState().activeTab).toBe('master');
    }

    // Offline Master: own trainer & Pokemon -> team
    for (const id of ['tok-local-trainer', 'tok-local-pkmn']) {
      useGameStore.getState().setActiveTab('map');
      await act(async () => {
        onOpenLinkedSheet(resolvedById[id]);
      });
      expect(useGameStore.getState().activeTab).toBe('team');
    }
  });
});
