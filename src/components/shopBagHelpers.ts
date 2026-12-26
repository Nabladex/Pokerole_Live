export type CraftingTrainerSkillKey = 'crafts' | 'medicine' | 'nature';

const CRAFTING_RECIPE_SKILL_MAP: Record<string, CraftingTrainerSkillKey> = {
  'craft-poke-ball': 'crafts',
  'craft-pozione': 'medicine',
  'craft-cibo-pokemon': 'nature',
};

/**
 * Resolves the canonical TrainerSkillKey used when rolling a crafting check
 * from a canonical crafting recipe ID instead of parsing Italian skill labels.
 */
export function resolveCraftingSkillKey(
  recipeId: string,
): CraftingTrainerSkillKey {
  return CRAFTING_RECIPE_SKILL_MAP[recipeId] ?? 'crafts';
}
