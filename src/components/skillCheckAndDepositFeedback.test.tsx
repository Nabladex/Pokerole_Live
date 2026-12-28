import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  calculateDerivedStats,
  calculateTrainerDerivedStats,
  normalizeTrainer,
  rollPokemonSkillCheck,
  rollTrainerSkillCheck,
} from '../engine';
import type { GameData } from '../hooks/useGameData';
import type {
  MasterSkillCheckRequest,
  PokemonInstance,
  PokemonSpecies,
  Trainer,
} from '../types';
import { PlayerSummarySheet } from './PlayerSummarySheet';
import { SkillCheckDialog } from './SkillCheckDialog';
import {
  POKEMON_PRESETS,
  computeStandardPoolPreview,
  getPokemonAttributeRating,
} from './skillCheckHelpers';
import { PcBoxSubTab } from './team/PcBoxSubTab';
import { PHYSICAL_ATTRS, SKILL_GROUPS, SOCIAL_ATTRS } from './team/helpers';
import type { TeamTabCtx } from './team/useTeamTabController';
import useTeamTabControllerSource from './team/useTeamTabController.ts?raw';

const mockControllerRef: { current: TeamTabCtx | null } = { current: null };

vi.mock('./team/useTeamTabController', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('./team/useTeamTabController')>();
  return {
    ...actual,
    useTeamTabController: (data: GameData) =>
      mockControllerRef.current ?? actual.useTeamTabController(data),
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

import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import { TeamTab } from './TeamTab';

function makeSpecies(overrides: Partial<PokemonSpecies> = {}): PokemonSpecies {
  return {
    id: 'pikachu',
    dexNumber: 25,
    name: 'Pikachu',
    types: ['Electric'],
    baseHp: 3,
    attributes: {
      strength: { min: 2, max: 4 },
      dexterity: { min: 2, max: 5 },
      vitality: { min: 2, max: 4 },
      special: { min: 2, max: 5 },
      insight: { min: 2, max: 4 },
    },
    abilities: ['static'],
    hiddenAbility: 'lightning-rod',
    learnset: [],
    heightM: 0.4,
    weightKg: 6.0,
    evolutionInfoIt: 'Evolve con Pietratuono',
    ...overrides,
  } as unknown as PokemonSpecies;
}

function makePokemon(
  overrides: Partial<PokemonInstance> = {},
): PokemonInstance {
  return {
    instanceId: 'pkmn-pika',
    speciesId: 'pikachu',
    nickname: 'Sparky',
    rank: 'standard',
    abilityId: 'static',
    nature: 'Vivace',
    attributes: {
      strength: 2,
      dexterity: 4,
      vitality: 3,
      special: 3,
      insight: 2,
    },
    socialAttributes: {
      tough: 2,
      cool: 3,
      beauty: 2,
      cute: 4,
      clever: 3,
    },
    skills: {
      alert: 2,
      athletic: 1,
      nature: 1,
      stealth: 3,
      charm: 2,
      etiquette: 1,
      intimidate: 1,
      perform: 2,
      brawl: 1,
      channel: 2,
      clash: 1,
      evasion: 2,
    },
    currentHp: 6,
    currentWill: 4,
    happiness: 3,
    loyalty: 4,
    trainingPoints: 0,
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
      static: {
        id: 'static',
        nameIt: 'Statico',
        descriptionIt: 'Elettricità statica.',
        effectIt: 'Può paralizzare al contatto.',
      },
    },
    items: [],
    itemsMap: {},
    typeChart: {
      Electric: {
        nameIt: 'Elettro',
        weaknesses: ['Ground'],
        resistances: ['Electric', 'Flying', 'Steel'],
        immunities: [],
      },
    },
  } as unknown as GameData;
}

function makeTrainer(overrides: Partial<Trainer> = {}): Trainer {
  return normalizeTrainer({
    ...useGameStore.getState().trainer,
    name: 'Red',
    rank: 'standard',
    strength: 2,
    dexterity: 3,
    vitality: 2,
    insight: 3,
    socialAttributes: {
      tough: 2,
      cool: 2,
      beauty: 1,
      cute: 2,
      clever: 3,
    },
    skills: {
      alert: 2,
      athletic: 1,
      stealth: 2,
      medicine: 2,
    },
    extraSkills: [{ id: 'climb', name: 'Arrampicata', value: 2 }],
    currentHp: 4,
    currentWill: 5,
    statuses: [],
    ...overrides,
  });
}

function makeBaseTeamCtx(overrides: Partial<TeamTabCtx> = {}): TeamTabCtx {
  const species = makeSpecies();
  const pkmn = makePokemon();
  const derived = calculateDerivedStats(pkmn, species, 'videogame');

  return {
    activeArenaInstanceIds: new Set<string>(),
    activeDefenseMode: 'videogame',
    box: [pkmn],
    centerBusy: false,
    centerIncludePcBox: false,
    centerNotice: null,
    centerOptionsOpen: false,
    centerRechargeKeyStone: false,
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
    isPokedexAddLocked: false,
    normalizedTrainer: makeTrainer(),
    otherParticipants: [],
    pcBoxBusy: false,
    pcBoxNotice: null,
    readyEggsCount: 0,
    selectedPokemon: null,
    selectedSpecies: null,
    setActiveSubTab: vi.fn(),
    setCenterIncludePcBox: vi.fn(),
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
    trainer: makeTrainer(),
    visibleSubTabs: ['squadra', 'box', 'uova'],
    ...overrides,
  } as unknown as TeamTabCtx;
}

const initialGameState = useGameStore.getState();

describe('SkillCheckDialog presets, numeric Pokémon ratings, live pool preview, and 3-way switcher', () => {
  beforeEach(() => {
    mockControllerRef.current = null;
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

  it('defines POKEMON_PRESETS covering the 8 Corebook v3.0 ITA Pokémon skills and renders them in Pokémon mode', () => {
    const expectedSkills = [
      'alert',
      'athletic',
      'stealth',
      'nature',
      'intimidate',
      'charm',
      'perform',
      'evasion',
    ];
    expect(POKEMON_PRESETS.map((p) => p.skill)).toEqual(expectedSkills);

    const species = makeSpecies();
    const pkmn = makePokemon();
    const data = makeGameData(species);
    useGameStore.setState({ team: [pkmn] });

    const pokemonRequest: MasterSkillCheckRequest = {
      id: 'req-pkmn-1',
      kind: 'skill_check',
      targetPlayerIds: ['player-1'],
      subject: 'pokemon',
      attribute: 'dexterity',
      skill: 'stealth',
      modifier: 1,
      reason: 'Avvicinati senza farti notare',
      completedBy: [],
      createdAt: 1000,
    };

    const html = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data,
        masterRequest: pokemonRequest,
        masterRequestPending: true,
      }),
    );

    for (const preset of POKEMON_PRESETS) {
      expect(html).toContain(preset.label);
    }

    // All 11 Pokémon attributes show numeric (N) ratings in check-attr
    const derived = calculateDerivedStats(pkmn, species, 'videogame');
    const expectedAttrLabels = [
      `Forza (${pkmn.attributes.strength})`,
      `Destrezza (${pkmn.attributes.dexterity})`,
      `Vitalità (${pkmn.attributes.vitality})`,
      `Speciale (${pkmn.attributes.special})`,
      `Percezione (${pkmn.attributes.insight})`,
      `Grinta (${pkmn.socialAttributes?.tough})`,
      `Classe (${pkmn.socialAttributes?.cool})`,
      `Bellezza (${pkmn.socialAttributes?.beauty})`,
      `Grazia (${pkmn.socialAttributes?.cute})`,
      `Acume (${pkmn.socialAttributes?.clever})`,
      `Volontà (${derived.maxWill})`,
    ];
    for (const label of expectedAttrLabels) {
      expect(html).toContain(label);
    }

    // Live dice pool preview on Tira Prova matches rolled engine dicePool
    const expectedPool = rollPokemonSkillCheck({
      pokemon: pkmn,
      species,
      defenseMode: 'videogame',
      attribute: 'dexterity',
      skill: 'stealth',
      extraDice: 1,
    }).dicePool;
    expect(html).toContain(`Tira Prova (${expectedPool} d6)`);
  });

  it('matches rollTrainerSkillCheck and rollPokemonSkillCheck dicePool across ranks, skills, paralysis, and clamping', () => {
    const species = makeSpecies();
    const trainer = makeTrainer({ rank: 'ace' });
    const trainerDerived = calculateTrainerDerivedStats(trainer, 'videogame');
    const pkmn = makePokemon({ rank: 'master' });
    const pkmnDerived = calculateDerivedStats(pkmn, species, 'videogame');

    // Trainer standard check
    const trainerRoll = rollTrainerSkillCheck({
      trainer,
      attribute: 'insight',
      skill: 'alert',
      extraDice: 2,
    });
    expect(
      computeStandardPoolPreview({
        actorKind: 'trainer',
        trainer,
        trainerDerived,
        trainerAttr: 'insight',
        trainerSkill: 'alert',
        pokemon: pkmn,
        pokemonDerived: pkmnDerived,
        pokemonSpeciesId: species.id,
        pokemonAttr: 'dexterity',
        pokemonSkill: 'stealth',
        extraDice: 2,
      }),
    ).toBe(trainerRoll.dicePool);

    // Trainer extra skill + negative clamping to 0
    const trainerExtraRoll = rollTrainerSkillCheck({
      trainer,
      attribute: 'beauty',
      extraSkillId: 'climb',
      extraDice: -10,
    });
    expect(
      computeStandardPoolPreview({
        actorKind: 'trainer',
        trainer,
        trainerDerived,
        trainerAttr: 'beauty',
        trainerSkill: 'extra:climb',
        pokemon: pkmn,
        pokemonDerived: pkmnDerived,
        pokemonSpeciesId: species.id,
        pokemonAttr: 'dexterity',
        pokemonSkill: 'stealth',
        extraDice: -10,
      }),
    ).toBe(trainerExtraRoll.dicePool);
    expect(trainerExtraRoll.dicePool).toBe(0);

    // Trainer paralyzed dexterity penalty
    const paralyzedTrainer = makeTrainer({
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const paralyzedTrainerDerived = calculateTrainerDerivedStats(
      paralyzedTrainer,
      'videogame',
    );
    const paralyzedTrainerRoll = rollTrainerSkillCheck({
      trainer: paralyzedTrainer,
      attribute: 'dexterity',
      skill: 'stealth',
      extraDice: 0,
    });
    expect(
      computeStandardPoolPreview({
        actorKind: 'trainer',
        trainer: paralyzedTrainer,
        trainerDerived: paralyzedTrainerDerived,
        trainerAttr: 'dexterity',
        trainerSkill: 'stealth',
        pokemon: pkmn,
        pokemonDerived: pkmnDerived,
        pokemonSpeciesId: species.id,
        pokemonAttr: 'dexterity',
        pokemonSkill: 'stealth',
        extraDice: 0,
      }),
    ).toBe(paralyzedTrainerRoll.dicePool);

    // Pokémon social, will, and paralyzed dexterity checks
    const pkmnSocialRoll = rollPokemonSkillCheck({
      pokemon: pkmn,
      species,
      defenseMode: 'videogame',
      attribute: 'cute',
      skill: 'charm',
      extraDice: -1,
    });
    expect(
      computeStandardPoolPreview({
        actorKind: 'pokemon',
        trainer,
        trainerDerived,
        trainerAttr: 'insight',
        trainerSkill: 'alert',
        pokemon: pkmn,
        pokemonDerived: pkmnDerived,
        pokemonSpeciesId: species.id,
        pokemonAttr: 'cute',
        pokemonSkill: 'charm',
        extraDice: -1,
      }),
    ).toBe(pkmnSocialRoll.dicePool);

    const pkmnWillRoll = rollPokemonSkillCheck({
      pokemon: pkmn,
      species,
      defenseMode: 'videogame',
      attribute: 'will',
      skill: 'none',
      extraDice: 0,
    });
    expect(
      computeStandardPoolPreview({
        actorKind: 'pokemon',
        trainer,
        trainerDerived,
        trainerAttr: 'insight',
        trainerSkill: 'alert',
        pokemon: pkmn,
        pokemonDerived: pkmnDerived,
        pokemonSpeciesId: species.id,
        pokemonAttr: 'will',
        pokemonSkill: 'none',
        extraDice: 0,
      }),
    ).toBe(pkmnWillRoll.dicePool);

    const paralyzedPkmn = makePokemon({
      statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const paralyzedPkmnDerived = calculateDerivedStats(
      paralyzedPkmn,
      species,
      'videogame',
    );
    const paralyzedPkmnRoll = rollPokemonSkillCheck({
      pokemon: paralyzedPkmn,
      species,
      defenseMode: 'videogame',
      attribute: 'dexterity',
      skill: 'evasion',
      extraDice: 0,
    });
    expect(
      computeStandardPoolPreview({
        actorKind: 'pokemon',
        trainer,
        trainerDerived,
        trainerAttr: 'insight',
        trainerSkill: 'alert',
        pokemon: paralyzedPkmn,
        pokemonDerived: paralyzedPkmnDerived,
        pokemonSpeciesId: species.id,
        pokemonAttr: 'dexterity',
        pokemonSkill: 'evasion',
        extraDice: 0,
      }),
    ).toBe(paralyzedPkmnRoll.dicePool);

    expect(getPokemonAttributeRating(pkmn, 'will', pkmnDerived)).toBe(
      pkmnDerived.maxWill,
    );
    expect(getPokemonAttributeRating(null, 'strength', null)).toBe(0);
  });

  it('shows active net pain penalty badge on Tira Prova and omits it for pain-immune attributes (Vitalità / Volontà)', () => {
    // Low HP trainer (1 HP) has pain penalty > 0
    const injuredTrainer = makeTrainer({ currentHp: 1 });
    const injuredDerived = calculateTrainerDerivedStats(
      injuredTrainer,
      'videogame',
    );
    expect(injuredDerived.pain.penalty).toBeGreaterThan(0);

    useGameStore.setState({ trainer: injuredTrainer });

    const htmlNormalAttr = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: null,
        initialMode: 'standard',
        prefillAttribute: 'insight',
        prefillSkill: 'alert',
      }),
    );
    expect(htmlNormalAttr).toContain(`−${injuredDerived.pain.penalty} dolore`);

    const htmlWillAttr = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: null,
        initialMode: 'standard',
        prefillAttribute: 'will',
        prefillSkill: 'alert',
      }),
    );
    expect(htmlWillAttr).not.toContain(' dolore</span>');
  });

  it('consolidates mode switchers into a single 3-way top bar plus actor switcher (at most 2 switcher rows)', () => {
    const html = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data: null,
      }),
    );

    expect(html).toContain('Prova Standard');
    expect(html).toContain('Contrapposto');
    expect(html).toContain('Medicina');
    // Old stacked second switcher labels must not be present
    expect(html).not.toContain('Prova Standard (vs Difficoltà)');
    expect(html).not.toContain('Tiro Contrapposto (A vs B)');
    expect(html).not.toContain('Prova Abilità');

    // Count segmented switcher bars with aria-pressed buttons before the form
    const switcherBars =
      html.match(
        /rounded-xl border border-\[var\(--pr-border\)\] bg-\[var\(--pr-surface-inset\)\] p-1/g,
      ) ?? [];
    expect(switcherBars.length).toBe(2);
  });
});

describe('Deposit feedback, labeled PlayerSummarySheet button, and static PcBoxSubTab card', () => {
  beforeEach(() => {
    mockControllerRef.current = null;
  });

  it('renders a visible Deposita label alongside the Archive icon in PlayerSummarySheet', () => {
    const species = makeSpecies();
    const pkmn = makePokemon();
    const data = makeGameData(species);
    const derived = calculateDerivedStats(pkmn, species, 'videogame');

    const html = renderToStaticMarkup(
      <PlayerSummarySheet
        data={data}
        pokemon={pkmn}
        species={species}
        derived={derived}
        skillLimit={3}
        physicalAttrs={PHYSICAL_ATTRS}
        socialAttrs={SOCIAL_ATTRS}
        skillGroups={SKILL_GROUPS}
        onSendToArena={vi.fn()}
        onEdit={vi.fn()}
        onDepositToBox={vi.fn()}
        canDepositToBox={true}
      />,
    );

    expect(html).toContain('aria-label="Deposita nel Box PC"');
    expect(html).toContain('<span>Deposita</span>');
  });

  it('renders PcBoxSubTab inside a static section card without details/summary or inner pcBoxNotice', () => {
    const species = makeSpecies();
    const pkmn = makePokemon();
    const data = makeGameData(species);
    const fullTeam = Array.from({ length: 6 }, (_, i) =>
      makePokemon({ instanceId: `t-${i}`, nickname: `Mon ${i}` }),
    );
    const ctx = makeBaseTeamCtx({
      effectiveSubTab: 'box',
      team: fullTeam,
      box: [pkmn],
      pcBoxNotice: {
        scope: 'local',
        ok: true,
        text: 'Sparky depositato nel Box PC.',
      },
    });

    const html = renderToStaticMarkup(<PcBoxSubTab ctx={ctx} data={data} />);

    expect(html).toContain('<section aria-label="Box PC Pokémon"');
    expect(html).toContain('Box PC (1)');
    expect(html).toContain('Squadra piena (6/6)');
    expect(html).not.toContain('<details');
    expect(html).not.toContain('<summary');
    expect(html).not.toContain('Sparky depositato nel Box PC.');
  });

  it('hoists pcBoxNotice above the tabpanel in TeamTab with Apri Box PC action on successful Squadra deposit', () => {
    const species = makeSpecies();
    const data = makeGameData(species);

    // 1. Successful deposit while on Squadra: shows banner + Apri Box PC button above tabpanel
    mockControllerRef.current = makeBaseTeamCtx({
      effectiveSubTab: 'squadra',
      pcBoxNotice: {
        scope: 'local',
        ok: true,
        text: 'Sparky depositato nel Box PC.',
      },
    });
    const htmlSuccessSquadra = renderToStaticMarkup(<TeamTab data={data} />);
    const noticeIdx = htmlSuccessSquadra.indexOf(
      'Sparky depositato nel Box PC.',
    );
    const tabpanelIdx = htmlSuccessSquadra.indexOf('role="tabpanel"');
    expect(noticeIdx).toBeGreaterThan(-1);
    expect(tabpanelIdx).toBeGreaterThan(noticeIdx);
    expect(htmlSuccessSquadra).toContain('Apri Box PC');
    expect(htmlSuccessSquadra).toContain('aria-label="Chiudi avviso Box PC"');

    // 2. Blocked deposit while on Squadra: shows error banner without Apri Box PC
    mockControllerRef.current = makeBaseTeamCtx({
      effectiveSubTab: 'squadra',
      pcBoxNotice: {
        scope: 'local',
        ok: false,
        text: 'Devi mantenere almeno 1 Pokémon in squadra.',
      },
    });
    const htmlErrorSquadra = renderToStaticMarkup(<TeamTab data={data} />);
    expect(htmlErrorSquadra).toContain(
      'Devi mantenere almeno 1 Pokémon in squadra.',
    );
    expect(htmlErrorSquadra).not.toContain('Apri Box PC');

    // 3. Notice while already on Box PC: shows banner without Apri Box PC
    mockControllerRef.current = makeBaseTeamCtx({
      effectiveSubTab: 'box',
      pcBoxNotice: {
        scope: 'local',
        ok: true,
        text: 'Sparky ritirato in squadra!',
      },
    });
    const htmlOnBox = renderToStaticMarkup(<TeamTab data={data} />);
    expect(htmlOnBox).toContain('Sparky ritirato in squadra!');
    expect(htmlOnBox).not.toContain('Apri Box PC');
  });

  it('removes dead setProgressionNotice call from handleDepositToBox in useTeamTabController', () => {
    const fnStart = useTeamTabControllerSource.indexOf(
      'const handleDepositToBox =',
    );
    const fnEnd = useTeamTabControllerSource.indexOf(
      'const handleWithdrawFromBox =',
    );
    expect(fnStart).toBeGreaterThan(-1);
    expect(fnEnd).toBeGreaterThan(fnStart);
    const handleDepositBody = useTeamTabControllerSource.slice(fnStart, fnEnd);
    expect(handleDepositBody).not.toContain('setProgressionNotice');
  });
});
