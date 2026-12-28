import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CRAFTING_RECIPES,
  FREE_EXPENSE_PRESETS,
  buyItem,
  canCraftRecipe,
  executeCraftingRecipe,
  normalizeTrainer,
  sellItem,
  spendFreeMoney,
} from '../engine';
import { syncPokemonHeldItem } from '../engine/heldItems';
import {
  resetEnMessagesForTests,
  resetLanguageStoreForTests,
  setEnMessagesForTests,
  setLanguage,
  translate,
  type GameDataEnOverlay,
  type TranslationKey,
  type TranslationParams,
} from '../i18n';
import { enMessages } from '../i18n/en';
import type { ItemData, PokemonInstance } from '../types';
import {
  formatBuyOutcomeMessage,
  formatConsumableOutcomeMessage,
  formatCraftingOutcomeMessage,
  formatFreeExpenseOutcomeMessage,
  formatHeldItemOutcomeMessage,
  formatSellOutcomeMessage,
  formatTmOutcomeMessage,
  formatVitaminOutcomeMessage,
  getLocalizedCraftingRecipeCopy,
  getLocalizedExpensePresetLabel,
  matchesShopBagSearch,
  resolveCraftingSkillKey,
} from './shopBagHelpers';

const EN_OVERLAY: GameDataEnOverlay = {
  species: {},
  moves: {},
  abilities: {},
  items: {
    pozione: {
      name: 'Potion',
      effect: 'Restores 2 HP to a Pokémon.',
    },
    avanzi: {
      name: 'Leftovers',
      effect: 'Restores 1 HP at the end of each round.',
    },
    baccarancia: {
      name: 'Oran Berry',
      effect: 'Restores 1 HP when eaten.',
    },
    'mt-fulmine': {
      name: 'TM Thunderbolt',
      effect: 'Teaches Thunderbolt.',
    },
  },
};

const POTION: ItemData = {
  id: 'pozione',
  nameIt: 'Pozione',
  category: 'healing',
  price: 300,
  effectIt: 'Cura 2 PS a un Pokémon.',
  healHp: 2,
};

const LEFTOVERS: ItemData = {
  id: 'avanzi',
  nameIt: 'Avanzi',
  category: 'held',
  price: 4000,
  effectIt: 'Recupera 1 PS a fine round.',
  isHeldUsable: true,
};

const ORAN_BERRY: ItemData = {
  id: 'baccarancia',
  nameIt: 'Baccarancia',
  category: 'berry',
  price: 100,
  effectIt: 'Cura 1 PS.',
};

const ITEMS_MAP: Record<string, ItemData> = {
  pozione: POTION,
  avanzi: LEFTOVERS,
  baccarancia: ORAN_BERRY,
};

function makeT(lang: 'it' | 'en') {
  return (key: TranslationKey, params?: TranslationParams) =>
    translate(key, params, lang);
}

describe('resolveCraftingSkillKey', () => {
  it('maps each canonical crafting recipe ID to its expected trainer skill key', () => {
    expect(resolveCraftingSkillKey('craft-poke-ball')).toBe('crafts');
    expect(resolveCraftingSkillKey('craft-pozione')).toBe('medicine');
    expect(resolveCraftingSkillKey('craft-cibo-pokemon')).toBe('nature');
  });

  it('falls back to crafts for unknown recipe IDs', () => {
    expect(resolveCraftingSkillKey('craft-unknown-recipe')).toBe('crafts');
  });

  it('covers every recipe defined in CRAFTING_RECIPES', () => {
    for (const recipe of CRAFTING_RECIPES) {
      expect(['crafts', 'medicine', 'nature']).toContain(
        resolveCraftingSkillKey(recipe.id),
      );
    }
  });
});

describe('shopBagHelpers i18n adapters', () => {
  beforeEach(() => {
    setEnMessagesForTests(enMessages);
    setLanguage('it');
  });

  afterEach(() => {
    resetEnMessagesForTests();
    resetLanguageStoreForTests();
  });

  it('matchesShopBagSearch supports English overlay, Italian fields, and canonical IDs', () => {
    expect(matchesShopBagSearch(POTION, '', 'en', EN_OVERLAY)).toBe(true);
    expect(matchesShopBagSearch(POTION, 'potion', 'en', EN_OVERLAY)).toBe(true);
    expect(matchesShopBagSearch(POTION, 'restores 2 hp', 'en', EN_OVERLAY)).toBe(
      true,
    );
    expect(matchesShopBagSearch(POTION, 'pozione', 'en', EN_OVERLAY)).toBe(true);
    expect(matchesShopBagSearch(POTION, 'cura 2 ps', 'en', EN_OVERLAY)).toBe(
      true,
    );
    expect(matchesShopBagSearch(LEFTOVERS, 'leftovers', 'en', EN_OVERLAY)).toBe(
      true,
    );
    expect(matchesShopBagSearch(LEFTOVERS, 'avanzi', 'en', EN_OVERLAY)).toBe(
      true,
    );
    expect(matchesShopBagSearch(POTION, 'hyper beam', 'en', EN_OVERLAY)).toBe(
      false,
    );
  });

  it('localizes all FREE_EXPENSE_PRESETS in IT and EN and falls back cleanly', () => {
    const tIt = makeT('it');
    const tEn = makeT('en');
    for (const preset of FREE_EXPENSE_PRESETS) {
      expect(getLocalizedExpensePresetLabel(preset, tIt)).toBe(preset.labelIt);
      expect(getLocalizedExpensePresetLabel(preset, tEn)).not.toBe(
        preset.labelIt,
      );
    }
    expect(
      getLocalizedExpensePresetLabel(
        { id: 'custom-toll', labelIt: 'Pedaggio', defaultCost: 50 },
        tEn,
      ),
    ).toBe('Pedaggio');
  });

  it('localizes all CRAFTING_RECIPES names, descriptions, and skills in IT and EN', () => {
    const tIt = makeT('it');
    const tEn = makeT('en');

    const enSkills = CRAFTING_RECIPES.map(
      (r) => getLocalizedCraftingRecipeCopy(r, 'en', tEn).skillLabel,
    );
    expect(enSkills).toEqual(['Crafts', 'Medicine', 'Nature']);

    const itSkills = CRAFTING_RECIPES.map(
      (r) => getLocalizedCraftingRecipeCopy(r, 'it', tIt).skillLabel,
    );
    expect(itSkills).toEqual(['Artigianato', 'Medicina', 'Natura']);

    const ballEn = getLocalizedCraftingRecipeCopy(
      CRAFTING_RECIPES[0],
      'en',
      tEn,
    );
    expect(ballEn.name).toBe('Handcrafted Poké Ball');
    expect(ballEn.description).toContain('Apricorn');
  });

  it('formats buy, sell, and free expense outcomes in English and preserves Italian', () => {
    const tIt = makeT('it');
    const tEn = makeT('en');
    const trainer = {
      ...normalizeTrainer({}),
      money: 5000,
      inventory: { avanzi: 1 },
    };

    const buyOk = buyItem(trainer, LEFTOVERS, 1);
    expect(
      formatBuyOutcomeMessage(
        buyOk,
        LEFTOVERS,
        1,
        trainer.money,
        'en',
        tEn,
        EN_OVERLAY,
      ),
    ).toBe('Bought 1× Leftovers for ₽4,000.');
    expect(
      formatBuyOutcomeMessage(
        buyOk,
        LEFTOVERS,
        1,
        trainer.money,
        'it',
        tIt,
        EN_OVERLAY,
      ),
    ).toBe(buyOk.messageIt);

    const buyPoor = buyItem({ ...trainer, money: 500 }, LEFTOVERS, 1);
    expect(
      formatBuyOutcomeMessage(
        buyPoor,
        LEFTOVERS,
        1,
        500,
        'en',
        tEn,
        EN_OVERLAY,
      ),
    ).toContain('Insufficient Pokédollars: ₽4,000 needed (you have ₽500).');

    const sellOk = sellItem(trainer, LEFTOVERS, 1);
    expect(
      formatSellOutcomeMessage(
        sellOk,
        LEFTOVERS,
        1,
        1,
        2000,
        'en',
        tEn,
        EN_OVERLAY,
      ),
    ).toBe('Sold 1× Leftovers for ₽2,000 (50%).');

    const expOk = spendFreeMoney(trainer, 1200, 'Inn / Lodging');
    expect(
      formatFreeExpenseOutcomeMessage(
        expOk,
        1200,
        'Inn / Lodging',
        trainer.money,
        'en',
        tEn,
      ),
    ).toBe('Paid ₽1,200 for Inn / Lodging.');
  });

  it('formats held item, TM, crafting, vitamin, and consumable outcomes in EN', () => {
    const tEn = makeT('en');
    const trainer = {
      ...normalizeTrainer({}),
      money: 100,
      inventory: { avanzi: 1 },
    };
    const pkmn = {
      instanceId: 'p1',
      speciesId: 'pikachu',
      nickname: 'Sparky',
      knownMoveIds: [],
      trainingPoints: 5,
    } as unknown as PokemonInstance;

    const equipRes = syncPokemonHeldItem(trainer, pkmn, 'avanzi', {
      itemsMap: ITEMS_MAP,
    });
    expect(
      formatHeldItemOutcomeMessage(
        equipRes,
        'Sparky',
        ITEMS_MAP,
        'en',
        tEn,
        EN_OVERLAY,
      ),
    ).toBe('Leftovers equipped on Sparky.');

    const tmItem: ItemData = {
      id: 'mt-fulmine',
      nameIt: 'MT Fulmine',
      category: 'tm',
      price: 1000,
      effectIt: 'Insegna Fulmine.',
      teachMoveId: 'thunderbolt',
    };
    expect(
      formatTmOutcomeMessage(
        { ok: true, tpSpent: 5, itemConsumed: false },
        'Sparky',
        tmItem,
        false,
        false,
        true,
        'en',
        tEn,
        EN_OVERLAY,
      ),
    ).toBe('Sparky learns the move from TM Thunderbolt (-5 TP) [TM reusable]!');

    const recipe = CRAFTING_RECIPES[1]; // craft-pozione
    const check = canCraftRecipe({}, 50, recipe.id);
    const craftFail = executeCraftingRecipe({
      trainer: { ...trainer, money: 50, inventory: {} },
      recipeId: recipe.id,
    });
    const craftFailMsg = formatCraftingOutcomeMessage(
      craftFail,
      check,
      50,
      {},
      undefined,
      false,
      ITEMS_MAP,
      'en',
      tEn,
      EN_OVERLAY,
    );
    expect(craftFailMsg).toContain('Insufficient resources for Basic Potion');
    expect(craftFailMsg).toContain('Oran Berry');

    expect(
      formatVitaminOutcomeMessage(
        { ok: true, messageIt: 'OK' },
        'Sparky',
        POTION,
        'en',
        tEn,
        EN_OVERLAY,
      ),
    ).toBe('Potion given to Sparky!');

    expect(
      formatConsumableOutcomeMessage(
        { ok: true, messageIt: 'OK' },
        'Sparky',
        POTION,
        'en',
        tEn,
        EN_OVERLAY,
      ),
    ).toBe('Used Potion on Sparky.');
  });
});
