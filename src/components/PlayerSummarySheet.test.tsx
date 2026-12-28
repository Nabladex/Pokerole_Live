import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { calculateDerivedStats, inflictStatus } from '../engine';
import type { GameData } from '../hooks/useGameData';
import { useGameStore } from '../store/useGameStore';
import type { PokemonInstance, PokemonSpecies } from '../types';
import { PlayerSummarySheet } from './PlayerSummarySheet';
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
