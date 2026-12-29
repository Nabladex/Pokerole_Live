import {
  act,
  isValidElement,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  calculateDerivedStats,
  createPokemonFromSpecies,
  generateWildPokemon,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import { MAX_NPC_NOTES_LENGTH } from '../../services/roomHelpers/normalize';
import type { NpcTrainer, PokemonSpecies } from '../../types';
import { useGameStore } from '../../store/useGameStore';
import {
  NpcEditorPanel,
  type NpcEditorPanelProps,
} from './NpcEditorPanel';
import {
  NpcRosterPanel,
  type NpcRosterPanelProps,
} from './NpcRosterPanel';
import {
  ToolkitGeneratorsPanel,
  type ToolkitGeneratorsPanelProps,
} from './ToolkitGeneratorsPanel';
import useMasterTabControllerSource from './useMasterTabController.ts?raw';

const PIKACHU_SPECIES: PokemonSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 3,
  attributes: {
    strength: { min: 1, max: 4 },
    dexterity: { min: 2, max: 5 },
    vitality: { min: 1, max: 4 },
    special: { min: 2, max: 5 },
    insight: { min: 1, max: 4 },
  },
  suggestedRank: 'starter',
  evolutiveStage: 'First',
  evolutionInfoIt: '',
  heightM: 0.4,
  weightKg: 6.0,
  abilities: ['static'],
  descriptionIt: 'Test species.',
  learnset: [
    { moveId: 'thunder-shock', rank: 'starter' },
    { moveId: 'quick-attack', rank: 'starter' },
  ],
};

const ONIX_SPECIES: PokemonSpecies = {
  id: 'onix',
  dexNumber: 95,
  name: 'Onix',
  types: ['Rock', 'Ground'],
  baseHp: 4,
  attributes: {
    strength: { min: 2, max: 5 },
    dexterity: { min: 1, max: 4 },
    vitality: { min: 3, max: 6 },
    special: { min: 1, max: 3 },
    insight: { min: 1, max: 4 },
  },
  suggestedRank: 'rookie',
  evolutiveStage: 'First',
  evolutionInfoIt: '',
  heightM: 8.8,
  weightKg: 210.0,
  abilities: ['rock-head'],
  descriptionIt: 'Test species.',
  learnset: [{ moveId: 'tackle', rank: 'starter' }],
};

const TEST_GAME_DATA: GameData = {
  pokedex: [PIKACHU_SPECIES, ONIX_SPECIES],
  speciesMap: {
    pikachu: PIKACHU_SPECIES,
    onix: ONIX_SPECIES,
  },
  moves: [],
  movesMap: {
    'thunder-shock': {
      id: 'thunder-shock',
      name: 'Tuonoshock',
      type: 'Electric',
      category: 'Special',
      power: 2,
      accuracy: { attribute: 'dexterity', skill: 'channel' },
      accuracySkills: ['channel'],
      damagePool: 'special',
      target: 'Foe',
      priority: 0,
      addedEffects: [],
      descriptionIt: '',
    },
    'quick-attack': {
      id: 'quick-attack',
      name: 'Attacco Rapido',
      type: 'Normal',
      category: 'Physical',
      power: 2,
      accuracy: { attribute: 'dexterity', skill: 'brawl' },
      accuracySkills: ['brawl'],
      damagePool: 'strength',
      target: 'Foe',
      priority: 1,
      addedEffects: [],
      descriptionIt: '',
    },
    tackle: {
      id: 'tackle',
      name: 'Azione',
      type: 'Normal',
      category: 'Physical',
      power: 2,
      accuracy: { attribute: 'dexterity', skill: 'brawl' },
      accuracySkills: ['brawl'],
      damagePool: 'strength',
      target: 'Foe',
      priority: 0,
      addedEffects: [],
      descriptionIt: '',
    },
  } as unknown as GameData['movesMap'],
  abilities: [],
  abilitiesMap: {},
  items: [],
  itemsMap: {},
  typeChart: {
    Electric: { nameIt: 'Elettro', strongAgainst: [], weakAgainst: [], immuneTo: [] },
    Rock: { nameIt: 'Roccia', strongAgainst: [], weakAgainst: [], immuneTo: [] },
    Ground: { nameIt: 'Terra', strongAgainst: [], weakAgainst: [], immuneTo: [] },
    Normal: { nameIt: 'Normale', strongAgainst: [], weakAgainst: [], immuneTo: [] },
  } as unknown as GameData['typeChart'],
};

type ButtonElement = ReactElement<{
  children?: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
}>;

function extractText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(extractText).join(' ');
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return extractText(node.props.children);
  }
  return '';
}

function collectButtons(node: ReactNode, out: ButtonElement[] = []): ButtonElement[] {
  if (Array.isArray(node)) {
    for (const child of node) collectButtons(child, out);
    return out;
  }
  if (!isValidElement<{ children?: ReactNode }>(node)) return out;
  if (node.type === 'button') {
    out.push(node as ButtonElement);
  }
  collectButtons(node.props.children, out);
  return out;
}

const initialStoreState = useGameStore.getState();

afterEach(() => {
  useGameStore.setState(initialStoreState, true);
});

describe('NpcEditorPanel inline Pokémon picker & notes', () => {
  const makeEditorProps = (
    overrides: Partial<NpcEditorPanelProps> = {},
  ): NpcEditorPanelProps => ({
    data: TEST_GAME_DATA,
    editingNpcId: null,
    handleAddNpcInlinePokemon: vi.fn(async () => true),
    handleResetNpcEditor: vi.fn(),
    handleSaveNpcEditor: vi.fn(async () => {}),
    isActionBusy: () => false,
    npcAvatarUrl: '',
    npcDraftTeam: [],
    npcInlineAdderFocusNonce: 0,
    npcName: 'Brock',
    npcNotes: '',
    npcRank: 'standard',
    npcTitle: 'Capopalestra',
    preview: null,
    setNpcAvatarUrl: vi.fn(),
    setNpcDraftTeam: vi.fn(),
    setNpcName: vi.fn(),
    setNpcNotes: vi.fn(),
    setNpcRank: vi.fn(),
    setNpcTitle: vi.fn(),
    ...overrides,
  });

  it('renders inline species picker, rank defaulting to npcRank, archetype selector, nickname input, and notes textarea', () => {
    const html = renderToStaticMarkup(
      <NpcEditorPanel
        {...makeEditorProps({
          npcRank: 'advanced',
          npcNotes: 'Ama le rocce antiche',
        })}
      />,
    );

    expect(html).toContain('Specie Pokémon PNG');
    expect(html).toContain('id="npc-inline-species-search"');
    expect(html).toContain('id="npc-inline-rank"');
    expect(html).toContain('id="npc-inline-archetype"');
    expect(html).toContain('id="npc-inline-nickname"');
    expect(html).toContain('Aggiungi alla Squadra');
    expect(html).toContain('Note o tratto narrativo PNG');
    expect(html).toContain('Ama le rocce antiche');
    // Empty-state copy points to inline picker & narrative NPC saving, not Accordion 2
    expect(html).toContain('selettore Pokémon qui sopra');
    expect(html).not.toContain('Pokémon Selvatici &amp; Habitat');
    // Secondary preview button hidden when preview is null
    expect(html).not.toContain('Aggiungi Anteprima Corrente');
  });

  it('shows secondary Aggiungi Anteprima Corrente button when preview is non-null', () => {
    const preview = createPokemonFromSpecies(
      PIKACHU_SPECIES,
      'rookie',
      TEST_GAME_DATA.movesMap,
      { nickname: 'Pikachu Selvatico' },
    );
    const html = renderToStaticMarkup(
      <NpcEditorPanel {...makeEditorProps({ preview })} />,
    );

    expect(html).toContain('Aggiungi Anteprima Corrente (Pikachu Selvatico)');
  });

  it('pairs aria-expanded with conditional aria-controls matching the inline Pokemon picker id only while open', () => {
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
        this.childNodes = val
          ? [new MiniText(String(val), this.ownerDocument)]
          : [];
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
    class MiniIFrameElement extends MiniElement {}
    class MiniDocument extends MiniNode {
      body: MiniElement;
      documentElement: MiniElement;
      defaultView: unknown = null;
      activeElement: MiniElement | null = null;
      constructor() {
        super(9, '#document', null as unknown as MiniDocument);
        this.ownerDocument = this;
        this.documentElement = new MiniElement('html', this);
        this.body = new MiniElement('body', this);
        this.documentElement.appendChild(this.body);
      }
      createElement(tag: string): MiniElement {
        return new MiniElement(tag, this);
      }
      createElementNS(_ns: string, tag: string): MiniElement {
        return new MiniElement(tag, this);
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

    const g = globalThis as Record<string, unknown>;
    const prev = {
      window: g.window,
      document: g.document,
      Node: g.Node,
      Element: g.Element,
      HTMLElement: g.HTMLElement,
      HTMLIFrameElement: g.HTMLIFrameElement,
      IS_REACT_ACT_ENVIRONMENT: g.IS_REACT_ACT_ENVIRONMENT,
    };
    const doc = new MiniDocument();
    const win = {
      document: doc,
      addEventListener: () => {},
      removeEventListener: () => {},
      navigator: { userAgent: 'vitest' },
      HTMLIFrameElement: MiniIFrameElement,
    };
    doc.defaultView = win;
    g.window = win;
    g.document = doc;
    g.Node = MiniNode;
    g.Element = MiniElement;
    g.HTMLElement = MiniElement;
    g.HTMLIFrameElement = MiniIFrameElement;
    g.IS_REACT_ACT_ENVIRONMENT = true;

    const findElements = (
      root: MiniNode,
      predicate: (el: MiniElement) => boolean,
    ): MiniElement[] => {
      const out: MiniElement[] = [];
      const visit = (node: MiniNode) => {
        if (node instanceof MiniElement && predicate(node)) out.push(node);
        for (const child of node.childNodes) visit(child);
      };
      visit(root);
      return out;
    };

    const container = doc.createElement('div');
    doc.body.appendChild(container);
    let root: Root | null = null;
    try {
      act(() => {
        root = createRoot(container as unknown as Element);
        root.render(<NpcEditorPanel {...makeEditorProps()} />);
      });

      const toggleBtn = findElements(
        container,
        (el) =>
          el.tagName === 'BUTTON' && el.getAttribute('aria-expanded') !== null,
      )[0];
      expect(toggleBtn).toBeDefined();
      expect(toggleBtn!.getAttribute('aria-expanded')).toBe('true');
      expect(toggleBtn!.getAttribute('aria-controls')).toBe(
        'npc-inline-pokemon-adder',
      );
      expect(
        findElements(
          container,
          (el) => el.getAttribute('id') === 'npc-inline-pokemon-adder',
        ),
      ).toHaveLength(1);

      const propsKey = Object.keys(toggleBtn!).find((k) =>
        k.startsWith('__reactProps$'),
      );
      const getOnClick = () =>
        ((toggleBtn as unknown as Record<string, Record<string, unknown>>)[
          propsKey!
        ]?.onClick as (() => void) | undefined);

      // Collapse: aria-controls must be removed so no dangling ID remains
      act(() => {
        getOnClick()?.();
      });
      expect(toggleBtn!.getAttribute('aria-expanded')).toBe('false');
      expect(toggleBtn!.getAttribute('aria-controls')).toBeNull();
      expect(
        findElements(
          container,
          (el) => el.getAttribute('id') === 'npc-inline-pokemon-adder',
        ),
      ).toHaveLength(0);

      // Re-open: aria-controls matches the mounted picker container again
      act(() => {
        getOnClick()?.();
      });
      expect(toggleBtn!.getAttribute('aria-expanded')).toBe('true');
      expect(toggleBtn!.getAttribute('aria-controls')).toBe(
        'npc-inline-pokemon-adder',
      );
      expect(
        findElements(
          container,
          (el) => el.getAttribute('id') === 'npc-inline-pokemon-adder',
        ),
      ).toHaveLength(1);
    } finally {
      act(() => {
        root?.unmount();
      });
      g.window = prev.window;
      g.document = prev.document;
      g.Node = prev.Node;
      g.Element = prev.Element;
      g.HTMLElement = prev.HTMLElement;
      g.HTMLIFrameElement = prev.HTMLIFrameElement;
      g.IS_REACT_ACT_ENVIRONMENT = prev.IS_REACT_ACT_ENVIRONMENT;
    }
  });

  it('generates Corebook v3.0 ITA Pokémon via generateWildPokemon with uncatchable tag and derived HP', () => {
    const generated = generateWildPokemon(ONIX_SPECIES, 'standard', TEST_GAME_DATA.movesMap, {
      archetype: 'tank',
      nickname: 'Onix di Brock',
      defenseMode: 'videogame',
    });
    const derived = calculateDerivedStats(generated, ONIX_SPECIES, 'videogame');

    expect(generated.rank).toBe('standard');
    expect(generated.nickname).toBe('Onix di Brock');
    expect(generated.currentHp).toBe(derived.maxHp);
    expect(generated.knownMoveIds.length).toBeGreaterThan(0);

    // Controller handler wires ensureSpeciesDetails, resolveSpeciesWithDetails, generateWildPokemon, and uncatchable tag
    expect(useMasterTabControllerSource).toContain('handleAddNpcInlinePokemon');
    expect(useMasterTabControllerSource).toContain("specialWildTag: 'uncatchable'");
    expect(useMasterTabControllerSource).toContain("else if (section === 'npc-editor')");
  });
});

describe('NpcRosterPanel always-visible + Pokémon action, notes, and empty-team Arena guard', () => {
  const makeRosterProps = (
    overrides: Partial<NpcRosterPanelProps> = {},
  ): NpcRosterPanelProps => ({
    activeDefenseMode: 'videogame',
    activeNpcRoster: [],
    data: TEST_GAME_DATA,
    deployMultiFormationToArena: vi.fn(async () => true),
    editingNpcId: null,
    getLiveError: (fallback) => fallback,
    handleResetNpcEditor: vi.fn(),
    handleStartEditNpc: vi.fn(),
    isActionBusy: () => false,
    isLive: false,
    preview: null,
    removeNpcTrainer: vi.fn(),
    removeRoomNpcTrainer: vi.fn(async () => true),
    runBusyAction: vi.fn(async (_key, fn) => fn()),
    saveNpcTrainer: vi.fn(),
    saveRoomNpcTrainer: vi.fn(async () => true),
    sendWildToArenaCore: vi.fn(async () => true),
    setNpcSubTab: vi.fn(),
    showMasterToast: vi.fn(),
    ...overrides,
  });

  it('shows + Pokémon even when preview is null, calls handleStartEditNpc with focusAdder, and renders notes', () => {
    const handleStartEditNpc = vi.fn();
    const npc: NpcTrainer = {
      id: 'npc-1',
      name: 'Brock',
      title: 'Capopalestra',
      rank: 'standard',
      notes: 'Sempre calmo e metodico',
      team: [
        createPokemonFromSpecies(
          ONIX_SPECIES,
          'standard',
          TEST_GAME_DATA.movesMap,
        ),
      ],
    };

    const props = makeRosterProps({
      activeNpcRoster: [npc],
      preview: null,
      handleStartEditNpc,
    });
    const html = renderToStaticMarkup(<NpcRosterPanel {...props} />);
    expect(html).toContain('+ Pokémon');
    expect(html).not.toContain('+ Anteprima');
    expect(html).toContain('Sempre calmo e metodico');

    const tree = NpcRosterPanel(props);
    const buttons = collectButtons(tree);
    const addBtn = buttons.find((b) =>
      extractText(b.props.children).includes('+ Pokémon'),
    );
    expect(addBtn).toBeDefined();
    addBtn?.props.onClick?.();
    expect(handleStartEditNpc).toHaveBeenCalledWith(npc, { focusAdder: true });
  });

  it('keeps empty-team Arena deployment guard toast for narrative NPCs with zero Pokémon', async () => {
    const showMasterToast = vi.fn();
    const sendWildToArenaCore = vi.fn(async () => true);
    const narrativeNpc: NpcTrainer = {
      id: 'npc-civilian',
      name: 'Prof. Elm',
      title: 'Ricercatore',
      rank: 'starter',
      notes: 'Distribuisce gli starter a Borgo Foglianova',
      team: [],
    };

    const props = makeRosterProps({
      activeNpcRoster: [narrativeNpc],
      showMasterToast,
      sendWildToArenaCore,
    });
    const tree = NpcRosterPanel(props);
    const buttons = collectButtons(tree);
    const deployBtn = buttons.find((b) =>
      extractText(b.props.children).includes('Schiera in Arena (1v1)'),
    );
    expect(deployBtn).toBeDefined();
    await deployBtn?.props.onClick?.();

    expect(sendWildToArenaCore).not.toHaveBeenCalled();
    expect(showMasterToast).toHaveBeenCalledWith(
      'Impossibile schierare Prof. Elm: la squadra PNG è vuota.',
      'error',
    );
  });
});

describe('ToolkitGeneratorsPanel direct handoff to NPC editor', () => {
  it('resets draft, copies fullName/roleIt/traitIt into npcName/npcTitle/npcNotes, and opens npc-editor', () => {
    const handleResetNpcEditor = vi.fn();
    const setNpcName = vi.fn();
    const setNpcTitle = vi.fn();
    const setNpcNotes = vi.fn();
    const openMasterSection = vi.fn();
    const showMasterToast = vi.fn();

    const props: ToolkitGeneratorsPanelProps = {
      activeSceneClock: initialStoreState.sceneClock,
      appendCombatLog: vi.fn(),
      appendRoomLog: vi.fn(async () => true),
      data: TEST_GAME_DATA,
      getLiveError: (fallback) => fallback,
      handleExecuteGroupReward: vi.fn(async () => {}),
      handleResetNpcEditor,
      isActionBusy: () => false,
      isLive: false,
      lootRank: 'rookie',
      lootResult: null,
      openMasterSection,
      quickNpcCat: 'any',
      quickNpcResult: {
        category: 'leader',
        fullName: 'Lorenzo Valli',
        roleIt: 'Capopalestra',
        traitIt: 'Colleziona antiche bussole di ottone',
        summaryIt: 'Lorenzo Valli — Capopalestra',
      },
      runBusyAction: vi.fn(async (_key, fn) => fn()),
      secretLabel: '',
      secretPool: 4,
      secretRolls: [],
      setLootRank: vi.fn(),
      setLootResult: vi.fn(),
      setNpcName,
      setNpcNotes,
      setNpcTitle,
      setQuickNpcCat: vi.fn(),
      setQuickNpcResult: vi.fn(),
      setSecretLabel: vi.fn(),
      setSecretPool: vi.fn(),
      setSecretRolls: vi.fn(),
      setTravelEnvFilter: vi.fn(),
      setTravelResult: vi.fn(),
      showMasterToast,
      travelEnvFilter: 'any',
      travelResult: null,
    };

    const tree = ToolkitGeneratorsPanel(props);
    const buttons = collectButtons(tree);
    const handoffBtn = buttons.find((b) =>
      extractText(b.props.children).includes('Usa in Nuovo PNG'),
    );
    expect(handoffBtn).toBeDefined();
    handoffBtn?.props.onClick?.();

    expect(handleResetNpcEditor).toHaveBeenCalledTimes(1);
    expect(setNpcName).toHaveBeenCalledWith('Lorenzo Valli');
    expect(setNpcTitle).toHaveBeenCalledWith('Capopalestra');
    expect(setNpcNotes).toHaveBeenCalledWith('Colleziona antiche bussole di ottone');
    expect(openMasterSection).toHaveBeenCalledWith('npc-editor');
    expect(showMasterToast).toHaveBeenCalledTimes(1);
  });
});

describe('useGameStore NPC notes JSON snapshot round-trip and legacy compatibility', () => {
  it('persists trimmed/capped notes on JSON export/import and loads legacy NPCs without notes', () => {
    const store = useGameStore.getState();
    store.saveNpcTrainer({
      id: 'npc-narrative',
      name: 'Nonna Ada',
      title: 'Civile',
      rank: 'starter',
      notes: 'Conosce la leggenda del lago',
      team: [],
    });

    const exported = useGameStore.getState().exportStateJson();
    const parsed = JSON.parse(exported) as {
      npcRoster?: Array<Record<string, unknown>>;
    };
    parsed.npcRoster = [
      ...(parsed.npcRoster ?? []),
      {
        id: 'npc-legacy-no-notes',
        name: 'Vecchio Pescatore',
        title: 'Pescatore',
        rank: 'rookie',
        team: [],
      },
      {
        id: 'npc-overlong-notes',
        name: 'Cronista',
        title: 'Esperto',
        rank: 'standard',
        notes: `  ${'X'.repeat(MAX_NPC_NOTES_LENGTH + 50)}  `,
        team: [],
      },
    ];

    useGameStore.setState(initialStoreState, true);
    const imported = useGameStore.getState().importStateJson(JSON.stringify(parsed));
    expect(imported.ok).toBe(true);

    const roster = useGameStore.getState().npcRoster;
    const narrative = roster.find((n) => n.id === 'npc-narrative');
    const legacy = roster.find((n) => n.id === 'npc-legacy-no-notes');
    const overlong = roster.find((n) => n.id === 'npc-overlong-notes');

    expect(narrative?.notes).toBe('Conosce la leggenda del lago');
    expect(narrative?.team).toEqual([]);
    expect(legacy).toBeDefined();
    expect('notes' in (legacy ?? {})).toBe(false);
    expect(overlong?.notes).toBe('X'.repeat(MAX_NPC_NOTES_LENGTH));
  });
});
