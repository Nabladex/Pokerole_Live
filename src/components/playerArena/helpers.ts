import {
  POKEBALL_CONFIGS,
  RANK_CONFIGS,
  getGigamaxFormsForSpecies,
  getMegaFormsForSpecies,
  hasAbility,
  stripWildNicknameSuffix,
  type ArenaTurnBannerTone,
} from '../../engine';
import { hasTelepathyAbility } from '../../engine/abilities';
import {
  getLanguage,
  translate,
  type AppLanguage,
} from '../../i18n';
import type {
  ActiveTransformation,
  ArenaReactionKind,
  ItemData,
  MasterSwitchKind,
  MoveData,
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
