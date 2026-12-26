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

import { enMessages } from '../i18n/en';
import { itMessages, type TranslationKey } from '../i18n/it';
import {
  resetEnDataOverlayForTests,
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnDataOverlayForTests,
  setEnMessagesForTests,
  setLanguage,
  translate,
  type GameDataEnOverlay,
} from '../i18n';

vi.mock('../store/useGameStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../store/useGameStore')>();
  const mockedUseGameStore = Object.assign(
    (selector?: (state: ReturnType<typeof actual.useGameStore.getState>) => unknown) => {
      const state = actual.useGameStore.getState();
      return selector ? selector(state) : state;
    },
    actual.useGameStore,
  );
  return {
    ...actual,
    useGameStore: mockedUseGameStore,
  };
});

import { calculateDerivedStats } from '../engine';
import type { GameData } from '../hooks/useGameData';
import { useGameStore } from '../store/useGameStore';
import type { PokemonInstance, PokemonSpecies } from '../types';
import { DiceTray } from './DiceTray';
import { PlayerSummarySheet } from './PlayerSummarySheet';
import playerSummarySheetSource from './PlayerSummarySheet.tsx?raw';
import { PokedexDialog } from './PokedexDialog';
import pokedexDialogSource from './PokedexDialog.tsx?raw';
import { TrainerDialog } from './TrainerDialog';
import { PHYSICAL_ATTRS, SKILL_GROUPS, SOCIAL_ATTRS } from './team/helpers';

function makeTestSpecies(): PokemonSpecies {
  return {
    id: 'charmander',
    dexNumber: 4,
    name: 'Charmander',
    nameIt: 'Charmander',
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
    recommendedRank: 'starter',
    learnset: [{ moveId: 'ember', rank: 'starter' }],
    heightM: 0.6,
    weightKg: 8.5,
    descriptionIt: 'La fiamma sulla coda indica la sua forza vitale.',
    evolutionInfoIt: 'Evolve in Charmeleon',
  } as unknown as PokemonSpecies;
}

function makeTestGameData(species: PokemonSpecies): GameData {
  const emberMove = {
    id: 'ember',
    name: 'Ember',
    nameIt: 'Braciere',
    type: 'Fire',
    category: 'Special',
    power: 2,
    accuracyAttributes: ['dexterity'],
    accuracySkills: ['channel'],
    damageAttributes: ['special'],
    target: 'Foe',
    range: 'Ranged',
    descriptionIt: 'Lancia piccole fiamme.',
    effectIt: 'Tira 1 dado chance per infliggere Bruciatura 1°.',
  };

  const blazeAbility = {
    id: 'blaze',
    name: 'Blaze',
    nameIt: 'Aiutofuoco',
    descriptionIt: 'Potenzia le mosse Fuoco in difficoltà.',
    effectIt: '+1 dado danno alle mosse Fuoco a PS bassi.',
  };

  const charcoalItem = {
    id: 'charcoal',
    name: 'Charcoal',
    nameIt: 'Carbonella',
    category: 'held',
    descriptionIt: 'Carbone combustibile che potenzia il Fuoco.',
    effectIt: '+1 dado danno alle mosse di tipo Fuoco.',
  };

  return {
    pokedex: [species],
    speciesMap: { [species.id]: species },
    moves: [emberMove],
    movesMap: { ember: emberMove },
    abilities: [blazeAbility],
    abilitiesMap: { blaze: blazeAbility },
    items: [charcoalItem],
    itemsMap: { charcoal: charcoalItem },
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

function makeTestEnOverlay(): GameDataEnOverlay {
  return {
    species: {
      charmander: {
        name: 'Charmander',
        dexEntry: 'The flame on its tail indicates its life force.',
        evolutionInfo: 'Evolves into Charmeleon',
      },
    },
    moves: {
      ember: {
        name: 'Ember',
        effect: 'Roll 1 chance die to inflict Burn 1.',
      },
    },
    abilities: {
      blaze: {
        name: 'Blaze',
        effect: '+1 damage die to Fire moves at low HP.',
      },
    },
    items: {
      charcoal: {
        name: 'Charcoal',
        description: 'Combustible fuel that boosts Fire attacks.',
        effect: '+1 damage die to Fire-type moves.',
      },
    },
  };
}

function makeTestPokemon(): PokemonInstance {
  return {
    instanceId: 'pkmn-i18n-1',
    speciesId: 'charmander',
    nickname: 'Pyro',
    rank: 'rookie',
    abilityId: 'blaze',
    nature: 'Audace',
    heldItem: 'charcoal',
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
      allure: 2,
    },
    currentHp: 4,
    currentWill: 3,
    happiness: 2,
    loyalty: 3,
    trainingPoints: 1,
    statuses: [
      { id: 'paralysis', roundsElapsed: 0, treatmentSuccesses: 0 },
    ],
    knownMoveIds: ['ember'],
  } as unknown as PokemonInstance;
}

describe('Sheet dialogs & DiceTray i18n migration', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests(makeTestEnOverlay());
    useGameStore.getState().resetToDefaults();
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    useGameStore.getState().resetToDefaults();
  });

  it('maintains 1:1 key parity and non-empty values for dice, pokedex, trainer, and summary namespaces', () => {
    const prefixes = ['dice.', 'pokedex.', 'trainer.', 'summary.'];
    const itKeys = Object.keys(itMessages).filter((k) =>
      prefixes.some((p) => k.startsWith(p)),
    );
    const enKeys = Object.keys(enMessages).filter((k) =>
      prefixes.some((p) => k.startsWith(p)),
    );

    expect(itKeys.length).toBeGreaterThan(100);
    expect(enKeys).toEqual(itKeys);

    for (const key of itKeys) {
      const k = key as TranslationKey;
      expect(
        itMessages[k].trim().length,
        `itMessages[${k}] empty`,
      ).toBeGreaterThan(0);
      expect(
        enMessages[k].trim().length,
        `enMessages[${k}] empty`,
      ).toBeGreaterThan(0);
    }
  });

  it('renders DiceTray in Italian and English across empty, standard, and chance-die states', () => {
    setLanguage('it');
    const itEmpty = renderToStaticMarkup(createElement(DiceTray, { dice: [] }));
    expect(itEmpty).toContain(translate('dice.empty', undefined, 'it'));

    const itStandard = renderToStaticMarkup(
      createElement(DiceTray, {
        dice: [6, 4, 2],
        label: 'Attacco',
      }),
    );
    expect(itStandard).toContain('2 Successi');
    expect(itStandard).toContain('Dado 1: 6 (successo critico)');

    setLanguage('en');
    const enEmpty = renderToStaticMarkup(createElement(DiceTray, { dice: [] }));
    expect(enEmpty).toContain(translate('dice.empty', undefined, 'en'));
    expect(enEmpty).not.toContain('Nessun dado');

    const enSingle = renderToStaticMarkup(
      createElement(DiceTray, {
        dice: [6, 2],
        label: 'Attack',
      }),
    );
    expect(enSingle).toContain('1 Success');
    expect(enSingle).toContain('Die 1: 6 (critical success)');
    expect(enSingle).not.toContain('Successo');
    expect(enSingle).not.toContain('successo critico');

    const enChanceTriggered = renderToStaticMarkup(
      createElement(DiceTray, {
        dice: [6],
        mode: 'chance',
      }),
    );
    expect(enChanceTriggered).toContain(
      translate('dice.chanceTriggered', undefined, 'en'),
    );
    expect(enChanceTriggered).not.toContain('Attivato');

    const enChanceMissed = renderToStaticMarkup(
      createElement(DiceTray, {
        dice: [3],
        mode: 'chance',
      }),
    );
    expect(enChanceMissed).toContain(
      translate('dice.chanceNotTriggered', undefined, 'en'),
    );
    expect(enChanceMissed).not.toContain('Non attivato');
  });

  it('renders PokedexDialog in Italian and English and removes legacy Italian-only maps and collation', () => {
    const species = makeTestSpecies();
    const gameData = makeTestGameData(species);

    setLanguage('it');
    const itHtml = renderToStaticMarkup(
      createElement(PokedexDialog, {
        open: true,
        onClose: vi.fn(),
        data: gameData,
      }),
    );
    expect(itHtml).toContain('Tutti i Tipi');
    expect(itHtml).toContain('Cerca per nome o numero Dex');
    expect(itHtml).toContain('Fuoco');

    setLanguage('en');
    const enHtml = renderToStaticMarkup(
      createElement(PokedexDialog, {
        open: true,
        onClose: vi.fn(),
        data: gameData,
      }),
    );
    expect(enHtml).toContain('All Types');
    expect(enHtml).toContain('Search by name or Dex number');
    expect(enHtml).toContain('Fire');
    expect(enHtml).not.toContain('Tutti i Tipi');
    expect(enHtml).not.toContain('Cerca per nome');
    expect(enHtml).not.toContain('Nessuna specie corrisponde');

    expect(pokedexDialogSource).not.toContain('ATTR_LABELS_IT');
    expect(pokedexDialogSource).not.toContain('TYPE_LABELS_IT');
    expect(pokedexDialogSource).not.toContain("localeCompare(b.name, 'it')");
    expect(pokedexDialogSource).toContain('compareLocalizedText');
  });

  it('renders TrainerDialog in Italian and English while preserving canonical Italian nature option values', () => {
    useGameStore.getState().updateTrainer({
      name: 'Ash',
      nature: 'Audace',
      rank: 'starter',
      ageGroup: 'teen',
    });

    setLanguage('it');
    const itHtml = renderToStaticMarkup(
      createElement(TrainerDialog, {
        open: true,
        onClose: vi.fn(),
      }),
    );
    expect(itHtml).toContain('Scheda Allenatore');
    expect(itHtml).toContain('Profilo &amp; Salute');
    expect(itHtml).toContain('Attributi &amp; Abilità');
    expect(itHtml).toContain('Medaglie, Fiocchi &amp; Traguardi');
    expect(itHtml).toContain('option value="Audace" selected="">Audace</option>');

    setLanguage('en');
    const enHtml = renderToStaticMarkup(
      createElement(TrainerDialog, {
        open: true,
        onClose: vi.fn(),
      }),
    );
    expect(enHtml).toContain('Trainer Sheet');
    expect(enHtml).toContain('Profile &amp; Vitals');
    expect(enHtml).toContain('Attributes &amp; Skills');
    expect(enHtml).toContain('Badges, Ribbons &amp; Milestones');
    expect(enHtml).toContain('Age Group');
    expect(enHtml).toContain('option value="Audace" selected="">Brave</option>');
    expect(enHtml).not.toContain('Scheda Allenatore');
    expect(enHtml).not.toContain('Attributi &amp; Abilità');
    expect(enHtml).not.toContain('Fascia d&#x27;Età');
    expect(enHtml).not.toContain('Salva e Chiudi');
  });

  it('renders PlayerSummarySheet in Italian and English with localized labels and data overlays', () => {
    const species = makeTestSpecies();
    const gameData = makeTestGameData(species);
    const pokemon = makeTestPokemon();
    const derived = calculateDerivedStats(pokemon, species, 'videogame');

    const commonProps = {
      data: gameData,
      pokemon,
      species,
      derived,
      skillLimit: 2,
      physicalAttrs: PHYSICAL_ATTRS,
      socialAttrs: SOCIAL_ATTRS,
      skillGroups: SKILL_GROUPS,
      onSendToArena: vi.fn(),
      onEdit: vi.fn(),
      onAdjustHp: vi.fn(),
      onAdjustWill: vi.fn(),
      onSetHappiness: vi.fn(),
      onSetLoyalty: vi.fn(),
    };

    setLanguage('it');
    const itHtml = renderToStaticMarkup(
      createElement(PlayerSummarySheet, commonProps),
    );
    expect(itHtml).toContain('aria-label="Riduci PS"');
    expect(itHtml).toContain('aria-label="Aumenta PV"');
    expect(itHtml).toContain('Aiutofuoco');
    expect(itHtml).toContain('Carbonella');
    expect(itHtml).toContain('Braciere');
    expect(itHtml).toContain('Audace');
    expect(itHtml).toContain('Paralisi');
    expect(itHtml).toContain('Debolezze');

    setLanguage('en');
    const enHtml = renderToStaticMarkup(
      createElement(PlayerSummarySheet, commonProps),
    );
    expect(enHtml).toContain('aria-label="Decrease HP"');
    expect(enHtml).toContain('aria-label="Increase Will"');
    expect(enHtml).toContain('Blaze');
    expect(enHtml).toContain('+1 damage die to Fire moves at low HP.');
    expect(enHtml).toContain('Charcoal');
    expect(enHtml).toContain('Ember');
    expect(enHtml).toContain('Roll 1 chance die to inflict Burn 1.');
    expect(enHtml).toContain('Brave');
    expect(enHtml).toContain('Paralysis');
    expect(enHtml).toContain('Weaknesses');
    expect(enHtml).toContain('Charm');
    expect(enHtml).toContain('aria-label="Happiness: 1"');
    expect(enHtml).toContain('aria-label="Loyalty: 1"');
    expect(enHtml).not.toContain('Riduci PS');
    expect(enHtml).not.toContain('Aiutofuoco');
    expect(enHtml).not.toContain('Carbonella');
    expect(enHtml).not.toContain('Braciere');
    expect(enHtml).not.toContain('Debolezze');
    expect(enHtml).not.toContain('Punti Allenamento');

    expect(playerSummarySheetSource).not.toContain('CATEGORY_LABEL');
    expect(playerSummarySheetSource).not.toContain('ATTR_SHORT_LABEL');
    expect(playerSummarySheetSource).not.toContain('SKILL_SHORT_LABEL');
  });
});
