import { describe, expect, it } from 'vitest';
import itemsData from '../../public/data/items.json';
import movesData from '../../public/data/moves.json';
import pokedexData from '../../public/data/pokedex.json';
import { createPokemonFromSpecies, normalizeTrainer } from './index';
import {
  applyItemToPokemon,
  getFoodTier,
  isConsumableItem,
  isTieredFoodItem,
} from './items';
import type { ItemData, MoveData, PokemonSpecies } from '../types';

const speciesMap = Object.fromEntries(
  (pokedexData as PokemonSpecies[]).map((s) => [s.id, s]),
);
const movesMap = Object.fromEntries(
  (movesData as MoveData[]).map((m) => [m.id, m]),
);
const itemsMap = Object.fromEntries(
  (itemsData as ItemData[]).map((i) => [i.id, i]),
);

describe('shared consumable & tiered food predicates (items.ts)', () => {
  it('recognizes all three canonical tiered food items as consumable via shared food-tier helper', () => {
    const dryFood = itemsMap['cibo-pokemon'];
    const highPerfFood = itemsMap['cibo-high-performance'];
    const gourmetFood = itemsMap['cibo-gourmet'];

    expect(dryFood).toBeDefined();
    expect(highPerfFood).toBeDefined();
    expect(gourmetFood).toBeDefined();

    expect(getFoodTier(dryFood)).toBe('dry');
    expect(getFoodTier(highPerfFood)).toBe('high-performance');
    expect(getFoodTier(gourmetFood)).toBe('gourmet');

    expect(isTieredFoodItem(dryFood)).toBe(true);
    expect(isTieredFoodItem(highPerfFood)).toBe(true);
    expect(isTieredFoodItem(gourmetFood)).toBe(true);

    expect(isConsumableItem(dryFood)).toBe(true);
    expect(isConsumableItem(highPerfFood)).toBe(true);
    expect(isConsumableItem(gourmetFood)).toBe(true);
  });

  it('stays backward compatible with legacy tiered food records that omit foodTier', () => {
    const legacyDry: ItemData = {
      id: 'cibo-pokemon',
      nameIt: 'Cibo Essiccato',
      category: 'care',
      price: 10,
      effectIt: 'Sfama un Pokémon.',
    };
    const legacyHighPerf: ItemData = {
      id: 'cibo-high-performance',
      nameIt: 'Cibo High-Performance',
      category: 'care',
      price: 200,
      effectIt: '+2 dadi al prossimo allenamento.',
    };
    const legacyGourmet: ItemData = {
      id: 'cibo-gourmet',
      nameIt: 'Cibo Gourmet',
      category: 'care',
      price: 1500,
      effectIt: 'Accelera la crescita della Felicità.',
    };

    expect(getFoodTier(legacyDry)).toBe('dry');
    expect(getFoodTier(legacyHighPerf)).toBe('high-performance');
    expect(getFoodTier(legacyGourmet)).toBe('gourmet');
    expect(isConsumableItem(legacyDry)).toBe(true);
    expect(isConsumableItem(legacyHighPerf)).toBe(true);
    expect(isConsumableItem(legacyGourmet)).toBe(true);
  });

  it('classifies non-food consumables and non-consumable items accurately', () => {
    expect(isConsumableItem(itemsMap.pozione)).toBe(true);
    expect(isConsumableItem(itemsMap['funghi-dynamax'])).toBe(true);
    expect(isConsumableItem(itemsMap['caramella-rara'])).toBe(true);

    expect(isTieredFoodItem(itemsMap.pozione)).toBe(false);
    expect(isConsumableItem(itemsMap['poke-ball'])).toBe(false);
    expect(isConsumableItem(itemsMap.pietrafocaia)).toBe(false);
    expect(isConsumableItem(itemsMap.avanzi)).toBe(false);
  });

  it('applies cibo-high-performance +2 training bonus and blocks duplicates unless Master Override is active', () => {
    const sp = speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const mon = createPokemonFromSpecies(sp, 'starter', movesMap);
    const trainer = normalizeTrainer({
      name: 'Ash',
      inventory: { 'cibo-high-performance': 3 },
    });

    const first = applyItemToPokemon(
      trainer,
      mon,
      sp,
      itemsMap['cibo-high-performance'],
      'videogame',
    );
    expect(first.ok).toBe(true);
    expect(first.updatedPokemon.trainingFoodBonusDice).toBe(2);
    expect(first.updatedTrainer.inventory?.['cibo-high-performance']).toBe(2);

    const duplicateBlocked = applyItemToPokemon(
      first.updatedTrainer,
      first.updatedPokemon,
      sp,
      itemsMap['cibo-high-performance'],
      'videogame',
    );
    expect(duplicateBlocked.ok).toBe(false);
    expect(duplicateBlocked.warningCode).toBe('training_food_already_active');

    const duplicateOverride = applyItemToPokemon(
      first.updatedTrainer,
      first.updatedPokemon,
      sp,
      itemsMap['cibo-high-performance'],
      'videogame',
      { allowMasterOverride: true },
    );
    expect(duplicateOverride.ok).toBe(true);
    expect(duplicateOverride.updatedPokemon.trainingFoodBonusDice).toBe(2);
  });

  it('grants +1 Happiness on 3/3 cibo-gourmet meals and deletes gourmetMealsStreak without leaving undefined', () => {
    const sp = speciesMap.pikachu ?? Object.values(speciesMap)[0];
    const baseMon = {
      ...createPokemonFromSpecies(sp, 'starter', movesMap),
      happiness: 2,
    };
    let trainer = normalizeTrainer({
      name: 'Ash',
      inventory: { 'cibo-gourmet': 4 },
    });

    const meal1 = applyItemToPokemon(
      trainer,
      baseMon,
      sp,
      itemsMap['cibo-gourmet'],
      'videogame',
    );
    expect(meal1.ok).toBe(true);
    expect(meal1.updatedPokemon.gourmetMealsStreak).toBe(1);
    expect(meal1.updatedPokemon.gourmetFedToday).toBe(true);
    expect(meal1.updatedPokemon.happiness).toBe(2);
    trainer = meal1.updatedTrainer;

    // Simulate next day by clearing gourmetFedToday
    const day2Mon = { ...meal1.updatedPokemon };
    delete day2Mon.gourmetFedToday;
    const meal2 = applyItemToPokemon(
      trainer,
      day2Mon,
      sp,
      itemsMap['cibo-gourmet'],
      'videogame',
    );
    expect(meal2.ok).toBe(true);
    expect(meal2.updatedPokemon.gourmetMealsStreak).toBe(2);
    expect(meal2.updatedPokemon.happiness).toBe(2);
    trainer = meal2.updatedTrainer;

    // Meal 3 completes 3/3 streak -> +1 Happiness and omits gourmetMealsStreak
    const day3Mon = { ...meal2.updatedPokemon };
    delete day3Mon.gourmetFedToday;
    const meal3 = applyItemToPokemon(
      trainer,
      day3Mon,
      sp,
      itemsMap['cibo-gourmet'],
      'videogame',
    );
    expect(meal3.ok).toBe(true);
    expect(meal3.updatedPokemon.happiness).toBe(3);
    expect('gourmetMealsStreak' in meal3.updatedPokemon).toBe(false);
    expect(meal3.updatedPokemon.gourmetMealsStreak).toBeUndefined();
  });
});
