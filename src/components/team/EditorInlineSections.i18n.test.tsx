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

import {
  MAX_TOTAL_VITAMINS_PER_POKEMON,
  RANK_CONFIGS,
  calculateDerivedStats,
  normalizeTrainer,
} from '../../engine';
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
import type {
  ItemData,
  MoveData,
  PokemonInstance,
  PokemonSpecies,
  TypeChart,
} from '../../types';
import { EditorMovesSection } from './EditorMovesSection';
import editorMovesSource from './EditorMovesSection.tsx?raw';
import { EditorProgressionSection } from './EditorProgressionSection';
import editorProgressionSource from './EditorProgressionSection.tsx?raw';
import { EditorStatsSection } from './EditorStatsSection';
import editorStatsSource from './EditorStatsSection.tsx?raw';
import type { TeamTabCtx } from './useTeamTabController';

const EMPTY_TYPE_CHART = {} as TypeChart;

const SPECIES_PIKACHU: PokemonSpecies = {
  id: 'pikachu',
  dexNumber: 25,
  name: 'Pikachu',
  types: ['Electric'],
  baseHp: 3,
  attributes: {
    strength: { min: 2, max: 4 },
    dexterity: { min: 2, max: 5 },
    vitality: { min: 2, max: 4 },
    special: { min: 2, max: 4 },
    insight: { min: 2, max: 4 },
  },
  abilities: ['static'],
  suggestedRank: 'rookie',
  evolutiveStage: 'Second',
  descriptionIt: 'Pokémon Topo Elettrico.',
  evolutionInfoIt: 'Evolve con Pietratuono',
  heightM: 0.4,
  weightKg: 6.0,
  learnset: [],
};

const SPECIES_RAICHU: PokemonSpecies = {
  ...SPECIES_PIKACHU,
  id: 'raichu',
  dexNumber: 26,
  name: 'Raichu',
  evolutionInfoIt: '',
};

const MOVE_THUNDERBOLT: MoveData = {
  id: 'fulmine',
  name: 'Thunderbolt',
  nameIt: 'Fulmine',
  type: 'Electric',
  category: 'Special',
  power: 3,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['channel'],
  damageAttributes: ['special'],
  target: 'single',
  effectIt: 'Può paralizzare il bersaglio.',
};

const MOVE_TAIL_WHIP: MoveData = {
  id: 'colpocoda',
  name: 'Tail Whip',
  nameIt: 'Colpocoda',
  type: 'Normal',
  category: 'Support',
  power: 0,
  accuracyAttributes: ['cute'],
  accuracySkills: ['charm'],
  damageAttributes: [],
  target: 'allFoes',
  effectIt: 'Riduce la Difesa dei nemici.',
};

const ITEM_PROTEIN: ItemData = {
  id: 'proteina',
  nameIt: 'Proteina',
  category: 'vitamin',
  price: 2000,
  effectIt: 'Aumenta permanentemente Forza di +1.',
};

const ITEM_RARE_CANDY: ItemData = {
  id: 'caramella-rara',
  nameIt: 'Caramella Rara',
  category: 'vitamin',
  price: 5000,
  effectIt: 'Aumenta permanentemente un attributo a scelta di +1.',
  isRareCandy: true,
};

const ITEM_THUNDER_STONE: ItemData = {
  id: 'pietratuono',
  nameIt: 'Pietratuono',
  category: 'evolution',
  price: 2500,
  effectIt: 'Fa evolvere alcuni Pokémon di tipo Elettro.',
};

const MOCK_DATA: GameData = {
  pokedex: [SPECIES_PIKACHU, SPECIES_RAICHU],
  speciesMap: {
    pikachu: SPECIES_PIKACHU,
    raichu: SPECIES_RAICHU,
  },
  moves: [MOVE_THUNDERBOLT, MOVE_TAIL_WHIP],
  movesMap: {
    fulmine: MOVE_THUNDERBOLT,
    colpocoda: MOVE_TAIL_WHIP,
  },
  abilities: [],
  abilitiesMap: {},
  items: [ITEM_PROTEIN, ITEM_RARE_CANDY, ITEM_THUNDER_STONE],
  itemsMap: {
    proteina: ITEM_PROTEIN,
    'caramella-rara': ITEM_RARE_CANDY,
    pietratuono: ITEM_THUNDER_STONE,
  },
  typeChart: EMPTY_TYPE_CHART,
};

const MOCK_EN_OVERLAY = {
  species: {
    pikachu: {
      name: 'Pikachu',
      evolutionInfo: 'Evolves with Thunder Stone',
    },
    raichu: {
      name: 'Raichu',
    },
  },
  moves: {
    fulmine: {
      name: 'Thunderbolt',
      effect: 'May paralyze the target.',
    },
    colpocoda: {
      name: 'Tail Whip',
      effect: 'Lowers enemy Defense.',
    },
  },
  abilities: {},
  items: {
    proteina: {
      name: 'Protein',
      effect: 'Permanently increases Strength by +1.',
    },
    'caramella-rara': {
      name: 'Rare Candy',
      effect: 'Permanently increases a chosen attribute by +1.',
    },
    pietratuono: {
      name: 'Thunder Stone',
      effect: 'Evolves certain Electric-type Pokémon.',
    },
  },
};

function makePokemon(overrides: Partial<PokemonInstance> = {}): PokemonInstance {
  return {
    instanceId: 'pkmn-1',
    speciesId: 'pikachu',
    nickname: 'Sparky',
    rank: 'starter',
    nature: 'Allegra',
    abilityId: 'static',
    happiness: 3,
    loyalty: 4,
    attributes: {
      strength: 2,
      dexterity: 3,
      vitality: 2,
      special: 3,
      insight: 2,
    },
    socialAttributes: {
      tough: 1,
      cool: 2,
      beauty: 1,
      cute: 2,
      clever: 1,
    },
    skills: {
      brawl: 1,
      channel: 1,
      evasion: 1,
    },
    knownMoveIds: ['fulmine', 'colpocoda', 'legacy-move-id'],
    currentHp: 5,
    currentWill: 4,
    statuses: [],
    trainingPoints: 6,
    heldItem: undefined,
    ...overrides,
  };
}

function makeSpending(overrides: Partial<NonNullable<TeamTabCtx['spending']>> = {}) {
  return {
    attributePointsSpent: 0,
    attributePointsBudget: 2,
    attributePointsRemaining: 2,
    socialPointsSpent: 1,
    socialPointsBudget: 2,
    socialPointsRemaining: 1,
    skillPointsSpent: 2,
    skillPointsBudget: 5,
    skillPointsRemaining: 3,
    skillLimit: 2,
    ...overrides,
  } as NonNullable<TeamTabCtx['spending']>;
}

function makeCtx(overrides: Partial<TeamTabCtx> = {}): TeamTabCtx {
  const pokemon = overrides.selectedPokemon ?? makePokemon();
  const trainer = overrides.normalizedTrainer ?? {
    ...normalizeTrainer({}),
    rank: 'starter' as const,
    inventory: {
      proteina: 2,
      'caramella-rara': 1,
      pietratuono: 1,
    },
  };
  const derived =
    overrides.derived ??
    calculateDerivedStats(pokemon, SPECIES_PIKACHU, 'videogame', MOCK_DATA.itemsMap);
  const spending = overrides.spending ?? makeSpending();

  return {
    derived,
    editAccordions: {
      identity: false,
      stats: true,
      moves: true,
      progression: true,
    },
    effectiveMasterRankCeilingOverride: false,
    effectiveMasterVitaminOverride: false,
    evolveBusy: false,
    handleChangeAttr: vi.fn(),
    handleChangeSkill: vi.fn(),
    handleChangeSocial: vi.fn(),
    handleOneClickStoneEvolve: vi.fn(),
    handleOpenEvolveModal: vi.fn(),
    handleOpenMovesModal: vi.fn(),
    handleQuickUseVitamin: vi.fn(),
    handleRankUp: vi.fn(),
    handleRetrain: vi.fn(),
    handleToggleMove: vi.fn(),
    isMasterControl: true,
    nextRankConfig: RANK_CONFIGS.rookie,
    nextRankId: 'rookie',
    normalizedTrainer: trainer,
    ownedVitamins: [ITEM_PROTEIN, ITEM_RARE_CANDY],
    rareCandyAttr: 'strength',
    selectedEvolutionReadiness: {
      isReady: true,
      triggerKind: 'stone',
      requiredStoneItemId: 'pietratuono',
      summaryIt: 'Sparky è pronto ad evolversi (Pietratuono).',
      readyOptions: [
        {
          targetSpecies: SPECIES_RAICHU,
          isReady: true,
          requiredStoneItemId: 'pietratuono',
          reasonIt: 'Pietratuono disponibile',
        },
      ],
      allOptions: [],
    },
    selectedPokemon: pokemon,
    selectedSpecies: SPECIES_PIKACHU,
    selectedVitaminsUsed: 1,
    setMasterRankCeilingOverride: vi.fn(),
    setMasterVitaminOverride: vi.fn(),
    setRareCandyAttr: vi.fn(),
    spendTpOnRankUp: true,
    spending,
    toggleEditAccordion: vi.fn(),
    trainer,
    vitaminBusy: false,
    wouldExceedTrainerRank: true,
    ...overrides,
  } as unknown as TeamTabCtx;
}

describe('Editor inline sections i18n (PR 2)', () => {
  beforeEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
    setEnMessagesForTests(enMessages);
    setEnDataOverlayForTests(MOCK_EN_OVERLAY);
  });

  afterEach(() => {
    resetLanguageStoreForTests();
    resetEnMessagesForTests();
    resetEnDataOverlayForTests();
  });

  describe('EditorStatsSection', () => {
    it('renders in Italian preserving exact legacy wording', () => {
      setLanguage('it');
      const pokemon = makePokemon();
      const spending = makeSpending();
      const html = renderToStaticMarkup(
        createElement(EditorStatsSection, {
          ctx: makeCtx({ selectedPokemon: pokemon, spending }),
          selectedPokemon: pokemon,
          selectedSpecies: SPECIES_PIKACHU,
          spending,
        }),
      );

      expect(html).toContain('2. Attributi, Abilità &amp; Statistiche Sociali');
      expect(html).toContain('Attr 2 · Soc 1 · Abil 3');
      expect(html).toContain('Attributi Fisici &amp; Mentali');
      expect(html).toContain('Rimasti: 2 / 2');
      expect(html).toContain('Forza');
      expect(html).toContain('Percezione');
      expect(html).toContain(`💊 Vitamine (1/${MAX_TOTAL_VITAMINS_PER_POKEMON})`);
      expect(html).toContain('Override Master');
      expect(html).toContain('aria-label="Attributo per Caramella Rara"');
      expect(html).toContain('Caramella Rara');
      expect(html).toContain('title="Aumenta permanentemente un attributo a scelta di +1."');
      expect(html).toContain('Proteina');
      expect(html).toContain('title="Aumenta permanentemente Forza di +1."');
      expect(html).toContain('Attributi Sociali');
      expect(html).toContain('Grinta');
      expect(html).toContain('Abilità (Limite Rango: max 2)');
      expect(html).toContain('Punti Rimasti: 3 / 5');
      expect(html).toContain('Combattimento');
      expect(html).toContain('Sopravvivenza');
      expect(html).toContain('Sociali');
      expect(html).toContain('Incanalare');
    });

    it('renders in English with localized attributes, skills, vitamins, and no Italian leftovers', () => {
      setLanguage('en');
      const pokemon = makePokemon();
      const spending = makeSpending();
      const html = renderToStaticMarkup(
        createElement(EditorStatsSection, {
          ctx: makeCtx({ selectedPokemon: pokemon, spending }),
          selectedPokemon: pokemon,
          selectedSpecies: SPECIES_PIKACHU,
          spending,
        }),
      );

      expect(html).toContain('2. Attributes, Skills &amp; Social Attributes');
      expect(html).toContain('Attr 2 · Soc 1 · Skill 3');
      expect(html).toContain('Physical &amp; Mental Attributes');
      expect(html).toContain('Remaining: 2 / 2');
      expect(html).toContain('Strength');
      expect(html).toContain('Insight');
      expect(html).toContain(`💊 Vitamins (1/${MAX_TOTAL_VITAMINS_PER_POKEMON})`);
      expect(html).toContain('Master Override');
      expect(html).toContain('aria-label="Attribute for Rare Candy"');
      expect(html).toContain('Rare Candy');
      expect(html).toContain('title="Permanently increases a chosen attribute by +1."');
      expect(html).toContain('Protein');
      expect(html).toContain('title="Permanently increases Strength by +1."');
      expect(html).toContain('Social Attributes');
      expect(html).toContain('Tough');
      expect(html).toContain('Skills (Rank Limit: max 2)');
      expect(html).toContain('Points Remaining: 3 / 5');
      expect(html).toContain('Combat');
      expect(html).toContain('Survival');
      expect(html).toContain('Social');
      expect(html).toContain('Channel');
      expect(html).not.toContain('Attributi Fisici');
      expect(html).not.toContain('Punti Rimasti');
      expect(html).not.toContain('Caramella Rara');
      expect(html).not.toContain('Proteina');
      expect(html).not.toContain('Override Master');
    });
  });

  describe('EditorMovesSection', () => {
    it('renders known moves and legacy move card in Italian', () => {
      setLanguage('it');
      const pokemon = makePokemon();
      const ctx = makeCtx({ selectedPokemon: pokemon });
      const html = renderToStaticMarkup(
        createElement(EditorMovesSection, {
          ctx,
          data: MOCK_DATA,
          selectedPokemon: pokemon,
          derived: ctx.derived!,
        }),
      );

      expect(html).toContain('3. Mosse Conosciute, Learnset, Ricorda Mossa / Tutor');
      expect(html).toContain('3/5 mosse');
      expect(html).toContain('Mosse Conosciute (3/5)');
      expect(html).toContain('Limite massimo = Percezione + 3 (2 + 3 = 5).');
      expect(html).toContain('Gestisci Mosse');
      expect(html).toContain('Fulmine');
      expect(html).toContain('Speciale');
      expect(html).toContain('• Pot 3');
      expect(html).toContain('Precisione:');
      expect(html).toContain('Destrezza + Incanalare');
      expect(html).toContain('Può paralizzare il bersaglio.');
      expect(html).toContain('Colpocoda');
      expect(html).toContain('Supporto');
      expect(html).toContain('Grazia + Fascino');
      expect(html).toContain('Mossa legacy');
      expect(html).toContain('aria-label="Rimuovi mossa legacy legacy-move-id"');
      expect(html).toContain('Rimuovi');
      expect(html).toContain('ID mossa non trovato nel database corrente');
    });

    it('renders known moves, empty state, and legacy move card in English', () => {
      setLanguage('en');
      const pokemon = makePokemon();
      const ctx = makeCtx({ selectedPokemon: pokemon });
      const html = renderToStaticMarkup(
        createElement(EditorMovesSection, {
          ctx,
          data: MOCK_DATA,
          selectedPokemon: pokemon,
          derived: ctx.derived!,
        }),
      );

      expect(html).toContain('3. Known Moves, Learnset, Move Reminder / Tutor');
      expect(html).toContain('3/5 moves');
      expect(html).toContain('Known Moves (3/5)');
      expect(html).toContain('Max limit = Insight + 3 (2 + 3 = 5).');
      expect(html).toContain('Manage Moves');
      expect(html).toContain('Thunderbolt');
      expect(html).toContain('Special');
      expect(html).toContain('• Pwr 3');
      expect(html).toContain('Accuracy:');
      expect(html).toContain('Dexterity + Channel');
      expect(html).toContain('May paralyze the target.');
      expect(html).toContain('Tail Whip');
      expect(html).toContain('Support');
      expect(html).toContain('Cute + Allure');
      expect(html).toContain('Legacy move');
      expect(html).toContain('aria-label="Remove legacy move legacy-move-id"');
      expect(html).toContain('Remove');
      expect(html).toContain('Move ID not found in the current database');
      expect(html).not.toContain('Mosse Conosciute');
      expect(html).not.toContain('Precisione:');
      expect(html).not.toContain('Mossa legacy');

      const emptyPokemon = makePokemon({ knownMoveIds: [] });
      const emptyCtx = makeCtx({ selectedPokemon: emptyPokemon });
      const emptyHtml = renderToStaticMarkup(
        createElement(EditorMovesSection, {
          ctx: emptyCtx,
          data: MOCK_DATA,
          selectedPokemon: emptyPokemon,
          derived: emptyCtx.derived!,
        }),
      );
      expect(emptyHtml).toContain(
        'No moves assigned. Open “Manage Moves” to learn moves for your Rank.',
      );
    });
  });

  describe('EditorProgressionSection', () => {
    it('renders progression cards in Italian preserving legacy wording', () => {
      setLanguage('it');
      const pokemon = makePokemon();
      const ctx = makeCtx({ selectedPokemon: pokemon });
      const html = renderToStaticMarkup(
        createElement(EditorProgressionSection, {
          ctx,
          data: MOCK_DATA,
          selectedPokemon: pokemon,
          selectedSpecies: SPECIES_PIKACHU,
        }),
      );

      expect(html).toContain(
        '4. Progressione: Level Up, Evoluzione, Vitamine, Superare i Limiti &amp; Riallenamento',
      );
      expect(html).toContain('✨ Pronto ad evolversi');
      expect(html).toContain('6 PA');
      expect(html).toContain('Level Up / Rango');
      expect(html).toContain('Rango attuale:');
      expect(html).toContain('Iniziale');
      expect(html).toContain('→ Prossimo: Principiante');
      expect(html).toContain("Oltre il Rango dell&#x27;Allenatore (Iniziale) — pag. 31 / 111");
      expect(html).toContain('Override Master');
      expect(html).toContain('Promuovi a Principiante');
      expect(html).toContain('Evoluzione');
      expect(html).toContain('Sparky è pronto ad evolversi (Pietratuono).');
      expect(html).toContain('Usa Pietratuono → Raichu');
      expect(html).toContain('Apri Evoluzione');
      expect(html).toContain('Vitamine &amp; Superare i Limiti');
      expect(html).toContain('Vitamine usate:');
      expect(html).toContain('Superare i Limiti:');
      expect(html).toContain('Apri Learnset / Supera Limiti');
      expect(html).toContain('Riallenamento (pag. 116)');
      expect(html).toContain('PA disponibili:');
      expect(html).toContain('Costo reset punti di Rango:');
      expect(html).toContain('Riallena (');
    });

    it('renders progression cards in English including readiness summary, stone button, and fallback states', () => {
      setLanguage('en');
      const pokemon = makePokemon();
      const ctx = makeCtx({ selectedPokemon: pokemon });
      const html = renderToStaticMarkup(
        createElement(EditorProgressionSection, {
          ctx,
          data: MOCK_DATA,
          selectedPokemon: pokemon,
          selectedSpecies: SPECIES_PIKACHU,
        }),
      );

      expect(html).toContain(
        '4. Progression: Level Up, Evolution, Vitamins, Overcome Limits &amp; Retraining',
      );
      expect(html).toContain('✨ Ready to evolve');
      expect(html).toContain('6 TP');
      expect(html).toContain('Level Up / Rank');
      expect(html).toContain('Current Rank:');
      expect(html).toContain('Starter');
      expect(html).toContain('→ Next: Rookie');
      expect(html).toContain('Exceeds Trainer Rank (Starter) — pp. 31 / 111');
      expect(html).toContain('Master Override');
      expect(html).toContain('Promote to Rookie');
      expect(html).toContain('Evolution');
      expect(html).toContain('Sparky can evolve using Thunder Stone!');
      expect(html).toContain('Use Thunder Stone → Raichu');
      expect(html).toContain('Open Evolution');
      expect(html).toContain('Vitamins &amp; Overcome Limits');
      expect(html).toContain('Vitamins used:');
      expect(html).toContain(
        '(manageable directly from Attributes and the HP button).',
      );
      expect(html).toContain('Overcome Limits:');
      expect(html).toContain('Open Learnset / Overcome Limits');
      expect(html).toContain('Retraining (p. 116)');
      expect(html).toContain('Available TP:');
      expect(html).toContain('Rank point reset cost:');
      expect(html).toContain('Retrain (');
      expect(html).not.toContain('Rango attuale');
      expect(html).not.toContain('Sparky è pronto ad evolversi');
      expect(html).not.toContain('Riallenamento');
      expect(html).not.toContain('lang="it"');

      // Non-ready evolution + max rank fallback
      const nonReadyCtx = makeCtx({
        selectedPokemon: makePokemon({ happiness: 1, loyalty: 1 }),
        nextRankConfig: null,
        nextRankId: null,
        selectedEvolutionReadiness: null,
      });
      const nonReadyHtml = renderToStaticMarkup(
        createElement(EditorProgressionSection, {
          ctx: nonReadyCtx,
          data: MOCK_DATA,
          selectedPokemon: nonReadyCtx.selectedPokemon!,
          selectedSpecies: SPECIES_PIKACHU,
        }),
      );
      expect(nonReadyHtml).toContain('(Max Rank reached)');
      expect(nonReadyHtml).toContain('Evolves with Thunder Stone');
      expect(nonReadyHtml).toContain(
        'requires Bond (Happiness + Loyalty) ≥ 7 and TP',
      );

      // Species with no evolution info
      const noEvoInfoHtml = renderToStaticMarkup(
        createElement(EditorProgressionSection, {
          ctx: nonReadyCtx,
          data: MOCK_DATA,
          selectedPokemon: nonReadyCtx.selectedPokemon!,
          selectedSpecies: SPECIES_RAICHU,
        }),
      );
      expect(noEvoInfoHtml).toContain('Check evolution requirements.');
    });
  });

  describe('static guardrails', () => {
    it('removes deprecated Italian constant imports from the three inline editor sections', () => {
      for (const source of [
        editorStatsSource,
        editorMovesSource,
        editorProgressionSource,
      ]) {
        expect(source).not.toMatch(/\bPHYSICAL_ATTRS\b/);
        expect(source).not.toMatch(/\bSOCIAL_ATTRS\b/);
        expect(source).not.toMatch(/\bSKILL_GROUPS\b/);
        expect(source).not.toMatch(/\bATTR_SHORT_IT\b/);
        expect(source).not.toMatch(/\bSKILL_SHORT_IT\b/);
      }
      expect(editorStatsSource).not.toMatch(/vit\.nameIt|vit\.effectIt/);
      expect(editorMovesSource).not.toMatch(/move\.nameIt|move\.effectIt/);
      expect(editorProgressionSource).not.toMatch(
        /RANK_CONFIGS|species\.evolutionInfoIt|itemsMap\[.*\]\?\.nameIt/,
      );
    });
  });
});
