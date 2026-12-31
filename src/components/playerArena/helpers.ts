import {
  POKEBALL_CONFIGS,
  RANK_CONFIGS,
  getGigamaxFormsForSpecies,
  getMegaFormsForSpecies,
  hasAbility,
  stripWildNicknameSuffix,
  type ArenaTurnBannerState,
  type ArenaTurnBannerTone,
} from '../../engine';
import { hasTelepathyAbility } from '../../engine/abilities';
import type { GameData } from '../../hooks/useGameData';
import {
  getLanguage,
  getLocalizedAbilityName,
  getLocalizedItemName,
  getLocalizedMoveName,
  getLocalizedStatModifierLabel,
  getLocalizedTerrainLabel,
  getLocalizedWeatherLabel,
  translate,
  type AppLanguage,
} from '../../i18n';
import type {
  ActiveTransformation,
  ArenaReactionKind,
  ItemData,
  MasterSwitchKind,
  MoveData,
  PendingEntryAbilityPrompt,
  PendingReactionPrompt,
  PokeBallId,
  PokemonInstance,
  PokemonSpecies,
  PokemonType,
  StatModifiers,
  StatusAilmentId,
  TargetRedirectionEffect,
} from '../../types';
import type {
  PlayerCombatantGroup,
  PlayerViewOwnerBadge,
} from './types';

export const BALL_IDS = Object.keys(POKEBALL_CONFIGS) as PokeBallId[];

export const STATUS_SHORT: Record<StatusAilmentId, string> = {
  burn1: 'BRU',
  burn2: 'BRU 2',
  burn3: 'BRU 3',
  paralysis: 'PAR',
  poison: 'VEL',
  badlyPoisoned: 'TOS',
  sleep: 'SON',
  confusion: 'CON',
  frozen: 'GEL',
  infatuation: 'INF',
  disabled: 'INI',
};

export const MODIFIER_KEYS: Array<{ key: keyof StatModifiers; label: string }> = [
  { key: 'strength', label: 'For' },
  { key: 'special', label: 'Spe' },
  { key: 'dexterity', label: 'Des' },
  { key: 'defense', label: 'Dif' },
  { key: 'spDefense', label: 'D.Sp' },
  { key: 'accuracy', label: 'Prec' },
];

export const CATEGORY_LABEL: Record<string, string> = {
  Physical: 'Fisica',
  Special: 'Speciale',
  Support: 'Supporto',
};

export const ENEMY_HIDDEN_DYNAMIC_CANONICAL_MOVE_IDS = new Set([
  'vortexpalla',
  'energisfera',
  'punizione',
  'privazione',
]);

/**
 * Legacy aliases for enemy hidden dynamic-power moves preserved for backward
 * compatibility with older saved rooms and unit tests. Canonical dataset IDs
 * live in `ENEMY_HIDDEN_DYNAMIC_CANONICAL_MOVE_IDS`.
 */
export const ENEMY_HIDDEN_DYNAMIC_LEGACY_ALIASES = new Set([
  'elettrobolla',
]);

export const ENEMY_HIDDEN_DYNAMIC_MOVE_IDS = new Set([
  ...ENEMY_HIDDEN_DYNAMIC_CANONICAL_MOVE_IDS,
  ...ENEMY_HIDDEN_DYNAMIC_LEGACY_ALIASES,
]);

export function resolveEffectivePokemonTypes(
  pokemon: PokemonInstance | null | undefined,
  species: PokemonSpecies | undefined,
  allSpecies: PokemonSpecies[],
  speciesMap: Record<string, PokemonSpecies>,
  transform?: ActiveTransformation,
): readonly PokemonType[] | undefined {
  if (transform?.kind === 'terastallize' && transform.teraType) {
    return [transform.teraType];
  }
  if (
    pokemon?.transformedState?.copiedTypes &&
    pokemon.transformedState.copiedTypes.length > 0
  ) {
    return pokemon.transformedState.copiedTypes;
  }
  const baseSpecies =
    (pokemon?.transformedState
      ? speciesMap[pokemon.transformedState.copiedSpeciesId]
      : undefined) ?? species;
  if (!baseSpecies) return undefined;
  if (transform?.kind === 'mega') {
    return (
      getMegaFormsForSpecies(baseSpecies, allSpecies)[0]?.types ??
      baseSpecies.types
    );
  }
  if (transform?.kind === 'gigamax') {
    return (
      getGigamaxFormsForSpecies(baseSpecies, allSpecies)[0]?.types ??
      baseSpecies.types
    );
  }
  return baseSpecies.types;
}

export function resolveEffectiveMaxHpForPokemon(
  pokemon: PokemonInstance,
  species: PokemonSpecies | undefined,
  knownBaseMaxHp: number | undefined,
  transform?: ActiveTransformation,
): number | undefined {
  const baseMaxHp =
    knownBaseMaxHp !== undefined
      ? knownBaseMaxHp
      : species
        ? species.baseHp +
          (pokemon.attributes?.vitality ?? 1) +
          (pokemon.isAlpha ? 2 : 0) +
          (pokemon.vitaminHpBonus ?? 0) +
          (RANK_CONFIGS[pokemon.rank] ?? RANK_CONFIGS.starter).flatStatBonus
        : undefined;
  if (baseMaxHp === undefined) return undefined;
  if (
    transform &&
    (transform.kind === 'dynamax' || transform.kind === 'gigamax') &&
    typeof pokemon.dynamaxExtraHp !== 'number' &&
    pokemon.currentHp > baseMaxHp
  ) {
    // Legacy save compatibility: older saves added dynamaxHpBonus directly to currentHp.
    const defaultExtraHp = transform.kind === 'gigamax' ? 12 : 6;
    return baseMaxHp + (transform.dynamaxHpBonus ?? defaultExtraHp);
  }
  return baseMaxHp;
}

export function formatEffectivenessMultiplier(eff: {
  tag: string;
  multiplier: number;
}): string {
  if (eff.tag === 'immune' || eff.multiplier === 0) return '×0';
  if (eff.multiplier >= 4) return '×4';
  if (eff.multiplier >= 2) return '×2';
  if (eff.multiplier <= 0.25) return '¼';
  if (eff.multiplier < 1) return '½';
  return '×1';
}

export function toSpeciesTypes(
  types: readonly PokemonType[] | undefined,
  fallback: PokemonSpecies['types'],
): PokemonSpecies['types'] {
  const first = types?.[0];
  if (!first) return fallback;
  const second = types[1];
  return second ? [first, second] : [first];
}

export function hpFillVar(ratio: number): string {
  if (ratio > 0.5) return 'var(--pr-hp-high)';
  if (ratio >= 0.2) return 'var(--pr-hp-mid)';
  return 'var(--pr-hp-low)';
}

export function hpTextClass(ratio: number): string {
  if (ratio > 0.5) return 'text-[var(--pr-hp-high)]';
  if (ratio >= 0.2) return 'text-[var(--pr-hp-mid)]';
  return 'text-[var(--pr-hp-low)]';
}

export function formatDisplayName(nickname: string): string {
  return stripWildNicknameSuffix(nickname);
}

export function resolvePlayerViewOwnerBadge(
  refId: string | null,
  groups: PlayerCombatantGroup[],
  lang: AppLanguage = getLanguage(),
): PlayerViewOwnerBadge {
  if (!refId) {
    return { kind: 'wild', label: translate('playerArena.owner.wild', undefined, lang) };
  }
  const group = groups.find((g) => g.items.some((it) => it.refId === refId));
  if (!group) {
    return { kind: 'wild', label: translate('playerArena.owner.wild', undefined, lang) };
  }
  if (group.key.startsWith('npc:')) {
    return {
      kind: 'npc',
      label: group.label.trim() || translate('playerArena.owner.npc', undefined, lang),
    };
  }
  if (group.key === 'wild') {
    return { kind: 'wild', label: translate('playerArena.owner.wild', undefined, lang) };
  }
  return {
    kind: 'trainer',
    label: group.label.trim() || translate('playerArena.owner.trainer', undefined, lang),
  };
}

export function ownerBadgeIcon(kind: PlayerViewOwnerBadge['kind']): string {
  if (kind === 'trainer') return '👤';
  if (kind === 'npc') return '🎭';
  return '🌿';
}

export function ownerBadgeClass(kind: PlayerViewOwnerBadge['kind']): string {
  if (kind === 'trainer') {
    return 'border-[var(--pr-accent-sky)]/45 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]';
  }
  if (kind === 'npc') {
    return 'border-[var(--pr-accent-violet)]/45 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]';
  }
  return 'border-[var(--pr-accent-gold)]/45 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]';
}

export function turnBannerToneMeta(
  tone: ArenaTurnBannerTone,
  isResolveHit: boolean,
  lang: AppLanguage = getLanguage(),
): { containerClass: string; badgeClass: string; badgeLabel: string } {
  switch (tone) {
    case 'reaction_you':
      return {
        containerClass:
          'border-2 border-[var(--pr-accent-crimson)]/75 bg-[var(--pr-accent-crimson)]/10',
        badgeClass: 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]',
        badgeLabel: translate('playerArena.banner.reactionYou', undefined, lang),
      };
    case 'action_you':
      return {
        containerClass:
          'border-2 border-[var(--pr-accent-emerald)]/75 bg-[var(--pr-accent-emerald)]/10',
        badgeClass: 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]',
        badgeLabel: isResolveHit
          ? translate('playerArena.banner.resolveHit', undefined, lang)
          : translate('playerArena.banner.actionYou', undefined, lang),
      };
    case 'round_end':
      return {
        containerClass:
          'border-2 border-[var(--pr-accent-teal)]/70 bg-[var(--pr-accent-teal)]/10',
        badgeClass: 'bg-[var(--pr-accent-teal)] text-[var(--pr-on-teal)]',
        badgeLabel: translate('playerArena.banner.roundEnd', undefined, lang),
      };
    case 'warning':
      return {
        containerClass:
          'border-2 border-[var(--pr-accent-gold)]/75 bg-[var(--pr-accent-gold)]/12',
        badgeClass: 'bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)]',
        badgeLabel: translate('playerArena.banner.warning', undefined, lang),
      };
    case 'paused':
      return {
        containerClass:
          'border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)]/10',
        badgeClass:
          'border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]',
        badgeLabel: translate('playerArena.banner.paused', undefined, lang),
      };
    case 'waiting':
      return {
        containerClass:
          'border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)]',
        badgeClass:
          'border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]',
        badgeLabel: translate('playerArena.banner.waiting', undefined, lang),
      };
    case 'idle':
    default:
      return {
        containerClass:
          'border border-[var(--pr-border)] bg-[var(--pr-surface-alt)]',
        badgeClass:
          'border border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]',
        badgeLabel: translate('playerArena.banner.idle', undefined, lang),
      };
  }
}

export const ARENA_REACTION_LABELS: Record<ArenaReactionKind, string> = {
  dodge: 'Schivata',
  clash: 'Contrasto',
  reaction: 'Reazione',
  arena_action: 'Azione in Arena',
};

export function getArenaReactionLabel(
  kind: ArenaReactionKind,
  lang: AppLanguage = getLanguage(),
): string {
  switch (kind) {
    case 'dodge':
      return translate('master.reaction.dodge', undefined, lang);
    case 'clash':
      return translate('master.reaction.clash', undefined, lang);
    case 'reaction':
      return translate('master.reaction.reaction', undefined, lang);
    case 'arena_action':
      return translate('master.reaction.arena_action', undefined, lang);
  }
}

export const SWITCH_POKEMON_LABELS: Record<MasterSwitchKind, string> = {
  switch: 'Cambia Pokémon',
  deploy: 'Schiera Pokémon',
};

export function getSwitchPokemonLabel(
  kind: MasterSwitchKind,
  lang: AppLanguage = getLanguage(),
): string {
  switch (kind) {
    case 'switch':
      return translate('master.switchKind.switch', undefined, lang);
    case 'deploy':
      return translate('master.switchKind.deploy', undefined, lang);
  }
}

const FOLLOW_ME_MOVE_IDS = new Set([
  'follow-me',
  'sonoqui',
  'rage-powder',
  'polverabbia',
]);

export const ALLY_SHIELD_CANONICAL_MOVE_IDS = new Set([
  'bodyguard',
  'anticipo',
]);

/**
 * Legacy and English aliases for ally-shield moves preserved for backward
 * compatibility with older saved rooms and unit tests. Canonical dataset IDs
 * live in `ALLY_SHIELD_CANONICAL_MOVE_IDS`.
 */
export const ALLY_SHIELD_LEGACY_ALIASES = new Set([
  'fai-da-scudo',
  'wide-guard',
  'quick-guard',
]);

export const ALLY_SHIELD_MOVE_IDS = new Set([
  ...ALLY_SHIELD_CANONICAL_MOVE_IDS,
  ...ALLY_SHIELD_LEGACY_ALIASES,
]);

/**
 * Resolves the canonical StatusAilmentId icon to display for a status-curing
 * bag item from its structured `curesStatuses` field instead of parsing Italian
 * `effectIt` text.
 */
export function resolveItemStatusIconId(
  item: Pick<ItemData, 'curesStatuses'>,
): StatusAilmentId | null {
  if (!item.curesStatuses) return null;
  if (item.curesStatuses === 'all') return 'confusion';
  return item.curesStatuses[0] ?? null;
}

export function getMoveMultiTargetBadge(
  mv: MoveData,
  lang: AppLanguage = getLanguage(),
): { label: string; className: string } | null {
  const idSlug = mv.id.trim().toLowerCase();
  if (FOLLOW_ME_MOVE_IDS.has(idSlug)) {
    return {
      label: translate('playerArena.multiTarget.drawAttacks', undefined, lang),
      className:
        'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]',
    };
  }
  if (ALLY_SHIELD_MOVE_IDS.has(idSlug)) {
    return {
      label: translate('playerArena.multiTarget.allyShield', undefined, lang),
      className:
        'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]',
    };
  }
  if (mv.target === 'allFoes') {
    return {
      label: translate('playerArena.multiTarget.allFoes', undefined, lang),
      className:
        'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 text-[var(--pr-accent-crimson-text)]',
    };
  }
  if (mv.target === 'area') {
    return {
      label: translate('playerArena.multiTarget.area', undefined, lang),
      className:
        'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]',
    };
  }
  if (mv.target === 'ally' || mv.target === 'allies') {
    return {
      label: translate('playerArena.multiTarget.ally', undefined, lang),
      className:
        'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]',
    };
  }
  return null;
}

export function getRedirectionBadgesForSlot(
  refId: string,
  pokemon: PokemonInstance,
  redirections: TargetRedirectionEffect[],
  lang: AppLanguage = getLanguage(),
): Array<{ label: string; className: string }> {
  const badges: Array<{ label: string; className: string }> = [];
  const seenKinds = new Set<TargetRedirectionEffect['kind']>();
  for (const r of redirections) {
    if (r.refId !== refId || seenKinds.has(r.kind)) continue;
    seenKinds.add(r.kind);
    if (r.kind === 'follow_me') {
      badges.push({
        label: translate('playerArena.redirection.followMe', undefined, lang),
        className:
          'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]',
      });
    } else if (r.kind === 'rage_powder') {
      badges.push({
        label: translate('playerArena.redirection.ragePowder', undefined, lang),
        className:
          'border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]',
      });
    } else if (r.kind === 'bodyguard') {
      badges.push({
        label: translate('playerArena.redirection.bodyguard', undefined, lang),
        className:
          'border-[var(--pr-accent-sky)]/55 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]',
      });
    }
  }
  if (hasAbility(pokemon, 'parafulmine') || hasAbility(pokemon, 'lightning-rod')) {
    badges.push({
      label: translate('playerArena.redirection.lightningRod', undefined, lang),
      className:
        'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]',
    });
  }
  if (hasAbility(pokemon, 'acquascolo') || hasAbility(pokemon, 'storm-drain')) {
    badges.push({
      label: translate('playerArena.redirection.stormDrain', undefined, lang),
      className:
        'border-[var(--pr-accent-teal)]/55 bg-[var(--pr-chip-teal-bg)] text-[var(--pr-accent-teal-text)]',
    });
  }
  if (hasTelepathyAbility(pokemon)) {
    badges.push({
      label: translate('playerArena.redirection.telepathy', undefined, lang),
      className:
        'border-[var(--pr-accent-violet)]/55 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]',
    });
  }
  return badges;
}

export function getReactionChipMeta(
  prompt: PendingReactionPrompt,
  lang: AppLanguage = getLanguage(),
): {
  text: string;
  className: string;
} {
  if (prompt.status === 'pending') {
    return {
      text: `⏳ ${prompt.defenderName}`,
      className:
        'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]',
    };
  }
  const choice = prompt.reactionChoice ?? prompt.resolvedChoice;
  if (choice === 'dodge') {
    return {
      text: translate(
        'playerArena.reactionChip.dodge',
        { name: prompt.defenderName },
        lang,
      ),
      className:
        'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]',
    };
  }
  if (choice === 'shield' || choice === 'reaction_move') {
    return {
      text: translate(
        'playerArena.reactionChip.shield',
        { name: prompt.defenderName },
        lang,
      ),
      className:
        'border-[var(--pr-accent-teal)]/50 bg-[var(--pr-chip-teal-bg)] text-[var(--pr-accent-teal-text)]',
    };
  }
  if (choice === 'clash') {
    return {
      text: translate(
        'playerArena.reactionChip.clash',
        { name: prompt.defenderName },
        lang,
      ),
      className:
        'border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]',
    };
  }
  if (choice === 'auto_immune') {
    return {
      text: translate(
        'playerArena.reactionChip.immune',
        { name: prompt.defenderName },
        lang,
      ),
      className:
        'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]',
    };
  }
  return {
    text: translate(
      'playerArena.reactionChip.takeHit',
      { name: prompt.defenderName },
      lang,
    ),
    className:
      'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]',
  };
}

export function resolveTrackedMoveName(
  data: Pick<GameData, 'movesMap'>,
  ref: { moveId: string; moveNameIt: string },
  lang: AppLanguage = getLanguage(),
): string {
  const move = data.movesMap[ref.moveId];
  if (move) {
    return getLocalizedMoveName(move, lang);
  }
  return getLocalizedMoveName(
    { id: ref.moveId, name: '', nameIt: ref.moveNameIt },
    lang,
  );
}

export function resolvePivotMoveName(
  data: Pick<GameData, 'moves'>,
  pivot: { moveNameIt: string },
  lang: AppLanguage = getLanguage(),
): string {
  if (lang === 'en') {
    const matched = data.moves.find((m) => m.nameIt === pivot.moveNameIt);
    if (matched) {
      return getLocalizedMoveName(matched, lang);
    }
  }
  return pivot.moveNameIt;
}

export function resolvePromptMoveName(
  data: Pick<GameData, 'movesMap'>,
  prompt: Pick<PendingReactionPrompt, 'moveId' | 'moveName'>,
  lang: AppLanguage = getLanguage(),
): string {
  const move = data.movesMap[prompt.moveId];
  if (move) {
    return getLocalizedMoveName(move, lang);
  }
  return getLocalizedMoveName(
    { id: prompt.moveId, name: '', nameIt: prompt.moveName },
    lang,
  );
}

export function resolvePlayerArenaEntryAbilityCopy(
  prompt: PendingEntryAbilityPrompt,
  data: Pick<GameData, 'abilitiesMap' | 'itemsMap'>,
  lang: AppLanguage = getLanguage(),
): { abilityName: string; summary: string } {
  const abilityData = data.abilitiesMap[prompt.abilityId];
  const abilityName = abilityData
    ? getLocalizedAbilityName(abilityData, lang)
    : getLocalizedAbilityName(
        { id: prompt.abilityId, name: '', nameIt: prompt.abilityNameIt },
        lang,
      );

  if (lang === 'it') {
    return { abilityName, summary: prompt.summaryIt };
  }

  let summary: string;
  switch (prompt.effectKind) {
    case 'weather': {
      const weather = getLocalizedWeatherLabel(prompt.weather ?? 'none', lang);
      summary =
        prompt.weatherRounds !== undefined
          ? translate(
              'playerArena.entryAbility.effect.weatherRounds',
              { weather, rounds: prompt.weatherRounds },
              lang,
            )
          : translate(
              'playerArena.entryAbility.effect.weatherUntilLeave',
              { weather },
              lang,
            );
      break;
    }
    case 'terrain':
      summary = translate(
        'playerArena.entryAbility.effect.terrain',
        {
          terrain: getLocalizedTerrainLabel(prompt.terrain ?? 'none', lang),
          rounds: prompt.terrainRounds ?? 5,
        },
        lang,
      );
      break;
    case 'intimidate':
      summary =
        prompt.targetRefIds && prompt.targetRefIds.length === 0
          ? translate(
              'playerArena.entryAbility.effect.intimidateImmune',
              undefined,
              lang,
            )
          : translate(
              'playerArena.entryAbility.effect.intimidate',
              undefined,
              lang,
            );
      break;
    case 'download': {
      const boostedStat = prompt.statBoost?.strength ? 'strength' : 'special';
      summary = translate(
        'playerArena.entryAbility.effect.download',
        { stat: getLocalizedStatModifierLabel(boostedStat, lang) },
        lang,
      );
      break;
    }
    case 'intrepid-sword':
      summary = translate(
        'playerArena.entryAbility.effect.intrepidSword',
        undefined,
        lang,
      );
      break;
    case 'dauntless-shield':
      summary = translate(
        'playerArena.entryAbility.effect.dauntlessShield',
        undefined,
        lang,
      );
      break;
    case 'pressure':
      summary = translate(
        'playerArena.entryAbility.effect.pressure',
        undefined,
        lang,
      );
      break;
    case 'frisk': {
      if (prompt.revealedItemId) {
        const itemData = data.itemsMap[prompt.revealedItemId];
        const itemName = itemData
          ? getLocalizedItemName(itemData, lang)
          : getLocalizedItemName(
              { id: prompt.revealedItemId, nameIt: prompt.revealedItemId },
              lang,
            );
        summary = translate(
          'playerArena.entryAbility.effect.friskRevealed',
          { item: itemName },
          lang,
        );
      } else {
        summary = translate(
          'playerArena.entryAbility.effect.frisk',
          undefined,
          lang,
        );
      }
      break;
    }
    case 'trace': {
      if (prompt.copiedAbilityId) {
        const copiedAbility = data.abilitiesMap[prompt.copiedAbilityId];
        const copiedName = copiedAbility
          ? getLocalizedAbilityName(copiedAbility, lang)
          : getLocalizedAbilityName(
              {
                id: prompt.copiedAbilityId,
                name: '',
                nameIt: prompt.copiedAbilityId,
              },
              lang,
            );
        summary = translate(
          'playerArena.entryAbility.effect.traceCopied',
          { ability: copiedName },
          lang,
        );
      } else {
        summary = translate(
          'playerArena.entryAbility.effect.trace',
          undefined,
          lang,
        );
      }
      break;
    }
    case 'imposter':
      summary = translate(
        'playerArena.entryAbility.effect.imposter',
        undefined,
        lang,
      );
      break;
    case 'orichalcum-pulse':
      summary = translate(
        'playerArena.entryAbility.effect.orichalcumPulse',
        undefined,
        lang,
      );
      break;
    case 'hadron-engine':
      summary = translate(
        'playerArena.entryAbility.effect.hadronEngine',
        undefined,
        lang,
      );
      break;
  }

  return { abilityName, summary };
}

export interface ResolvePlayerArenaTurnBannerCopyInput {
  turnBanner: ArenaTurnBannerState;
  round: number;
  isLive: boolean;
  isMaster: boolean;
  primaryReactionPrompt?: PendingReactionPrompt | null;
  blockingStatusLabel?: string | null;
  data: Pick<GameData, 'movesMap'>;
  lang?: AppLanguage;
}

export function resolvePlayerArenaTurnBannerCopy(
  input: ResolvePlayerArenaTurnBannerCopyInput,
): { headline: string; subtext: string } {
  const {
    turnBanner,
    round,
    isLive,
    isMaster,
    primaryReactionPrompt,
    blockingStatusLabel,
    data,
    lang = getLanguage(),
  } = input;

  switch (turnBanner.phase) {
    case 'no_combatants': {
      const canDeploy = isMaster || !isLive;
      return {
        headline: translate(
          'playerArena.turnBanner.noCombatantsHeadline',
          undefined,
          lang,
        ),
        subtext: translate(
          canDeploy
            ? 'playerArena.turnBanner.noCombatantsSubtextDeploy'
            : 'playerArena.turnBanner.noCombatantsSubtextWait',
          undefined,
          lang,
        ),
      };
    }

    case 'initiative_needed': {
      const canStart = turnBanner.actionRequiredByMe;
      return {
        headline: translate(
          canStart
            ? 'playerArena.turnBanner.initiativeHeadlineStart'
            : 'playerArena.turnBanner.initiativeHeadlineWait',
          undefined,
          lang,
        ),
        subtext: translate(
          canStart
            ? 'playerArena.turnBanner.initiativeSubtextStart'
            : 'playerArena.turnBanner.initiativeSubtextWait',
          undefined,
          lang,
        ),
      };
    }

    case 'paused': {
      const canResume = isMaster || !isLive;
      return {
        headline: translate(
          'playerArena.turnBanner.pausedHeadline',
          undefined,
          lang,
        ),
        subtext: translate(
          canResume
            ? 'playerArena.turnBanner.pausedSubtextControl'
            : 'playerArena.turnBanner.pausedSubtextWait',
          undefined,
          lang,
        ),
      };
    }

    case 'reaction_pending': {
      const defenderName =
        primaryReactionPrompt?.defenderName ??
        (turnBanner.actorName
          ? formatDisplayName(turnBanner.actorName)
          : translate('playerArena.shell.defenderFallback', undefined, lang));
      const moveName = primaryReactionPrompt
        ? resolvePromptMoveName(data, primaryReactionPrompt, lang)
        : null;
      const attackerName = primaryReactionPrompt?.attackerName ?? null;
      const ownerLabel =
        turnBanner.ownerLabel ||
        translate('playerArena.shell.defenderFallback', undefined, lang);

      if (turnBanner.actionRequiredByMe) {
        return {
          headline:
            moveName && attackerName
              ? translate(
                  'playerArena.turnBanner.reactionHeadlineYou',
                  { move: moveName, attacker: attackerName },
                  lang,
                )
              : translate('playerArena.banner.reactionYou', undefined, lang),
          subtext: translate(
            'playerArena.turnBanner.reactionSubtextYou',
            { defender: defenderName },
            lang,
          ),
        };
      }

      if (turnBanner.masterCanOverride) {
        return {
          headline: translate(
            'playerArena.turnBanner.reactionHeadlineWait',
            { owner: ownerLabel },
            lang,
          ),
          subtext: moveName
            ? translate(
                'playerArena.turnBanner.reactionSubtextOverride',
                { defender: defenderName, move: moveName },
                lang,
              )
            : translate(
                'playerArena.turnBanner.reactionSubtextOverrideGeneric',
                { defender: defenderName },
                lang,
              ),
        };
      }

      return {
        headline: translate(
          'playerArena.turnBanner.reactionHeadlineWait',
          { owner: ownerLabel },
          lang,
        ),
        subtext:
          moveName && attackerName
            ? translate(
                'playerArena.turnBanner.reactionSubtextWait',
                {
                  defender: defenderName,
                  move: moveName,
                  attacker: attackerName,
                },
                lang,
              )
            : translate(
                'playerArena.turnBanner.reactionSubtextWaitGeneric',
                { defender: defenderName },
                lang,
              ),
      };
    }

    case 'resolve_hit': {
      const canResolve = turnBanner.actionRequiredByMe;
      return {
        headline: translate(
          canResolve
            ? 'playerArena.turnBanner.resolveHitHeadlineReady'
            : 'playerArena.turnBanner.resolveHitHeadlineWait',
          undefined,
          lang,
        ),
        subtext: translate(
          canResolve
            ? 'playerArena.turnBanner.resolveHitSubtextReady'
            : 'playerArena.turnBanner.resolveHitSubtextWait',
          undefined,
          lang,
        ),
      };
    }

    case 'blocking_status': {
      const actor = turnBanner.actorName
        ? formatDisplayName(turnBanner.actorName)
        : translate('playerArena.turnBanner.combatantFallback', undefined, lang);
      const status = blockingStatusLabel?.trim();
      return {
        headline: translate(
          'playerArena.turnBanner.blockingHeadline',
          { actor },
          lang,
        ),
        subtext: status
          ? translate(
              'playerArena.turnBanner.blockingSubtext',
              { status },
              lang,
            )
          : translate(
              'playerArena.turnBanner.blockingSubtextFallback',
              undefined,
              lang,
            ),
      };
    }

    case 'end_round': {
      const canEnd = turnBanner.actionRequiredByMe;
      return {
        headline: translate(
          'playerArena.turnBanner.endRoundHeadline',
          { round },
          lang,
        ),
        subtext: translate(
          canEnd
            ? 'playerArena.turnBanner.endRoundSubtextControl'
            : 'playerArena.turnBanner.endRoundSubtextWait',
          undefined,
          lang,
        ),
      };
    }

    case 'active_turn':
    default: {
      const actor = turnBanner.actorName
        ? formatDisplayName(turnBanner.actorName)
        : translate('playerArena.turnBanner.combatantFallback', undefined, lang);
      const owner =
        turnBanner.ownerLabel ||
        translate('playerArena.turnBanner.playerFallback', undefined, lang);
      const headline = turnBanner.isMyControlledActor
        ? translate(
            'playerArena.turnBanner.activeTurnHeadlineYou',
            { actor, round },
            lang,
          )
        : translate(
            'playerArena.turnBanner.activeTurnHeadlineOther',
            { actor, owner },
            lang,
          );

      if (!turnBanner.actorRefId) {
        return {
          headline,
          subtext: translate(
            'playerArena.turnBanner.activeTurnSubtextRoundActive',
            { round },
            lang,
          ),
        };
      }

      const parts: string[] = [
        translate(
          'playerArena.turnBanner.activeTurnSubtextActions',
          { used: turnBanner.actionsUsed, max: turnBanner.maxActions },
          lang,
        ),
      ];
      if (turnBanner.actionsUsed > 0) {
        parts.push(
          translate(
            'playerArena.turnBanner.activeTurnSubtextDiff',
            { difficulty: turnBanner.nextActionRequiredSuccesses },
            lang,
          ),
        );
      }
      if (turnBanner.needsAttackerSync) {
        parts.push(
          translate(
            'playerArena.turnBanner.activeTurnSubtextSync',
            undefined,
            lang,
          ),
        );
      }

      return {
        headline,
        subtext: parts.join(' · '),
      };
    }
  }
}
