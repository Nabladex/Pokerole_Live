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

import { advanceSceneClock, createPokemonFromSpecies } from '../../engine';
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
import { runLocalManualNewDayTick } from '../../store/actions/progressionActions';
import { useGameStore } from '../../store/useGameStore';
import { useRoomStore } from '../../store/useRoomStore';
import {
  DEFAULT_MANUAL_NEW_DAY_OPTIONS,
  type ManualNewDayReport,
  type PokemonSpecies,
} from '../../types';
import { SceneClockPanel, type SceneClockPanelProps } from './SceneClockPanel';
import {
  useMasterTabController,
  type MasterTabCtx,
} from './useMasterTabController';

const TEST_SPECIES: PokemonSpecies = {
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

const MINIMAL_GAME_DATA: GameData = {
  pokedex: [TEST_SPECIES],
  speciesMap: { pikachu: TEST_SPECIES },
  moves: [],
  movesMap: {},
  typeChart: {} as GameData['typeChart'],
  abilities: [],
  abilitiesMap: {},
  items: [
    {
      id: 'potion',
      nameIt: 'Pozione',
      category: 'healing',
      price: 200,
      effectIt: 'Cura 2 PS.',
    },
  ],
  itemsMap: {
    potion: {
      id: 'potion',
      nameIt: 'Pozione',
      category: 'healing',
      price: 200,
      effectIt: 'Cura 2 PS.',
    },
  },
};

type RoomParticipant = SceneClockPanelProps['roomParticipants'][number];

function makeParticipant(
  playerId: string,
  trainerName: string,
  role: 'master' | 'player' = 'player',
): RoomParticipant {
  const pkmn = createPokemonFromSpecies(TEST_SPECIES, 'starter', {}, {
    nickname: `${trainerName}-Mon`,
  });
  return {
    playerId,
    trainerName,
    role,
    trainerRank: 'starter',
    money: 1500,
    inventory: {},
    team: [pkmn],
    pcBox: [],
    joinedAt: 1,
    updatedAt: 1,
    lastPatchId: '',
  };
}

function makePanelProps(
  overrides: Partial<SceneClockPanelProps> = {},
): SceneClockPanelProps {
  const p1 = makeParticipant('p-red', 'Red', 'player');
  const p2 = makeParticipant('p-blue', 'Blue', 'player');
  const master = makeParticipant('p-gm', 'Master', 'master');

  return {
    activeLastNewDayReport: null,
    activeSceneClock: {
      day: 3,
      timeOfDay: 'day',
      environment: 'open',
      sceneCount: 5,
    },
    allRoomPlayerIds: [p1.playerId, p2.playerId, master.playerId],
    clearDaycareSelection: vi.fn(),
    consumeRestFood: true,
    data: MINIMAL_GAME_DATA,
    dayAdvanceMode: 'mechanical',
    defaultRewardTargets: [p1.playerId, p2.playerId],
    effectiveTickTargetIds: [p1.playerId, p2.playerId],
    handleAdvanceSceneAction: vi.fn(),
    handleExecuteGroupRest: vi.fn(async () => {}),
    handlePrimaryNewDayAction: vi.fn(async () => {}),
    handleUpdateSceneClock: vi.fn(async () => {}),
    isActionBusy: () => false,
    isLive: true,
    liveDaycareByPlayer: {},
    localBox: [],
    localDaycareIds: [],
    newDayPanelOpen: false,
    pokeCenterIncludePcBox: true,
    pokeCenterRechargeKeyStone: true,
    roomParticipants: [p1, p2, master],
    sceneReminders: [],
    selectAllBoxForDaycare: vi.fn(),
    setConsumeRestFood: vi.fn(),
    setDayAdvanceMode: vi.fn(),
    setNewDayPanelOpen: vi.fn(),
    setPokeCenterIncludePcBox: vi.fn(),
    setPokeCenterRechargeKeyStone: vi.fn(),
    setSceneReminders: vi.fn(),
    setTickOptions: vi.fn(),
    setTickSelectedPlayerIds: vi.fn(),
    team: [],
    tickBusy: false,
    tickOptions: { ...DEFAULT_MANUAL_NEW_DAY_OPTIONS },
    toggleLiveDaycarePokemon: vi.fn(),
    toggleLocalDaycarePokemon: vi.fn(),
    toggleTickTarget: vi.fn(),
    ...overrides,
  };
}

function makeSampleReport(): ManualNewDayReport {
  return {
    daysAdvanced: 1,
    summaryLinesIt: ['Riposo lungo applicato a tutta la squadra.'],
    readyToHatchEggIds: ['egg-1'],
    pickupFinds: [
      { pokemonId: 'pkmn-meowth', pokemonName: 'Meowth', itemId: 'potion', quantity: 1 },
    ],
    honeyGatherPokedollars: 200,
    daycarePaByPokemonId: { 'pkmn-1': 4 },
    rationsConsumed: 1,
    warningsIt: [],
    trainerOutcome: {
      trainerName: 'Red',
      restApplied: true,
      keyStoneRecharged: true,
      rationsConsumed: 1,
      lethalHealedCount: 0,
      honeyGatherPokedollars: 200,
      pickupFinds: [
        { pokemonId: 'pkmn-meowth', pokemonName: 'Meowth', itemId: 'potion', quantity: 1 },
      ],
      daycarePaByPokemonId: { 'pkmn-1': 4 },
      readyToHatchEggIds: ['egg-1'],
      regeneratorHealedByPokemonId: {},
      warningsIt: [],
    },
  };
}

describe('SceneClockPanel', () => {
  beforeEach(() => {
    useGameStore.setState({
      sceneClock: {
        day: 1,
        timeOfDay: 'day',
        environment: 'open',
        sceneCount: 1,
      },
      team: [],
      box: [],
      lastNewDayReport: null,
    });
    useRoomStore.setState({
      status: 'disconnected',
      roomCode: null,
      role: null,
      roomDoc: null,
    });
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
  });

  it('defaults the nine-option checklist to collapsed with a summary pill and keeps lastNewDayReport visible', () => {
    const html = renderToStaticMarkup(
      <SceneClockPanel
        {...makePanelProps({
          newDayPanelOpen: false,
          activeLastNewDayReport: makeSampleReport(),
        })}
      />,
    );

    expect(html).toContain('9/9 opzioni • +1g');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('Riposo lungo di gruppo (PS/PV al massimo)');
    expect(html).toContain('Riepilogo Ultimo Tick (+1g)');
    expect(html).toContain('Uova pronte alla schiusa!');
    expect(html).toContain('Pensione: +4 PA');
    expect(html).toContain('Meowth → +1× Pozione');
  });

  it('updates the collapsed summary pill when options and day count change', () => {
    const html = renderToStaticMarkup(
      <SceneClockPanel
        {...makePanelProps({
          newDayPanelOpen: false,
          tickOptions: {
            days: 3,
            applyLongRest: true,
            rechargeKeyStone: true,
            advanceDaycare: false,
            healLethalDamage: false,
            consumeRations: false,
            advanceEggs: false,
            triggerHoneyGather: false,
            triggerRegenerator: false,
            triggerPickup: false,
          },
        })}
      />,
    );

    expect(html).toContain('2/9 opzioni • +3g');
    expect(html).toContain('Nuovo Giorno (+3g)');
  });

  it('renders a single Centro Pokémon button with Includi Box PC and Ricarica Pietrachiave checkboxes beside it', () => {
    const html = renderToStaticMarkup(
      <SceneClockPanel {...makePanelProps({ newDayPanelOpen: true })} />,
    );

    const pokeCenterButtonMatches = html.match(/Centro Pokémon \(Cura Totale\)/g) ?? [];
    expect(pokeCenterButtonMatches).toHaveLength(1);
    expect(html).not.toContain('Centro Pokémon (Gruppo)');
    expect(html).toContain('Includi Box PC');
    expect(html).toContain('Ricarica Pietrachiave');
  });

  it('consolidates player target selection into one top strip with Solo Giocatori, Tutti, and Nessuno presets', () => {
    const html = renderToStaticMarkup(
      <SceneClockPanel {...makePanelProps({ newDayPanelOpen: true })} />,
    );

    expect(html).toContain('aria-label="Giocatori bersaglio scena"');
    expect(html).toContain('Solo Giocatori');
    expect(html).toContain('Tutti');
    expect(html).toContain('Nessuno');

    const soloGiocatoriMatches = html.match(/>Solo Giocatori</g) ?? [];
    expect(soloGiocatoriMatches).toHaveLength(1);

    // Daycare picker uses the same unified effectiveTickTargetIds (Red & Blue, not Master)
    expect(html).toContain('Red (0 selezionati)');
    expect(html).toContain('Blue (0 selezionati)');
    expect(html).not.toContain('Master (0 selezionati)');
  });

  it('replaces duplicate day-advance buttons with one primary action and an explicit mechanical/narrative mode toggle', () => {
    const mechanicalHtml = renderToStaticMarkup(
      <SceneClockPanel
        {...makePanelProps({
          dayAdvanceMode: 'mechanical',
          newDayPanelOpen: true,
        })}
      />,
    );

    expect(mechanicalHtml).toContain('Tick Meccanico');
    expect(mechanicalHtml).toContain('Solo Orologio (Narrativo)');
    expect(mechanicalHtml).toContain('Nuovo Giorno (+1g)');
    expect(mechanicalHtml).not.toContain('Esegui Tick Nuovo Giorno');
    expect(mechanicalHtml).not.toContain('>+1g<');

    const narrativeHtml = renderToStaticMarkup(
      <SceneClockPanel
        {...makePanelProps({
          dayAdvanceMode: 'narrative',
          activeSceneClock: {
            day: 3,
            timeOfDay: 'night',
            environment: 'cave',
            sceneCount: 7,
          },
        })}
      />,
    );

    expect(narrativeHtml).toContain('Nuovo Giorno (+1g • Solo orologio)');
    expect(narrativeHtml).toContain('−1g (solo orologio)');
    expect(narrativeHtml).toContain('Alba (solo orologio)');
    expect(narrativeHtml).not.toContain('Alba (Nuovo Giorno)');
  });

  it('initializes useMasterTabController with newDayPanelOpen=false and mechanical dayAdvanceMode', () => {
    let captured: MasterTabCtx | null = null;
    function ControllerHarness() {
      captured = useMasterTabController(MINIMAL_GAME_DATA);
      return null;
    }

    renderToStaticMarkup(<ControllerHarness />);

    expect(captured).not.toBeNull();
    expect(captured!.newDayPanelOpen).toBe(false);
    expect(captured!.dayAdvanceMode).toBe('mechanical');
  });

  it('advances sceneClock.day once on mechanical tick without double-increment, and leaves stats untouched in narrative mode', () => {
    const damaged = createPokemonFromSpecies(TEST_SPECIES, 'starter', {}, {
      nickname: 'Sparky',
    });
    damaged.currentHp = 1;
    damaged.lethalDamage = 1;
    damaged.lethalDamageStabilized = true;

    useGameStore.setState({
      sceneClock: {
        day: 4,
        timeOfDay: 'day',
        environment: 'open',
        sceneCount: 2,
      },
      team: [damaged],
      box: [],
      lastNewDayReport: null,
    });

    // Narrative-only advance via advanceSceneClock('next-day') updates only sceneClock
    const { nextClock } = advanceSceneClock(
      useGameStore.getState().sceneClock,
      'next-day',
    );
    useGameStore.getState().updateSceneClock(nextClock);

    expect(useGameStore.getState().sceneClock.day).toBe(5);
    expect(useGameStore.getState().team[0]?.currentHp).toBe(1);
    expect(useGameStore.getState().team[0]?.lethalDamage).toBe(1);
    expect(useGameStore.getState().lastNewDayReport).toBeNull();

    // Mechanical tick advances sceneClock.day once (+1 -> 6) and applies daily recovery
    const report = runLocalManualNewDayTick({
      options: { ...DEFAULT_MANUAL_NEW_DAY_OPTIONS, days: 1 },
      speciesMap: MINIMAL_GAME_DATA.speciesMap,
      itemsMap: MINIMAL_GAME_DATA.itemsMap,
    });

    expect(report.daysAdvanced).toBe(1);
    expect(useGameStore.getState().sceneClock.day).toBe(6);
    expect(useGameStore.getState().team[0]?.currentHp).toBeGreaterThan(1);
    expect(useGameStore.getState().team[0]?.lethalDamage).toBe(0);
    expect(useGameStore.getState().lastNewDayReport?.daysAdvanced).toBe(1);
  });

  it('invokes resolvePickupEndOfScene on scene advance to surface a non-blocking Master reminder and log entry without mutating inventory', async () => {
    const meowth = createPokemonFromSpecies(TEST_SPECIES, 'standard', {}, {
      nickname: 'Meowth',
    });
    meowth.abilityId = 'raccolta';
    meowth.currentHp = 4;

    useGameStore.setState((prev) => ({
      trainer: {
        ...prev.trainer,
        inventory: {},
      },
      sceneClock: {
        day: 1,
        timeOfDay: 'day',
        environment: 'open',
        sceneCount: 1,
      },
      team: [meowth],
      box: [],
      arena: {
        ...prev.arena,
        combatLog: [],
      },
    }));

    let captured: MasterTabCtx | null = null;
    function ControllerHarness() {
      captured = useMasterTabController(MINIMAL_GAME_DATA);
      return null;
    }

    renderToStaticMarkup(<ControllerHarness />);
    expect(captured).not.toBeNull();

    const rngSpy = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    try {
      await captured!.handleUpdateSceneClock(
        {
          day: 1,
          timeOfDay: 'day',
          environment: 'open',
          sceneCount: 2,
        },
        'scene',
        'Nuova Scena',
      );
    } finally {
      rngSpy.mockRestore();
    }

    const after = useGameStore.getState();
    expect(after.sceneClock.sceneCount).toBe(2);
    expect(after.trainer.inventory).toEqual({});
    const logTexts = after.arena.combatLog.map((entry) => entry.text);
    expect(logTexts).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Raccolta (proposta Master)'),
      ]),
    );
    expect(logTexts[0]).toContain('Meowth');
    expect(logTexts[0]).toContain('potion');
  });

  it('renders localized English and Italian copy, number formatting, item names, and ability reminders', () => {
    const dataWithAbility: GameData = {
      ...MINIMAL_GAME_DATA,
      abilities: [
        {
          id: 'pickup',
          name: 'Pickup',
          nameIt: 'Raccolta',
          descriptionIt: 'Raccoglie oggetti a fine scena.',
          effectIt: 'Raccoglie oggetti a fine scena.',
        },
      ],
      abilitiesMap: {
        pickup: {
          id: 'pickup',
          name: 'Pickup',
          nameIt: 'Raccolta',
          descriptionIt: 'Raccoglie oggetti a fine scena.',
          effectIt: 'Raccoglie oggetti a fine scena.',
        },
      },
    };
    const report = {
      ...makeSampleReport(),
      honeyGatherPokedollars: 12000,
    };
    const props = makePanelProps({
      data: dataWithAbility,
      newDayPanelOpen: true,
      activeLastNewDayReport: report,
      sceneReminders: [
        {
          ownerName: 'Red',
          pokemonId: 'pkmn-meowth',
          pokemonNickname: 'Meowth',
          abilityId: 'pickup',
          abilityNameIt: 'Raccolta',
          trigger: 'scene',
          noteIt: 'Controlla Raccolta a fine scena.',
        },
      ],
    });

    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests({
      species: {},
      moves: {},
      abilities: { pickup: { name: 'Pickup' } },
      items: { potion: { name: 'Potion' } },
    });
    setLanguage('en');

    const enHtml = renderToStaticMarkup(<SceneClockPanel {...props} />);
    expect(enHtml).toContain('Scene State, Environment &amp; Group Rest');
    expect(enHtml).toContain('Day 3 • Day • Open • Scene #5');
    expect(enHtml).toContain('aria-label="Scene target players"');
    expect(enHtml).toContain('Players Only');
    expect(enHtml).toContain('All');
    expect(enHtml).toContain('None');
    expect(enHtml).toContain('Mechanical Tick');
    expect(enHtml).toContain('Clock Only (Narrative)');
    expect(enHtml).toContain('New Day (+1d)');
    expect(enHtml).toContain('Pokémon Center (Full Heal)');
    expect(enHtml).toContain('Include PC Box');
    expect(enHtml).toContain('Recharge Key Stone');
    expect(enHtml).toContain('Group long rest (full HP/WP)');
    expect(enHtml).toContain('Scene / Daily Ability Reminders');
    expect(enHtml).toContain('<strong>Meowth</strong> (Red) — ');
    expect(enHtml).toContain('>Pickup</span>');
    expect(enHtml).toContain('Last Tick Summary (+1d)');
    expect(enHtml).toContain('Eggs ready to hatch!');
    expect(enHtml).toContain('Honey Gather: +₽12,000');
    expect(enHtml).toContain('Meowth → +1× Potion');
    expect(enHtml).toContain('Daycare: +4 TP');
    expect(enHtml).not.toContain('Stato Scena');
    expect(enHtml).not.toContain('Centro Pokémon');

    setLanguage('it');
    const itHtml = renderToStaticMarkup(<SceneClockPanel {...props} />);
    expect(itHtml).toContain('Stato Scena, Ambiente &amp; Riposo di Gruppo');
    expect(itHtml).toContain('Giorno 3 • Giorno • Aperto • Scena #5');
    expect(itHtml).toContain('>Raccolta</span>');
    expect(itHtml).toContain('Meowth → +1× Pozione');
    expect(itHtml).toContain('Mielincetta: +₽12.000');
  });
});
