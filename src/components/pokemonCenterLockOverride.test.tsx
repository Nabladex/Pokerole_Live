import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateDerivedStats } from '../engine/ranks';
import { normalizeTrainer } from '../engine/trainer';
import type { GameData } from '../hooks/useGameData';
import { resetLanguageStoreForTests, setLanguage } from '../i18n';
import { applyLocalPokemonCenterHeal } from '../store/actions/progressionActions';
import { useGameStore } from '../store/useGameStore';
import {
  DEFAULT_MANUAL_NEW_DAY_OPTIONS,
  type PokemonInstance,
  type PokemonSpecies,
} from '../types';
import { SceneClockPanel, type SceneClockPanelProps } from './master/SceneClockPanel';
import masterItemRestDialogSource from './MasterItemRestDialog.tsx?raw';
import mapTabSource from './MapTab.tsx?raw';
import { TeamTab } from './TeamTab';
import type { TeamTabCtx } from './team/useTeamTabController';

const mockTeamCtxRef: { current: TeamTabCtx | null } = { current: null };

vi.mock('./team/useTeamTabController', () => ({
  useTeamTabController: () => {
    if (!mockTeamCtxRef.current) {
      throw new Error('mockTeamCtxRef.current was not initialized');
    }
    return mockTeamCtxRef.current;
  },
}));

function makeSpecies(id = 'pikachu', name = 'Pikachu'): PokemonSpecies {
  return {
    id,
    dexNumber: 25,
    name,
    types: ['Electric'],
    baseHp: 4,
    attributes: {
      strength: { min: 1, max: 3 },
      dexterity: { min: 2, max: 5 },
      vitality: { min: 1, max: 3 },
      special: { min: 2, max: 4 },
      insight: { min: 1, max: 3 },
    },
    abilities: ['Static'],
    learnset: [],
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
    currentHp: 1,
    currentWill: 1,
    statuses: [],
    lethalDamage: 2,
    happiness: 2,
    loyalty: 2,
    trainingPoints: 0,
    ...overrides,
  };
}

function makeGameData(species: PokemonSpecies): GameData {
  return {
    pokedex: [species],
    speciesMap: { [species.id]: species },
    moves: [],
    movesMap: {},
    abilities: [],
    abilitiesMap: {},
    items: [],
    itemsMap: {},
    natures: [],
    naturesMap: {},
    typeChart: {},
    loadedDetailsCount: 1,
    totalSpeciesCount: 1,
    ensureSpeciesDetails: async () => ({}),
    ensureAllSpeciesDetails: async () => {},
  } as unknown as GameData;
}

function makeTeamCtx(overrides: Partial<TeamTabCtx> = {}): TeamTabCtx {
  const species = makeSpecies();
  const pkmn = makePokemon();
  const derived = calculateDerivedStats(pkmn, species, 'videogame');

  return {
    activeArenaInstanceIds: new Set<string>(),
    activeDefenseMode: 'videogame',
    box: [],
    centerBusy: false,
    centerIncludePcBox: false,
    centerMasterOverride: false,
    centerNotice: null,
    centerOptionsOpen: false,
    centerRechargeKeyStone: true,
    confirmReleaseBoxId: null,
    derived,
    effectiveSubTab: 'squadra',
    eggs: [],
    evolutionReadinessById: {},
    handleOpenAddModal: vi.fn(),
    handlePokemonCenterHeal: vi.fn(),
    handleReleaseFromBox: vi.fn(),
    handleSubTabKeyDown: vi.fn(),
    handleSwapWithBox: vi.fn(),
    handleWithdrawFromBox: vi.fn(),
    injuredPokemonCount: 0,
    isLive: false,
    isMasterControl: false,
    isPokedexAddLocked: false,
    normalizedTrainer: normalizeTrainer({ name: 'Red', rank: 'starter' }),
    otherParticipantsCount: 0,
    pcBoxBusy: false,
    pcBoxNotice: null,
    readyEggsCount: 0,
    selectedPokemon: null,
    selectedSpecies: null,
    setActiveSubTab: vi.fn(),
    setCenterIncludePcBox: vi.fn(),
    setCenterMasterOverride: vi.fn(),
    setCenterNotice: vi.fn(),
    setCenterOptionsOpen: vi.fn(),
    setCenterRechargeKeyStone: vi.fn(),
    setConfirmReleaseBoxId: vi.fn(),
    setEggsPanelOpen: vi.fn(),
    setPcBoxNotice: vi.fn(),
    setSubTabRef: vi.fn(),
    setSwapTargetBoxId: vi.fn(),
    subTabsBaseId: 'team-tabs',
    swapTargetBoxId: null,
    team: [pkmn],
    trainer: normalizeTrainer({ name: 'Red', rank: 'starter' }),
    visibleSubTabs: ['squadra', 'box', 'uova'],
    ...overrides,
  } as unknown as TeamTabCtx;
}

const initialGameState = useGameStore.getState();

describe('Pokémon Center lock warnings and Master override propagation', () => {
  beforeEach(() => {
    setLanguage('it');
    mockTeamCtxRef.current = null;
    useGameStore.setState(initialGameState, true);
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    useGameStore.setState(initialGameState, true);
  });

  it('applyLocalPokemonCenterHeal returns warningsIt when locked and still heals unlocked teammates', () => {
    const species = makeSpecies();
    const lockedPkmn = makePokemon({
      instanceId: 'pkmn-locked',
      nickname: 'Sparky',
      currentHp: 1,
      lethalDamage: 2,
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
      healLockedUntilNextDay: true,
    });
    const unlockedPkmn = makePokemon({
      instanceId: 'pkmn-free',
      nickname: 'PikaDue',
      currentHp: 1,
      lethalDamage: 1,
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    useGameStore.setState({
      trainer: normalizeTrainer({ name: 'Red', rank: 'starter' }),
      team: [lockedPkmn, unlockedPkmn],
      box: [],
    });

    const res = applyLocalPokemonCenterHeal({
      speciesMap: { [species.id]: species },
      includePcBox: false,
      rechargeKeyStone: true,
    });

    expect(res.healedCount).toBe(1);
    expect(res.warningsIt).toHaveLength(1);
    expect(res.warningsIt[0]).toContain('Sparky');
    expect(res.warningsIt[0]).toContain('Override Master disponibile');

    const updatedTeam = useGameStore.getState().team;
    expect(updatedTeam[0].currentHp).toBe(1);
    expect(updatedTeam[0].lethalDamage).toBe(2);
    expect(updatedTeam[0].statuses).toEqual([]);
    expect(updatedTeam[0].healLockedUntilNextDay).toBe(true);
    expect(updatedTeam[1].currentHp).toBeGreaterThan(1);
    expect(updatedTeam[1].lethalDamage).toBe(0);
  });

  it('applyLocalPokemonCenterHeal restores HP and clears healLockedUntilNextDay when allowMasterOverride is true', () => {
    const species = makeSpecies();
    const lockedPkmn = makePokemon({
      instanceId: 'pkmn-locked',
      nickname: 'Sparky',
      currentHp: 1,
      lethalDamage: 2,
      healLockedUntilNextDay: true,
    });
    useGameStore.setState({
      trainer: normalizeTrainer({ name: 'Master', rank: 'starter' }),
      team: [lockedPkmn],
      box: [],
    });

    const res = applyLocalPokemonCenterHeal({
      speciesMap: { [species.id]: species },
      includePcBox: false,
      rechargeKeyStone: true,
      allowMasterOverride: true,
    });

    expect(res.healedCount).toBe(1);
    expect(res.warningsIt).toHaveLength(1);
    expect(res.warningsIt[0]).toContain('Override Master');

    const updated = useGameStore.getState().team[0];
    expect(updated.currentHp).toBeGreaterThan(1);
    expect(updated.lethalDamage).toBe(0);
    expect(updated.healLockedUntilNextDay).toBeUndefined();
  });

  it('TeamTab renders amber warning banner listing warningsIt when locked Pokémon are skipped', () => {
    const species = makeSpecies();
    const warningText =
      '⚠️ Sparky ha già usato Pozione Max o Ricarica Totale oggi: il Centro Pokémon non può ripristinarne PS né Danni Letali fino al giorno successivo (Corebook 3.0 p. 122 — Override Master disponibile).';
    mockTeamCtxRef.current = makeTeamCtx({
      centerNotice: {
        scope: '__local__',
        ok: true,
        tone: 'warning',
        text: '🏥 Centro Pokémon: curati 0 Pokémon e ricaricata Pietrachiave (10/10).',
        warnings: [warningText],
      },
    });

    const html = renderToStaticMarkup(
      createElement(TeamTab, { data: makeGameData(species) }),
    );

    expect(html).toContain('bg-[var(--pr-chip-gold-bg)]');
    expect(html).toContain('Sparky ha già usato Pozione Max');
    expect(html).toContain('Override Master disponibile');
  });

  it('TeamTab shows Override Master checkbox in options popover only when isMasterControl is true', () => {
    const species = makeSpecies();
    const data = makeGameData(species);

    mockTeamCtxRef.current = makeTeamCtx({
      centerOptionsOpen: true,
      isMasterControl: false,
    });
    const playerHtml = renderToStaticMarkup(createElement(TeamTab, { data }));
    expect(playerHtml).not.toContain('Override Master (ignora blocco cure giornaliero)');

    mockTeamCtxRef.current = makeTeamCtx({
      centerOptionsOpen: true,
      isMasterControl: true,
    });
    const masterHtml = renderToStaticMarkup(createElement(TeamTab, { data }));
    expect(masterHtml).toContain('Override Master (ignora blocco cure giornaliero)');
  });

  it('SceneClockPanel renders Override Master checkbox in the group Pokémon Center section', () => {
    const species = makeSpecies();
    const props: SceneClockPanelProps = {
      activeLastNewDayReport: null,
      activeSceneClock: {
        day: 1,
        timeOfDay: 'day',
        environment: 'open',
        sceneCount: 1,
      },
      allRoomPlayerIds: [],
      clearDaycareSelection: vi.fn(),
      consumeRestFood: true,
      data: makeGameData(species),
      dayAdvanceMode: 'mechanical',
      defaultRewardTargets: [],
      effectiveTickTargetIds: [],
      handleAdvanceSceneAction: vi.fn(),
      handleExecuteGroupRest: vi.fn(async () => {}),
      handlePrimaryNewDayAction: vi.fn(async () => {}),
      handleUpdateSceneClock: vi.fn(async () => {}),
      isActionBusy: () => false,
      isLive: false,
      liveDaycareByPlayer: {},
      localBox: [],
      localDaycareIds: [],
      newDayPanelOpen: false,
      pokeCenterIncludePcBox: true,
      pokeCenterMasterOverride: true,
      pokeCenterRechargeKeyStone: true,
      roomParticipants: [],
      sceneReminders: [],
      selectAllBoxForDaycare: vi.fn(),
      setConsumeRestFood: vi.fn(),
      setDayAdvanceMode: vi.fn(),
      setNewDayPanelOpen: vi.fn(),
      setPokeCenterIncludePcBox: vi.fn(),
      setPokeCenterMasterOverride: vi.fn(),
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
    };

    const html = renderToStaticMarkup(createElement(SceneClockPanel, props));
    expect(html).toContain('Override Master');
    expect(html).toContain('Centro Pokémon (Cura Totale)');
  });

  it('MasterItemRestDialog and MapTab wire warningsIt and Master pokecenter override', () => {
    expect(masterItemRestDialogSource).toContain("restMode === 'pokecenter' && isMaster");
    expect(masterItemRestDialogSource).toContain('allowMasterOverride:');
    expect(masterItemRestDialogSource).toContain('res.warningsIt');
    expect(mapTabSource).toContain('res.warningsIt.length > 0');
  });
});
