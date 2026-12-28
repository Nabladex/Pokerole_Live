import {
  RANK_CONFIGS,
  TRAINER_SKILL_GROUPS,
  calculateDerivedStats,
  calculateTrainerDerivedStats,
  getEffectivePhysicalAttribute,
} from '../engine';
import { itMessages, type TranslationKey } from '../i18n';
import type {
  AttributeOrTraitKey,
  PokemonInstance,
  PokemonSkillKey,
  SocialAttributeKey,
  Trainer,
  TrainerSkillKey,
} from '../types';

export type TrainerAttrKey =
  | 'strength'
  | 'dexterity'
  | 'vitality'
  | 'insight'
  | SocialAttributeKey
  | 'will';

export type OpposedSourceKind = 'trainer' | 'pokemon' | 'custom';

export interface OpposedSideState {
  source: OpposedSourceKind;
  pokemonKey: string;
  trainerAttr: TrainerAttrKey;
  trainerSkill: string;
  pokemonAttr: AttributeOrTraitKey;
  pokemonSkill: PokemonSkillKey | 'none';
  extraDice: number;
  extraDiceDraft: string;
  spendWill: boolean;
  customName: string;
  customPool: number;
  customPoolDraft: string;
  customBonusSuccesses: number;
  customBonusSuccessesDraft: string;
}

export const TRAINER_ATTR_LIST: TrainerAttrKey[] = [
  'strength',
  'dexterity',
  'vitality',
  'insight',
  'tough',
  'cool',
  'beauty',
  'cute',
  'clever',
  'will',
];

export const POKEMON_ATTR_LIST: Array<{ key: AttributeOrTraitKey }> = [
  { key: 'strength' },
  { key: 'dexterity' },
  { key: 'vitality' },
  { key: 'special' },
  { key: 'insight' },
  { key: 'tough' },
  { key: 'cool' },
  { key: 'beauty' },
  { key: 'cute' },
  { key: 'clever' },
  { key: 'will' },
];

export const POKEMON_SKILL_LIST: Array<{ key: PokemonSkillKey }> = [
  { key: 'alert' },
  { key: 'athletic' },
  { key: 'nature' },
  { key: 'stealth' },
  { key: 'charm' },
  { key: 'etiquette' },
  { key: 'intimidate' },
  { key: 'perform' },
  { key: 'brawl' },
  { key: 'channel' },
  { key: 'clash' },
  { key: 'evasion' },
];

export const POKEMON_PRESETS: Array<{
  label: string;
  labelKey: TranslationKey;
  attr: AttributeOrTraitKey;
  skill: PokemonSkillKey;
}> = [
  {
    label: itMessages['skillCheck.preset.pokemon.explore'],
    labelKey: 'skillCheck.preset.pokemon.explore',
    attr: 'insight',
    skill: 'alert',
  },
  {
    label: itMessages['skillCheck.preset.pokemon.athletic'],
    labelKey: 'skillCheck.preset.pokemon.athletic',
    attr: 'strength',
    skill: 'athletic',
  },
  {
    label: itMessages['skillCheck.preset.pokemon.stealth'],
    labelKey: 'skillCheck.preset.pokemon.stealth',
    attr: 'dexterity',
    skill: 'stealth',
  },
  {
    label: itMessages['skillCheck.preset.pokemon.nature'],
    labelKey: 'skillCheck.preset.pokemon.nature',
    attr: 'insight',
    skill: 'nature',
  },
  {
    label: itMessages['skillCheck.preset.pokemon.intimidate'],
    labelKey: 'skillCheck.preset.pokemon.intimidate',
    attr: 'tough',
    skill: 'intimidate',
  },
  {
    label: itMessages['skillCheck.preset.pokemon.allure'],
    labelKey: 'skillCheck.preset.pokemon.allure',
    attr: 'cute',
    skill: 'charm',
  },
  {
    label: itMessages['skillCheck.preset.pokemon.perform'],
    labelKey: 'skillCheck.preset.pokemon.perform',
    attr: 'cool',
    skill: 'perform',
  },
  {
    label: itMessages['skillCheck.preset.pokemon.evasion'],
    labelKey: 'skillCheck.preset.pokemon.evasion',
    attr: 'dexterity',
    skill: 'evasion',
  },
];

export function getPokemonAttributeRating(
  pokemon: PokemonInstance | null,
  attr: AttributeOrTraitKey,
  derived: ReturnType<typeof calculateDerivedStats> | null,
): number {
  if (!pokemon) return 0;
  if (attr === 'will') {
    return derived?.maxWill ?? (pokemon.attributes.insight ?? 1) + 2;
  }
  if (
    attr === 'strength' ||
    attr === 'dexterity' ||
    attr === 'vitality' ||
    attr === 'special' ||
    attr === 'insight'
  ) {
    return pokemon.attributes[attr] ?? 1;
  }
  return pokemon.socialAttributes?.[attr] ?? 1;
}

export function computeStandardPoolPreview(params: {
  actorKind: 'trainer' | 'pokemon';
  trainer: Trainer;
  trainerDerived: ReturnType<typeof calculateTrainerDerivedStats>;
  trainerAttr: TrainerAttrKey;
  trainerSkill: string;
  pokemon: PokemonInstance | null;
  pokemonDerived: ReturnType<typeof calculateDerivedStats> | null;
  pokemonSpeciesId?: string;
  pokemonAttr: AttributeOrTraitKey;
  pokemonSkill: PokemonSkillKey | 'none';
  extraDice: number;
}): number {
  if (params.actorKind === 'trainer') {
    const { trainer, trainerDerived, trainerAttr, trainerSkill, extraDice } =
      params;
    const rankCfg = RANK_CONFIGS[trainer.rank] ?? RANK_CONFIGS.starter;
    const isParalyzed = (trainer.statuses ?? []).some(
      (s) => s.id === 'paralysis',
    );
    const effDex = isParalyzed
      ? Math.max(0, trainer.dexterity - 2)
      : trainer.dexterity;

    let attrValue = 1;
    if (trainerAttr === 'will') {
      attrValue = trainerDerived.maxWill;
    } else if (trainerAttr === 'dexterity') {
      attrValue = effDex;
    } else if (
      trainerAttr === 'strength' ||
      trainerAttr === 'vitality' ||
      trainerAttr === 'insight'
    ) {
      attrValue = trainer[trainerAttr];
    } else {
      attrValue = trainer.socialAttributes?.[trainerAttr] ?? 1;
    }

    let skillValue = 0;
    if (trainerSkill.startsWith('extra:')) {
      const extraSkillId = trainerSkill.slice(6);
      const found = (trainer.extraSkills ?? []).find(
        (s) => s.id === extraSkillId,
      );
      skillValue = found?.value ?? 0;
    } else if (trainerSkill !== 'none') {
      skillValue = trainer.skills?.[trainerSkill as TrainerSkillKey] ?? 0;
    }

    return Math.max(
      0,
      attrValue + skillValue + rankCfg.skillRollBonusDice + extraDice,
    );
  }

  const {
    pokemon,
    pokemonDerived,
    pokemonSpeciesId,
    pokemonAttr,
    pokemonSkill,
    extraDice,
  } = params;
  if (!pokemon) return 0;
  const rankCfg = RANK_CONFIGS[pokemon.rank] ?? RANK_CONFIGS.rookie;

  let attrValue = 1;
  if (pokemonAttr === 'will') {
    attrValue =
      pokemonDerived?.maxWill ?? (pokemon.attributes.insight ?? 1) + 2;
  } else if (
    pokemonAttr === 'strength' ||
    pokemonAttr === 'dexterity' ||
    pokemonAttr === 'vitality' ||
    pokemonAttr === 'special' ||
    pokemonAttr === 'insight'
  ) {
    attrValue = getEffectivePhysicalAttribute(pokemon, pokemonAttr, undefined, {
      speciesId: pokemonSpeciesId ?? pokemon.speciesId,
    });
  } else {
    attrValue = pokemon.socialAttributes?.[pokemonAttr] ?? 1;
  }

  const skillValue =
    pokemonSkill !== 'none' ? (pokemon.skills?.[pokemonSkill] ?? 0) : 0;

  return Math.max(
    0,
    attrValue + skillValue + rankCfg.skillRollBonusDice + extraDice,
  );
}

export function computeOpposedSidePoolPreview(params: {
  side: Pick<
    OpposedSideState,
    | 'source'
    | 'trainerAttr'
    | 'trainerSkill'
    | 'pokemonAttr'
    | 'pokemonSkill'
    | 'extraDice'
    | 'customPool'
  >;
  trainer: Trainer;
  trainerDerived: ReturnType<typeof calculateTrainerDerivedStats>;
  pokemon: PokemonInstance | null;
  pokemonDerived: ReturnType<typeof calculateDerivedStats> | null;
  pokemonSpeciesId?: string;
}): number {
  const {
    side,
    trainer,
    trainerDerived,
    pokemon,
    pokemonDerived,
    pokemonSpeciesId,
  } = params;
  if (side.source === 'custom') {
    if (!Number.isFinite(side.customPool)) return 0;
    return Math.max(0, Math.min(30, Math.trunc(side.customPool)));
  }
  return computeStandardPoolPreview({
    actorKind: side.source,
    trainer,
    trainerDerived,
    trainerAttr: side.trainerAttr,
    trainerSkill: side.trainerSkill,
    pokemon,
    pokemonDerived,
    pokemonSpeciesId,
    pokemonAttr: side.pokemonAttr,
    pokemonSkill: side.pokemonSkill,
    extraDice: side.extraDice,
  });
}

export const POKEMON_SKILL_SET = new Set<string>(
  POKEMON_SKILL_LIST.map((s) => s.key),
);
export const TRAINER_SKILL_SET = new Set<string>(
  TRAINER_SKILL_GROUPS.flatMap((g) => g.items.map((it) => it.key)),
);

export interface PrefillSelection {
  trainerAttr: TrainerAttrKey;
  trainerSkill: string;
  pokemonAttr: AttributeOrTraitKey;
  pokemonSkill: PokemonSkillKey | 'none';
}

export interface PrefillTokenUpdate {
  dialogView: 'skill' | 'medicine';
  checkMode: 'standard';
  attachToExtended: boolean;
  clearExtendedFeedback: boolean;
  selection: PrefillSelection | null;
  actorKind?: 'trainer' | 'pokemon';
  pokemonId?: string;
}

function resolvePrefillTrainerAttr(raw?: string): TrainerAttrKey {
  if (!raw) return 'insight';
  const normalized = raw.trim().toLowerCase();
  return TRAINER_ATTR_LIST.includes(normalized as TrainerAttrKey)
    ? (normalized as TrainerAttrKey)
    : 'insight';
}

function resolvePrefillPokemonAttr(raw?: string): AttributeOrTraitKey {
  if (!raw) return 'vitality';
  const normalized = raw.trim().toLowerCase();
  return POKEMON_ATTR_LIST.some((a) => a.key === normalized)
    ? (normalized as AttributeOrTraitKey)
    : 'vitality';
}

function resolvePrefillTrainerSkill(raw?: string): string {
  if (!raw) return 'alert';
  const trimmed = raw.trim();
  const normalized = trimmed.toLowerCase();
  if (normalized === 'none') return 'none';
  if (normalized.startsWith('extra:')) {
    const extraId = trimmed.slice(6).trim();
    return extraId ? `extra:${extraId}` : 'alert';
  }
  return TRAINER_SKILL_SET.has(normalized) ? normalized : 'alert';
}

function resolvePrefillPokemonSkill(
  raw?: string,
): PokemonSkillKey | 'none' {
  if (!raw) return 'athletic';
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'none') return 'none';
  return POKEMON_SKILL_SET.has(normalized)
    ? (normalized as PokemonSkillKey)
    : 'athletic';
}

export function resolvePrefillSelection(
  prefillAttribute?: string,
  prefillSkill?: string,
): PrefillSelection {
  return {
    trainerAttr: resolvePrefillTrainerAttr(prefillAttribute),
    trainerSkill: resolvePrefillTrainerSkill(prefillSkill),
    pokemonAttr: resolvePrefillPokemonAttr(prefillAttribute),
    pokemonSkill: resolvePrefillPokemonSkill(prefillSkill),
  };
}

export function computePrefillTokenUpdate(params: {
  initialMode: 'standard' | 'extended' | 'medicine';
  hasMasterRequest: boolean;
  prefillAttribute?: string;
  prefillSkill?: string;
  prefillActorKind?: 'trainer' | 'pokemon';
  prefillPokemonId?: string;
}): PrefillTokenUpdate {
  const isExtended = params.initialMode === 'extended';
  const shouldApplyPrefill =
    !params.hasMasterRequest &&
    (isExtended || params.initialMode === 'standard');
  const trimmedPokemonId = params.prefillPokemonId?.trim();
  return {
    dialogView: params.initialMode === 'medicine' ? 'medicine' : 'skill',
    checkMode: 'standard',
    attachToExtended: isExtended,
    clearExtendedFeedback: isExtended,
    selection: shouldApplyPrefill
      ? resolvePrefillSelection(params.prefillAttribute, params.prefillSkill)
      : null,
    ...(!params.hasMasterRequest && params.prefillActorKind
      ? { actorKind: params.prefillActorKind }
      : {}),
    ...(!params.hasMasterRequest && trimmedPokemonId
      ? { pokemonId: trimmedPokemonId }
      : {}),
  };
}
