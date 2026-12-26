import { describe, expect, it } from 'vitest';
import { CRAFTING_RECIPES } from '../engine';
import { resolveCraftingSkillKey } from './shopBagHelpers';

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
