import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  RANK_CONFIGS,
  RANK_ORDER,
  STATUS_LABELS_IT,
  calculateDerivedStats,
  createPokemonFromSpecies,
} from '../../engine';
import type { GameData } from '../../hooks/useGameData';
import type { RoomPlayerEntry } from '../../services/roomHelpers';
import type { PokemonSpecies } from '../../types';
import wildHabitatPanelSource from './WildHabitatPanel.tsx?raw';
import useMasterTabControllerSource from './useMasterTabController.ts?raw';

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

import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import { MasterPlayerInspectorDialog } from '../MasterPlayerInspectorDialog';
import {
  MasterStickyHeader,
  type MasterStickyHeaderProps,
} from './MasterStickyHeader';
import {
  PlayersRewardsPanel,
  type PlayersRewardsPanelProps,
} from './PlayersRewardsPanel';
import {
  PlayersRosterPanel,
  type PlayersRosterPanelProps,
} from './PlayersRosterPanel';
import {
  WildHabitatPanel,
  type WildHabitatPanelProps,
} from './WildHabitatPanel';
import {
  MASTER_TOAST_AUTO_DISMISS_MS,
  setPendingInspectorPokemonKey,
  useMasterTabController,
  type MasterTabCtx,
} from './useMasterTabController';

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
  learnset: [],
};

const BULBASAUR_SPECIES: PokemonSpecies = {
  id: 'bulbasaur',
  dexNumber: 1,
  name: 'Bulbasaur',
  types: ['Grass', 'Poison'],
  baseHp: 4,
  attributes: {
    strength: { min: 1, max: 4 },
    dexterity: { min: 1, max: 4 },
    vitality: { min: 2, max: 5 },
    special: { min: 2, max: 5 },
    insight: { min: 2, max: 5 },
  },
  suggestedRank: 'starter',
  evolutiveStage: 'First',
  evolutionInfoIt: '',
  heightM: 0.7,
  weightKg: 6.9,
  abilities: ['overgrow'],
  descriptionIt: 'Test species.',
  learnset: [],
};

const TEST_GAME_DATA: GameData = {
  pokedex: [PIKACHU_SPECIES, BULBASAUR_SPECIES],
  speciesMap: {
    pikachu: PIKACHU_SPECIES,
    bulbasaur: BULBASAUR_SPECIES,
  },
  moves: [],
  movesMap: {},
  typeChart: {} as GameData['typeChart'],
  abilities: [],
  abilitiesMap: {},
  items: [
    {
      id: 'super-potion',
      nameIt: 'Superpozione',
      category: 'healing',
      price: 700,
      effectIt: 'Cura 4 PS.',
    },
    {
      id: 'poke-ball',
      nameIt: 'Poké Ball',
      category: 'pokeball',
      price: 200,
      effectIt: 'Cattura Pokémon selvatici.',
    },
  ],
  itemsMap: {
    'super-potion': {
      id: 'super-potion',
      nameIt: 'Superpozione',
      category: 'healing',
      price: 700,
      effectIt: 'Cura 4 PS.',
    },
    'poke-ball': {
      id: 'poke-ball',
      nameIt: 'Poké Ball',
      category: 'pokeball',
      price: 200,
      effectIt: 'Cattura Pokémon selvatici.',
    },
  },
};

function makeParticipant(
  playerId: string,
  trainerName: string,
  role: 'master' | 'player' = 'player',
): RoomPlayerEntry {
  const firstMon = createPokemonFromSpecies(PIKACHU_SPECIES, 'starter', {}, {
    nickname: 'Sparky',
  });
  firstMon.instanceId = `${playerId}-pkmn-1`;
  firstMon.statuses = [
    { id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 },
    { id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 },
  ];

  const secondMon = createPokemonFromSpecies(BULBASAUR_SPECIES, 'rookie', {}, {
    nickname: 'Sprout',
  });
  secondMon.instanceId = `${playerId}-pkmn-2`;

  return {
    playerId,
    trainerName,
    role,
    trainerRank: 'starter',
    money: 1500,
    inventory: {},
    team: [firstMon, secondMon],
    pcBox: [],
    joinedAt: 1,
    updatedAt: 1,
    lastPatchId: '',
  };
}

const initialGameState = useGameStore.getState();
const initialRoomState = useRoomStore.getState();

afterEach(() => {
  setPendingInspectorPokemonKey(null);
  useGameStore.setState(initialGameState, true);
  useRoomStore.setState(initialRoomState, true);
});

describe('Master panel quick wins and floating toast', () => {
  it('renders masterToast in a fixed viewport overlay with pointer-events-none wrapper and pointer-events-auto card', () => {
    const baseProps: MasterStickyHeaderProps = {
      collapseAllAccordions: vi.fn(),
      expandAllAccordions: vi.fn(),
      getLiveError: (fallback) => fallback,
      isActionBusy: () => false,
      isLive: true,
      masterToast: { kind: 'ok', text: '+₽500 assegnati a Red.' },
      openHelpDialog: vi.fn(),
      roomCode: 'LIVE42',
      roomHideEnemyDetails: false,
      roomParticipants: [],
      runBusyAction: vi.fn(async (_k, fn) => fn()),
      setMasterToast: vi.fn(),
      setRoomDialogOpen: vi.fn(),
      setRoomHideEnemyDetails: vi.fn(async () => true),
      showMasterToast: vi.fn(),
    };

    const okHtml = renderToStaticMarkup(<MasterStickyHeader {...baseProps} />);
    expect(okHtml).toContain('pointer-events-none fixed inset-x-3 bottom-4 z-50');
    expect(okHtml).toContain('sm:right-5 sm:bottom-5 sm:justify-end');
    expect(okHtml).toContain('pointer-events-auto');
    expect(okHtml).toContain('role="status"');
    expect(okHtml).toContain('+₽500 assegnati a Red.');

    const errHtml = renderToStaticMarkup(
      <MasterStickyHeader
        {...baseProps}
        masterToast={{ kind: 'error', text: 'Errore di rete.' }}
      />,
    );
    expect(errHtml).toContain('role="alert"');
    expect(errHtml).toContain('aria-live="assertive"');
    expect(errHtml).toContain('Errore di rete.');
  });

  it('auto-dismisses success toasts after a short delay while keeping error toasts persistent in useMasterTabController', () => {
    expect(MASTER_TOAST_AUTO_DISMISS_MS).toBeGreaterThanOrEqual(3000);
    expect(MASTER_TOAST_AUTO_DISMISS_MS).toBeLessThanOrEqual(6000);
    expect(useMasterTabControllerSource).toContain(
      "if (!masterToast || masterToast.kind === 'error') return undefined;",
    );
    expect(useMasterTabControllerSource).toContain(
      'const timer = setTimeout(() => {',
    );
  });

  it('opens the scene accordion by default offline and the players accordion by default in live rooms', () => {
    let offlineCtx: MasterTabCtx | null = null;
    function OfflineHarness() {
      offlineCtx = useMasterTabController(TEST_GAME_DATA);
      return null;
    }

    renderToStaticMarkup(<OfflineHarness />);
    expect(offlineCtx).not.toBeNull();
    expect(offlineCtx!.openAccordions.scene).toBe(true);
    expect(offlineCtx!.openAccordions.players).toBe(false);

    useRoomStore.setState({
      status: 'connected',
      roomCode: 'ROOM99',
      role: 'master',
      playerId: 'p-gm',
      roomDoc: {
        roomCode: 'ROOM99',
        hostId: 'p-gm',
        createdAt: 1,
        updatedAt: 1,
        defenseMode: 'videogame',
        weather: 'none',
        hideEnemyDetails: false,
        players: {
          'p-red': makeParticipant('p-red', 'Red', 'player'),
        },
        wildRoster: [],
        npcRoster: [],
        arena: useGameStore.getState().arena,
        combatLog: [],
        activeContest: null,
        sceneClock: useGameStore.getState().sceneClock,
      } as unknown as NonNullable<ReturnType<typeof useRoomStore.getState>['roomDoc']>,
    });

    let liveCtx: MasterTabCtx | null = null;
    function LiveHarness() {
      liveCtx = useMasterTabController(TEST_GAME_DATA);
      return null;
    }

    renderToStaticMarkup(<LiveHarness />);
    expect(liveCtx).not.toBeNull();
    expect(liveCtx!.isLive).toBe(true);
    expect(liveCtx!.openAccordions.players).toBe(true);
    expect(liveCtx!.openAccordions.scene).toBe(false);
  });

  it('renders a Rango selector and compact inline encounter preview card in WildHabitatPanel without forcing a tab jump on roll', () => {
    const preview = createPokemonFromSpecies(PIKACHU_SPECIES, 'standard', {}, {
      nickname: 'Pikachu Selvatico',
    });
    preview.isAlpha = true;
    const previewDerived = calculateDerivedStats(
      preview,
      PIKACHU_SPECIES,
      'videogame',
    );

    const props: WildHabitatPanelProps = {
      activeDefenseMode: 'videogame',
      data: TEST_GAME_DATA,
      deployMultiFormationToArena: vi.fn(async () => true),
      handleSaveWild: vi.fn(async () => true),
      handleSendWildToArena: vi.fn(async () => true),
      hordeCount: 3,
      isActionBusy: () => false,
      preview,
      previewDerived,
      previewSpecies: PIKACHU_SPECIES,
      rank: 'standard',
      runBusyAction: vi.fn(async (_k, fn) => fn()),
      savedNotice: null,
      saveWildBatch: vi.fn(async () => true),
      selectedHabitat: 'forest',
      setHordeCount: vi.fn(),
      setIsAlpha: vi.fn(),
      setPreview: vi.fn(),
      setRank: vi.fn(),
      setSavedNotice: vi.fn(),
      setSelectedHabitat: vi.fn(),
      setSpecialWildTag: vi.fn(),
      setSpeciesId: vi.fn(),
      setWildSubTab: vi.fn(),
      showMasterToast: vi.fn(),
      speciesId: 'pikachu',
    };

    const html = renderToStaticMarkup(<WildHabitatPanel {...props} />);
    expect(html).toContain('aria-label="Rango Incontro Habitat"');
    for (const r of RANK_ORDER) {
      expect(html).toContain(`Rango: ${RANK_CONFIGS[r].nameIt}`);
    }
    expect(html).toContain('aria-label="Anteprima incontro habitat"');
    expect(html).toContain('Pikachu Selvatico');
    expect(html).toContain('ALFA');
    expect(html).toContain('Rigenera');
    expect(html).toContain('Salva');
    expect(html).toContain('Invia in Arena');
    expect(html).toContain('Personalizza');

    // Rolling a habitat encounter must not force setWildSubTab('manual')
    const rollFnMatch =
      /const handleRollHabitatEncounter = \(\) => \{[\s\S]*?\n  \};/.exec(
        wildHabitatPanelSource,
      );
    expect(rollFnMatch).not.toBeNull();
    expect(rollFnMatch![0]).not.toContain("setWildSubTab('manual')");
  });

function findElements(
  node: ReactNode,
  predicate: (el: ReactElement<Record<string, unknown>>) => boolean,
  acc: Array<ReactElement<Record<string, unknown>>> = [],
): Array<ReactElement<Record<string, unknown>>> {
  if (!node || typeof node === 'boolean' || typeof node === 'string' || typeof node === 'number') {
    return acc;
  }
  if (Array.isArray(node)) {
    for (const child of node) {
      findElements(child, predicate, acc);
    }
    return acc;
  }
  if (isValidElement(node)) {
    const el = node as ReactElement<Record<string, unknown>>;
    if (predicate(el)) {
      acc.push(el);
    }
    if (el.props && 'children' in el.props) {
      findElements(el.props.children as ReactNode, predicate, acc);
    }
  }
  return acc;
}

function makeRosterProps(
  overrides: Partial<PlayersRosterPanelProps> = {},
): PlayersRosterPanelProps {
  const player = makeParticipant('p-red', 'Red', 'player');
  return {
    activeDefenseMode: 'videogame',
    data: TEST_GAME_DATA,
    deployTwoAlliesToArena: vi.fn(async () => {}),
    getLiveError: (fallback) => fallback,
    grantRoomPlayerReward: vi.fn(async () => true),
    handleToggleLockPokedex: vi.fn(async () => {}),
    isActionBusy: () => false,
    isLive: true,
    livingParticipantPokemonCount: 2,
    lockManualPokedexAdd: false,
    masterUpdateRoomPlayerTrainer: vi.fn(async () => ({ ok: true })),
    rewardItemId: 'super-potion',
    rewardItemQty: 2,
    roomParticipants: [player],
    runBusyAction: vi.fn(async (_k, fn) => fn()),
    setActiveTab: vi.fn(),
    setInspectorTarget: vi.fn(),
    setRewardItemId: vi.fn(),
    setRewardItemQty: vi.fn(),
    setRoomAttacker: vi.fn(async () => true),
    setRoomDefender: vi.fn(async () => true),
    setRoomDialogOpen: vi.fn(),
    showMasterToast: vi.fn(),
    updateRoomPokemon: vi.fn(async () => true),
    ...overrides,
  };
}

function renderRosterTree(props: PlayersRosterPanelProps): ReactNode {
  let tree: ReactNode = null;
  function Harness() {
    tree = PlayersRosterPanel(props);
    return null;
  }
  renderToStaticMarkup(<Harness />);
  return tree;
}

  it('displays the resolved quick-gift item name with tooltip, status pills, and clickable Pokémon rows in PlayersRosterPanel', () => {
    const props = makeRosterProps();

    const html = renderToStaticMarkup(<PlayersRosterPanel {...props} />);
    expect(html).toContain('+2× Superpozione');
    expect(html).toContain('title="Assegna +2× Superpozione a Red"');
    expect(html).not.toContain('+2× Oggetto');
    expect(html).toContain(STATUS_LABELS_IT.paralysis);
    expect(html).toContain(STATUS_LABELS_IT.burn1);
    expect(html).toContain('title="Ispeziona Sparky di Red"');
    expect(html).toContain('title="Ispeziona Sprout di Red"');
  });

  it('renders the inline quick-reward bar in PlayersRosterPanel, updates item and clamped quantity, and removes the duplicate enemy visibility toggle', () => {
    const setRewardItemId = vi.fn();
    const setRewardItemQty = vi.fn();
    const props = makeRosterProps({
      rewardItemId: 'super-potion',
      rewardItemQty: 2,
      setRewardItemId,
      setRewardItemQty,
    });

    const html = renderToStaticMarkup(<PlayersRosterPanel {...props} />);
    expect(html).toContain('id="roster-quick-reward-item"');
    expect(html).toContain('aria-label="Quantità oggetto ricompensa rapida"');
    expect(html).toContain('Superpozione');
    expect(html).toContain('Poké Ball');
    expect(html).not.toContain('PS Nemici Nascosti ai Giocatori');
    expect(html).not.toContain('PS Nemici Visibili ai Giocatori');

    const tree = renderRosterTree(props);
    const selects = findElements(
      tree,
      (el) => el.type === 'select' && el.props.id === 'roster-quick-reward-item',
    );
    expect(selects).toHaveLength(1);
    const onSelectChange = selects[0].props.onChange as (e: {
      target: { value: string };
    }) => void;
    onSelectChange({ target: { value: 'poke-ball' } });
    expect(setRewardItemId).toHaveBeenCalledWith('poke-ball');

    const qtyInputs = findElements(
      tree,
      (el) =>
        el.type === 'input' &&
        el.props['aria-label'] === 'Quantità oggetto ricompensa rapida',
    );
    expect(qtyInputs).toHaveLength(1);
    const onQtyChange = qtyInputs[0].props.onChange as (e: {
      target: { value: string };
    }) => void;
    onQtyChange({ target: { value: '5' } });
    onQtyChange({ target: { value: '0' } });
    onQtyChange({ target: { value: '250' } });
    onQtyChange({ target: { value: '' } });
    expect(setRewardItemQty).toHaveBeenNthCalledWith(1, 5);
    expect(setRewardItemQty).toHaveBeenNthCalledWith(2, 1);
    expect(setRewardItemQty).toHaveBeenNthCalledWith(3, 99);
    expect(setRewardItemQty).toHaveBeenNthCalledWith(4, 1);

    const updatedHtml = renderToStaticMarkup(
      <PlayersRosterPanel
        {...makeRosterProps({
          rewardItemId: 'poke-ball',
          rewardItemQty: 5,
        })}
      />,
    );
    expect(updatedHtml).toContain('+5× Poké Ball');
    expect(updatedHtml).toContain('title="Assegna +5× Poké Ball a Red"');

    // MasterStickyHeader still retains the live enemy visibility toggle
    const stickyHtml = renderToStaticMarkup(
      <MasterStickyHeader
        collapseAllAccordions={vi.fn()}
        expandAllAccordions={vi.fn()}
        getLiveError={(fallback) => fallback}
        isActionBusy={() => false}
        isLive={true}
        masterToast={null}
        openHelpDialog={vi.fn()}
        roomCode="LIVE42"
        roomHideEnemyDetails={true}
        roomParticipants={[]}
        runBusyAction={vi.fn(async (_k, fn) => fn())}
        setMasterToast={vi.fn()}
        setRoomDialogOpen={vi.fn()}
        setRoomHideEnemyDetails={vi.fn(async () => true)}
        showMasterToast={vi.fn()}
      />,
    );
    expect(stickyHtml).toContain('aria-pressed="true"');
  });

  it('promotes an eligible trainer in one tap from PlayersRosterPanel with busy locking and toast feedback', async () => {
    const eligiblePlayer: RoomPlayerEntry = {
      ...makeParticipant('p-red', 'Red', 'player'),
      trainerRank: 'starter',
      badges: 2,
      pokedex: {
        seenSpeciesIds: Array.from({ length: 15 }, (_, idx) => `sp-${idx}`),
        caughtSpeciesIds: ['pikachu', 'bulbasaur'],
      },
    };
    const nextRankLabel = RANK_CONFIGS.rookie.nameIt;

    // 1. Success path
    const masterUpdateRoomPlayerTrainer = vi.fn(async () => ({ ok: true }));
    const showMasterToast = vi.fn();
    const runBusyActionSpy = vi.fn(
      async (_key: string, fn: () => Promise<unknown>) => fn(),
    );
    const props = makeRosterProps({
      roomParticipants: [eligiblePlayer],
      masterUpdateRoomPlayerTrainer,
      showMasterToast,
      runBusyAction: runBusyActionSpy as PlayersRosterPanelProps['runBusyAction'],
    });

    const html = renderToStaticMarkup(<PlayersRosterPanel {...props} />);
    expect(html).toContain(`Promozione pronta → ${nextRankLabel}`);
    expect(html).toMatch(/<button[^>]*>[\s\S]*?Promozione pronta →/);

    const tree = renderRosterTree(props);
    const promoteButtons = findElements(
      tree,
      (el) =>
        el.type === 'button' &&
        typeof el.props.title === 'string' &&
        el.props.title.includes(`Clicca per promuovere a ${nextRankLabel}`),
    );
    expect(promoteButtons).toHaveLength(1);
    (promoteButtons[0].props.onClick as () => void)();
    await vi.waitFor(() => {
      expect(masterUpdateRoomPlayerTrainer).toHaveBeenCalledWith('p-red', {
        trainerRank: 'rookie',
      });
    });
    expect(runBusyActionSpy).toHaveBeenCalledWith(
      'promote-trainer:p-red',
      expect.any(Function),
    );
    expect(showMasterToast).toHaveBeenCalledWith(
      `Red promosso a ${nextRankLabel}.`,
    );

    // 2. Error path via getLiveError
    const failingUpdate = vi.fn(async () => ({
      ok: false,
      reason: 'Permesso negato.',
    }));
    const errorToast = vi.fn();
    const getLiveError = vi.fn((fallback: string) => `LIVE: ${fallback}`);
    const failTree = renderRosterTree(
      makeRosterProps({
        roomParticipants: [eligiblePlayer],
        masterUpdateRoomPlayerTrainer: failingUpdate,
        showMasterToast: errorToast,
        getLiveError,
      }),
    );
    const failButtons = findElements(
      failTree,
      (el) =>
        el.type === 'button' &&
        typeof el.props.title === 'string' &&
        el.props.title.includes(`Clicca per promuovere a ${nextRankLabel}`),
    );
    (failButtons[0].props.onClick as () => void)();
    await vi.waitFor(() => {
      expect(errorToast).toHaveBeenCalledWith('LIVE: Permesso negato.', 'error');
    });
    expect(getLiveError).toHaveBeenCalledWith('Permesso negato.');

    // 3. Busy locking disables the promotion button and prevents concurrent double calls
    const busyHtml = renderToStaticMarkup(
      <PlayersRosterPanel
        {...makeRosterProps({
          roomParticipants: [eligiblePlayer],
          isActionBusy: (key) => key === 'promote-trainer:p-red',
        })}
      />,
    );
    expect(busyHtml).toMatch(
      /<button[^>]*disabled=""[^>]*>[\s\S]*?Promozione pronta →/,
    );

    let resolveInFlight: ((value: { ok: boolean }) => void) | null = null;
    const deferredUpdate = vi.fn(
      () =>
        new Promise<{ ok: boolean }>((resolve) => {
          resolveInFlight = resolve;
        }),
    );
    const inFlightKeys = new Set<string>();
    const guardedRunBusyAction = vi.fn(
      async (key: string, fn: () => Promise<unknown>): Promise<unknown> => {
        if (inFlightKeys.has(key)) return undefined;
        inFlightKeys.add(key);
        try {
          return await fn();
        } finally {
          inFlightKeys.delete(key);
        }
      },
    );
    const guardedTree = renderRosterTree(
      makeRosterProps({
        roomParticipants: [eligiblePlayer],
        masterUpdateRoomPlayerTrainer: deferredUpdate,
        runBusyAction:
          guardedRunBusyAction as PlayersRosterPanelProps['runBusyAction'],
      }),
    );
    const guardedBtn = findElements(
      guardedTree,
      (el) =>
        el.type === 'button' &&
        typeof el.props.title === 'string' &&
        el.props.title.includes(`Clicca per promuovere a ${nextRankLabel}`),
    )[0];
    (guardedBtn.props.onClick as () => void)();
    (guardedBtn.props.onClick as () => void)();
    expect(deferredUpdate).toHaveBeenCalledTimes(1);
    resolveInFlight!({ ok: true });
  });

  it('exposes masterUpdateRoomPlayerTrainer, setRewardItemId, and setRewardItemQty from useMasterTabController', () => {
    let ctx: MasterTabCtx | null = null;
    function Harness() {
      ctx = useMasterTabController(TEST_GAME_DATA);
      return null;
    }
    renderToStaticMarkup(<Harness />);
    expect(ctx).not.toBeNull();
    expect(typeof ctx!.masterUpdateRoomPlayerTrainer).toBe('function');
    expect(typeof ctx!.setRewardItemId).toBe('function');
    expect(typeof ctx!.setRewardItemQty).toBe('function');
  });

  it('auto-expands the first team Pokémon on team tab open and honors explicit or pending initialPokemonKey in MasterPlayerInspectorDialog', () => {
    const player = makeParticipant('p-red', 'Red', 'player');

    // 1. Default open on team tab without initialPokemonKey expands the first team Pokémon
    const defaultHtml = renderToStaticMarkup(
      <MasterPlayerInspectorDialog
        open
        onClose={vi.fn()}
        player={player}
        initialTab="team"
        data={TEST_GAME_DATA}
        defenseMode="videogame"
      />,
    );
    const defaultExpandedCount = (
      defaultHtml.match(/aria-expanded="true"/g) ?? []
    ).length;
    expect(defaultExpandedCount).toBe(1);
    expect(defaultHtml).toMatch(/aria-expanded="true"[^>]*>[\s\S]*?Sparky/);
    expect(defaultHtml).toMatch(/aria-expanded="false"[^>]*>[\s\S]*?Sprout/);
    expect(defaultHtml).toContain('Note Rapide Master');

    // 2. Explicit initialPokemonKey expands the second Pokémon instead
    const targetedHtml = renderToStaticMarkup(
      <MasterPlayerInspectorDialog
        open
        onClose={vi.fn()}
        player={player}
        initialTab="team"
        initialPokemonKey="team:p-red-pkmn-2"
        data={TEST_GAME_DATA}
        defenseMode="videogame"
      />,
    );
    expect(targetedHtml).toMatch(/aria-expanded="false"[^>]*>[\s\S]*?Sparky/);
    expect(targetedHtml).toMatch(/aria-expanded="true"[^>]*>[\s\S]*?Sprout/);

    // 3. Pending key set via controller expands the targeted Pokémon even without explicit JSX prop
    setPendingInspectorPokemonKey({
      playerId: 'p-red',
      key: 'team:p-red-pkmn-2',
    });
    const pendingHtml = renderToStaticMarkup(
      <MasterPlayerInspectorDialog
        open
        onClose={vi.fn()}
        player={player}
        initialTab="team"
        data={TEST_GAME_DATA}
        defenseMode="videogame"
      />,
    );
    expect(pendingHtml).toMatch(/aria-expanded="false"[^>]*>[\s\S]*?Sparky/);
    expect(pendingHtml).toMatch(/aria-expanded="true"[^>]*>[\s\S]*?Sprout/);
  });

  it('renders a Nessuno button next to Solo Giocatori and Tutta la Stanza in PlayersRewardsPanel', () => {
    const p1 = makeParticipant('p-red', 'Red', 'player');
    const p2 = makeParticipant('p-blue', 'Blue', 'player');
    const props: PlayersRewardsPanelProps = {
      badgeNameInput: '',
      data: TEST_GAME_DATA,
      effectiveAwardTargetId: 'all',
      effectiveRewardTargetIds: [p1.playerId, p2.playerId],
      eggDaysInput: 5,
      eggLabelInput: 'Uovo Misterioso',
      eggPanelOpen: false,
      eggSpeciesId: '',
      groupMoneyDraft: '500',
      groupTpDelta: 1,
      handleAwardBadge: vi.fn(async () => {}),
      handleAwardEgg: vi.fn(async () => {}),
      handleAwardRibbon: vi.fn(async () => {}),
      handleExecuteGroupReward: vi.fn(async () => {}),
      isActionBusy: () => false,
      isLive: true,
      localRankEval: {
        badgeCount: 0,
        ribbonCount: 0,
        canPromote: false,
        nextRank: null,
        reasonIt: '',
      } as PlayersRewardsPanelProps['localRankEval'],
      localTrainer: {
        name: 'Master',
        rank: 'starter',
        money: 1500,
        badges: 0,
        badgeList: [],
        ribbons: [],
        eggs: [],
        inventory: {},
        pokedex: { seen: [], caught: [] },
        attributes: { strength: 1, dexterity: 1, vitality: 1, insight: 1 },
        social: { tough: 1, cool: 1, beauty: 1, cute: 1, clever: 1 },
        skills: {},
        currentHp: 5,
        currentWill: 3,
        megaRing: false,
        keyStoneUsed: false,
        notes: '',
      } as unknown as PlayersRewardsPanelProps['localTrainer'],
      parsedGroupMoneyDelta: 500,
      rewardItemId: 'super-potion',
      rewardItemQty: 1,
      ribbonNameInput: '',
      roomParticipants: [p1, p2],
      setAwardTargetId: vi.fn(),
      setBadgeNameInput: vi.fn(),
      setEggDaysInput: vi.fn(),
      setEggLabelInput: vi.fn(),
      setEggPanelOpen: vi.fn(),
      setEggSpeciesId: vi.fn(),
      setGroupMoneyDraft: vi.fn(),
      setGroupTpDelta: vi.fn(),
      setRewardItemId: vi.fn(),
      setRewardItemQty: vi.fn(),
      setRibbonNameInput: vi.fn(),
      setSelectedRewardPlayerIds: vi.fn(),
      team: [],
      toggleRewardTarget: vi.fn(),
    };

    const html = renderToStaticMarkup(<PlayersRewardsPanel {...props} />);
    expect(html).toContain('>Solo Giocatori<');
    expect(html).toContain('>Tutta la Stanza<');
    expect(html).toContain('>Nessuno<');
  });
});
