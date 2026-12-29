import { createElement } from 'react';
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

import {
  normalizeTrainer,
  rollPokemonSkillCheck,
  rollTrainerSkillCheck,
  skillCheckResultToOpposedContender,
} from '../engine';
import type { GameData } from '../hooks/useGameData';
import {
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnDataOverlayForTests,
  setEnMessagesForTests,
  setLanguage,
  type GameDataEnOverlay,
} from '../i18n';
import { enMessages } from '../i18n/en';
import { itMessages, type TranslationKey } from '../i18n/it';
import { useGameStore } from '../store/useGameStore';
import { useRoomStore } from '../store/useRoomStore';
import type {
  ExtendedCheckState,
  ItemData,
  MasterSkillCheckRequest,
  PokemonInstance,
  PokemonSpecies,
} from '../types';
import { SkillCheckDialog } from './SkillCheckDialog';
import skillCheckDialogSource from './SkillCheckDialog.tsx?raw';
import {
  formatMedicineRollSummary,
  formatMedicineTreatmentFeedback,
} from './skillCheckMedicineFormat';
import { translate } from '../i18n/translate';

function makeSpecies(): PokemonSpecies {
  return {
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
    abilities: ['static'],
    learnset: [],
  } as unknown as PokemonSpecies;
}

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'pikachu',
    nickname: 'Sparky',
    rank: 'rookie',
    nature: 'Allegra',
    abilityId: 'static',
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: {
      tough: 2,
      cool: 3,
      beauty: 2,
      cute: 4,
      clever: 2,
    },
    skills: {
      brawl: 1,
      channel: 2,
      clash: 1,
      evasion: 2,
      alert: 2,
      athletic: 1,
      nature: 1,
      stealth: 2,
      charm: 3,
      etiquette: 1,
      intimidate: 1,
      perform: 2,
    },
    currentHp: 4,
    lethalDamage: 1,
    currentWill: 3,
    knownMoveIds: [],
    statuses: [{ id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 }],
    happiness: 2,
    loyalty: 2,
    heldItem: undefined,
    trainingPoints: 0,
    ...overrides,
  };
}

function makeGameData(species: PokemonSpecies): GameData {
  const items: ItemData[] = [
    {
      id: 'antidoto',
      nameIt: 'Antidoto',
      category: 'status',
      price: 100,
      effectIt: 'Cura Avvelenamento.',
      curesStatuses: ['poison'],
    },
    {
      id: 'pozione',
      nameIt: 'Pozione',
      category: 'healing',
      price: 200,
      effectIt: 'Ripristina 2 PS.',
      healHp: 2,
    },
    {
      id: 'baccapesca',
      nameIt: 'Baccapesca',
      category: 'berry',
      price: 50,
      effectIt: 'Cura Avvelenamento.',
      curesStatuses: ['poison'],
    },
  ];
  return {
    pokedex: [species],
    speciesMap: { [species.id]: species },
    moves: [],
    movesMap: {},
    abilities: [],
    abilitiesMap: {},
    items,
    itemsMap: Object.fromEntries(items.map((it) => [it.id, it])),
    typeChart: {} as GameData['typeChart'],
  };
}

const initialGameState = useGameStore.getState();

describe('SkillCheckDialog i18n (IT + EN)', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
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

  it('maintains 1:1 key parity and non-empty values for all skillCheck.* keys', () => {
    const itKeys = (Object.keys(itMessages) as TranslationKey[])
      .filter((k) => k.startsWith('skillCheck.'))
      .sort();
    const enKeys = (Object.keys(enMessages) as TranslationKey[])
      .filter((k) => k.startsWith('skillCheck.'))
      .sort();

    expect(itKeys.length).toBeGreaterThan(50);
    expect(enKeys).toEqual(itKeys);
    for (const key of itKeys) {
      expect(itMessages[key].trim().length, `itMessages[${key}]`).toBeGreaterThan(0);
      expect(enMessages[key].trim().length, `enMessages[${key}]`).toBeGreaterThan(0);
    }
  });

  it('removes legacy Italian maps, direct item.nameIt reads, and hardcoded Italian collation', () => {
    expect(skillCheckDialogSource).toContain('useI18n');
    expect(skillCheckDialogSource).toContain('compareLocalizedText');
    expect(skillCheckDialogSource).toContain('getLocalizedItemName');
    expect(skillCheckDialogSource).toContain('getLocalizedAttributeLabel');
    expect(skillCheckDialogSource).toContain('getLocalizedSkillLabel');
    expect(skillCheckDialogSource).toContain('getLocalizedStatusLabel');
    expect(skillCheckDialogSource).not.toContain('STATUS_LABELS_IT');
    expect(skillCheckDialogSource).not.toContain('TRAINER_ATTR_LABELS_IT');
    expect(skillCheckDialogSource).not.toMatch(/\.localeCompare\([^)]*['"]it/);
    expect(skillCheckDialogSource).not.toContain('meta?.nameIt');
    expect(skillCheckDialogSource).not.toContain('.summaryIt');
  });

  it('renders Standard Trainer mode in Italian and English with localized presets, attributes, skills, and Will controls', () => {
    const species = makeSpecies();
    const pkmn = makePokemon();
    const data = makeGameData(species);
    const activeExtended: ExtendedCheckState = {
      id: 'ext-1',
      title: 'Defuse Generator',
      targetSuccesses: 6,
      currentSuccesses: 2,
      currentRound: 1,
      maxRounds: 4,
      status: 'active',
      contributions: [],
      createdAt: 1000,
    };
    useGameStore.setState({
      team: [pkmn],
      extendedCheck: activeExtended,
    });

    setLanguage('it');
    const itHtml = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data,
        initialMode: 'standard',
      }),
    );
    expect(itHtml).toContain('Prove Fuori Combattimento');
    expect(itHtml).toContain('Prova Standard');
    expect(itHtml).toContain('Contrapposto');
    expect(itHtml).toContain('Medicina');
    expect(itHtml).toContain('Esplorazione (Per + Allerta)');
    expect(itHtml).toContain('Spendi 1 PV (+1 successo automatico)');
    expect(itHtml).toContain('Resisti al Dolore');
    expect(itHtml).toContain('Somma questo tiro alla Prova Estesa attiva');

    setLanguage('en');
    const enHtml = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data,
        initialMode: 'standard',
      }),
    );
    expect(enHtml).toContain('Out-of-Combat Skill Checks');
    expect(enHtml).toContain('Corebook 3.0 d6 Pool · 4+ = Success');
    expect(enHtml).toContain('Standard Check');
    expect(enHtml).toContain('Opposed');
    expect(enHtml).toContain('Medicine');
    expect(enHtml).toContain('Exploration (Ins + Alert)');
    expect(enHtml).toContain('First Aid (Clever + Medicine)');
    expect(enHtml).toContain('Spend 1 Will (+1 automatic success)');
    expect(enHtml).toContain('Endure Pain');
    expect(enHtml).toContain('Add this roll to the active Extended Check');
    expect(enHtml).toContain('2 / 6 successes');
    expect(enHtml).toContain('label="Combat"');
    expect(enHtml).toContain('label="Survival"');
    expect(enHtml).toContain('label="Social"');
    expect(enHtml).toContain('label="Knowledge"');
    expect(enHtml).toContain('Insight (');
    expect(enHtml).toContain('Roll Check (');
    expect(enHtml).not.toContain('Prove Fuori Combattimento');
    expect(enHtml).not.toContain('Resisti al Dolore');
    expect(enHtml).not.toContain('Spendi 1 PV');
  });

  it('renders Pokémon mode presets, attributes, and skills in English', () => {
    const species = makeSpecies();
    const pkmn = makePokemon();
    const data = makeGameData(species);
    useGameStore.setState({ team: [pkmn] });

    const pokemonRequest: MasterSkillCheckRequest = {
      id: 'req-en-pkmn',
      kind: 'skill_check',
      targetPlayerIds: ['player-1'],
      subject: 'pokemon',
      attribute: 'cute',
      skill: 'charm',
      modifier: 0,
      reason: 'Win over the crowd',
      completedBy: [],
      createdAt: 1000,
    };

    setLanguage('en');
    const enHtml = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data,
        masterRequest: pokemonRequest,
        masterRequestPending: true,
      }),
    );

    expect(enHtml).toContain('Master Request — Pre-filled Check');
    expect(enHtml).toContain('Note: Win over the crowd');
    expect(enHtml).toContain('Allure (Cute + Allure)');
    expect(enHtml).toContain('Performance (Cool + Perform)');
    expect(enHtml).toContain('Sparky (Will 3)');
    expect(enHtml).toContain('Strength (2)');
    expect(enHtml).toContain('Insight (2)');
    expect(enHtml).toContain('Allure (3)');
    expect(enHtml).not.toContain('Fascino (Grazia + Fascino)');
    expect(enHtml).not.toContain('Richiesta del Master');
  });

  it('renders Opposed mode in English via Master opposed request', () => {
    const species = makeSpecies();
    const pkmn = makePokemon();
    const data = makeGameData(species);
    useGameStore.setState({ team: [pkmn] });

    const opposedRequest: MasterSkillCheckRequest = {
      id: 'req-en-opp',
      kind: 'skill_check',
      targetPlayerIds: ['player-1'],
      subject: 'trainer',
      attribute: 'strength',
      skill: 'athletic',
      opposed: true,
      reason: 'Arm wrestling match',
      completedBy: [],
      createdAt: 1000,
    };

    setLanguage('en');
    const enHtml = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data,
        masterRequest: opposedRequest,
        masterRequestPending: true,
      }),
    );

    expect(enHtml).toContain('Contender A');
    expect(enHtml).toContain('Contender B');
    expect(enHtml).toContain('NPC / Pool');
    expect(enHtml).toContain('Opponent / Master');
    expect(enHtml).toContain('Roll Opposed (A vs B)');
    expect(enHtml).not.toContain('Sfidante A');
    expect(enHtml).not.toContain('Tira Contrapposto');
  });

  it('renders Medicine mode in English with localized statuses, treatment labels, and EN-sorted backpack items', () => {
    const species = makeSpecies();
    const pkmn = makePokemon({
      statuses: [{ id: 'badlyPoisoned', roundsElapsed: 0, treatmentSuccesses: 0 }],
    });
    const data = makeGameData(species);
    const enOverlay: GameDataEnOverlay = {
      species: {},
      moves: {},
      abilities: {},
      items: {
        antidoto: { name: 'Antidote', effect: 'Cures Poison.' },
        pozione: { name: 'Potion', effect: 'Restores 2 HP.' },
        baccapesca: { name: 'Pecha Berry', effect: 'Cures Poison.' },
      },
    };
    setEnDataOverlayForTests(enOverlay);
    useGameStore.setState({
      team: [pkmn],
      trainer: {
        ...initialGameState.trainer,
        inventory: {
          pozione: 2,
          baccapesca: 3,
          antidoto: 1,
        },
      },
    });

    setLanguage('en');
    const enHtml = renderToStaticMarkup(
      createElement(SkillCheckDialog, {
        open: true,
        onClose: () => {},
        data,
        initialMode: 'medicine',
      }),
    );

    expect(enHtml).toContain('Guided Medicine Check (Out of Combat)');
    expect(enHtml).toContain('1. Target');
    expect(enHtml).toContain('2. Treatment Type');
    expect(enHtml).toContain('HP Recovery');
    expect(enHtml).toContain('Lethal Damage');
    expect(enHtml).toContain('Status Ailment');
    expect(enHtml).toContain('Badly Poisoned');
    expect(enHtml).toContain('3. Backpack Item (optional)');
    expect(enHtml).toContain('No item — Medicine check only');
    expect(enHtml).toContain('Roll Medicine Check (');
    expect(enHtml).toContain('Apply Treatment');
    expect(enHtml).not.toContain('Prova Guidata Medicina');
    expect(enHtml).not.toContain('Intossicazione');

    // Verify EN localized item sorting: Antidote < Pecha Berry < Potion
    const idxAntidote = enHtml.indexOf('Antidote (x1)');
    const idxPecha = enHtml.indexOf('Pecha Berry (x3)');
    const idxPotion = enHtml.indexOf('Potion (x2)');
    expect(idxAntidote).toBeGreaterThan(-1);
    expect(idxPecha).toBeGreaterThan(idxAntidote);
    expect(idxPotion).toBeGreaterThan(idxPecha);
  });

  it('formats medicine roll summaries and treatment feedback in IT and EN from structured fields without Italian leaks', () => {
    const tIt = (
      key: TranslationKey,
      params?: Record<string, string | number>,
    ) => translate(key, params, 'it');
    const tEn = (
      key: TranslationKey,
      params?: Record<string, string | number>,
    ) => translate(key, params, 'en');

    const successRoll = {
      dicePool: 6,
      successes: 3,
      difficulty: 2,
      succeeded: true,
      painPenalty: 1,
      confusionPenalty: 1,
    };
    const itRollText = formatMedicineRollSummary(successRoll, tIt);
    const enRollText = formatMedicineRollSummary(successRoll, tEn);
    expect(itRollText).toBe(
      'Medicina (6 d6 vs diff. 2 [Dolore -1, Confusione -1] → 3 succ.): trattamento riuscito!',
    );
    expect(enRollText).toBe(
      'Medicine (6 d6 vs diff. 2 [Pain -1, Confusion -1] → 3 succ.): treatment succeeded!',
    );

    const failRoll = {
      dicePool: 4,
      successes: 0,
      difficulty: 2,
      succeeded: false,
    };
    expect(formatMedicineRollSummary(failRoll, tEn)).toBe(
      'Medicine (4 d6 vs diff. 2 → 0 succ.): no effect without extra support.',
    );

    const injuredPkmn = makePokemon({
      nickname: 'Sparky',
      currentHp: 2,
      lethalDamage: 3,
      statuses: [{ id: 'burn1', roundsElapsed: 0, treatmentSuccesses: 0 }],
      healLockedUntilNextDay: true,
    });

    // Applied HP with Master Override
    expect(
      formatMedicineTreatmentFeedback(
        {
          ok: true,
          mode: 'hp',
          target: injuredPkmn,
          targetMaxHp: 6,
          successes: 2,
          allowMasterOverride: true,
        },
        tEn,
      ),
    ).toBe(
      'Sparky: restored +4 HP via Medicine (Master Override: bypassed heal lock until next day).',
    );

    // Applied Lethal with remaining wounds stabilized
    expect(
      formatMedicineTreatmentFeedback(
        {
          ok: true,
          mode: 'lethal',
          target: injuredPkmn,
          targetMaxHp: 6,
          successes: 2,
          allowMasterOverride: true,
        },
        tEn,
      ),
    ).toBe(
      'Sparky: healed 2 Lethal Damage via Medicine (remaining wounds stabilized) (Master Override: bypassed heal lock until next day).',
    );

    // Applied Status
    expect(
      formatMedicineTreatmentFeedback(
        {
          ok: true,
          mode: 'status',
          target: injuredPkmn,
          targetMaxHp: 6,
          successes: 1,
        },
        tEn,
      ),
    ).toBe('Sparky: status ailment cured via Medicine.');

    // Error paths in EN (no Italian leaks)
    expect(
      formatMedicineTreatmentFeedback(
        {
          ok: false,
          mode: 'hp',
          target: injuredPkmn,
          targetMaxHp: 6,
          successes: 0,
        },
        tEn,
      ),
    ).toBe('Not enough successes to complete the medical treatment.');

    expect(
      formatMedicineTreatmentFeedback(
        {
          ok: false,
          mode: 'hp',
          target: injuredPkmn,
          targetMaxHp: 6,
          successes: 2,
          consumedItemId: 'pozione',
          consumedItemLabel: 'Potion',
          inventoryQty: 0,
        },
        tEn,
      ),
    ).toBe('Item Potion is missing from the inventory.');

    expect(
      formatMedicineTreatmentFeedback(
        {
          ok: false,
          mode: 'hp',
          target: { ...injuredPkmn, currentHp: 0, healLockedUntilNextDay: false },
          targetMaxHp: 6,
          successes: 2,
        },
        tEn,
      ),
    ).toBe('Sparky is fainted: a Revive is required to revive it.');

    expect(
      formatMedicineTreatmentFeedback(
        {
          ok: false,
          mode: 'hp',
          target: injuredPkmn,
          targetMaxHp: 6,
          successes: 2,
        },
        tEn,
      ),
    ).toContain('cannot recover more HP until the next day');

    // Italian parity check
    expect(
      formatMedicineTreatmentFeedback(
        {
          ok: true,
          mode: 'hp',
          target: { ...injuredPkmn, healLockedUntilNextDay: false },
          targetMaxHp: 6,
          successes: 2,
        },
        tIt,
      ),
    ).toBe('Sparky: recuperati +4 PS tramite Medicina.');
  });

  it('attaches structured attributeKey/skillKey on opposed contenders and localizes opposed DiceTray labels in EN', () => {
    const trainer = normalizeTrainer({
      name: 'Red',
      strength: 3,
      skills: { athletic: 2 },
    });
    const trainerRoll = rollTrainerSkillCheck(
      { trainer, attribute: 'strength', skill: 'athletic' },
      () => 0.9,
    );
    const trainerContender = skillCheckResultToOpposedContender(
      trainerRoll,
      undefined,
      { attributeKey: 'strength', skillKey: 'athletic' },
    );
    expect(trainerContender.attributeKey).toBe('strength');
    expect(trainerContender.skillKey).toBe('athletic');
    expect(trainerContender.labelIt).toBe('Forza + Atletica');

    const species = makeSpecies();
    const pkmn = makePokemon();
    const pkmnRoll = rollPokemonSkillCheck(
      {
        pokemon: pkmn,
        species,
        defenseMode: 'videogame',
        attribute: 'dexterity',
        skill: 'evasion',
      },
      () => 0.9,
    );
    const pkmnContender = skillCheckResultToOpposedContender(
      pkmnRoll,
      pkmn.nickname,
      { attributeKey: 'dexterity', skillKey: 'evasion' },
    );
    expect(pkmnContender.attributeKey).toBe('dexterity');
    expect(pkmnContender.skillKey).toBe('evasion');
    expect(pkmnContender.labelIt).toBe('Destrezza + Evasione');

    // SkillCheckDialog no longer renders latestOpposed.contenderA/B.labelIt directly
    expect(skillCheckDialogSource).not.toContain(
      'latestOpposed.contenderA.labelIt',
    );
    expect(skillCheckDialogSource).not.toContain(
      'latestOpposed.contenderB.labelIt',
    );
    expect(skillCheckDialogSource).toContain('contender.attributeKey');
    expect(skillCheckDialogSource).toContain(
      'getLocalizedAttributeLabel(contender.attributeKey, lang)',
    );
    expect(skillCheckDialogSource).toContain(
      'getLocalizedSkillLabel(contender.skillKey, lang)',
    );
  });
});
