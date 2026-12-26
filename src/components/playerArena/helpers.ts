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

export const ENEMY_HIDDEN_DYNAMIC_MOVE_IDS = new Set([
  'vortexpalla',
  'energisfera',
  'elettrobolla',
  'punizione',
  'privazione',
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
): PlayerViewOwnerBadge {
  if (!refId) {
    return { kind: 'wild', label: 'Selvatico' };
  }
  const group = groups.find((g) => g.items.some((it) => it.refId === refId));
  if (!group) {
    return { kind: 'wild', label: 'Selvatico' };
  }
  if (group.key.startsWith('npc:')) {
    return { kind: 'npc', label: group.label.trim() || 'PNG' };
  }
  if (group.key === 'wild') {
    return { kind: 'wild', label: 'Selvatico' };
  }
  return { kind: 'trainer', label: group.label.trim() || 'Allenatore' };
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
): { containerClass: string; badgeClass: string; badgeLabel: string } {
  switch (tone) {
    case 'reaction_you':
      return {
        containerClass:
          'border-2 border-[var(--pr-accent-crimson)]/75 bg-[var(--pr-accent-crimson)]/10',
        badgeClass: 'bg-[var(--pr-accent-crimson)] text-[var(--pr-on-crimson)]',
        badgeLabel: '🛡️ TOCCA A TE REAGIRE!',
      };
    case 'action_you':
      return {
        containerClass:
          'border-2 border-[var(--pr-accent-emerald)]/75 bg-[var(--pr-accent-emerald)]/10',
        badgeClass: 'bg-[var(--pr-accent-emerald)] text-[var(--pr-on-emerald)]',
        badgeLabel: isResolveHit ? '⚡ RISOLVI COLPO' : '🎯 TOCCA A TE!',
      };
    case 'round_end':
      return {
        containerClass:
          'border-2 border-[var(--pr-accent-teal)]/70 bg-[var(--pr-accent-teal)]/10',
        badgeClass: 'bg-[var(--pr-accent-teal)] text-[var(--pr-on-teal)]',
        badgeLabel: '🏁 FINE ROUND',
      };
    case 'warning':
      return {
        containerClass:
          'border-2 border-[var(--pr-accent-gold)]/75 bg-[var(--pr-accent-gold)]/12',
        badgeClass: 'bg-[var(--pr-accent-gold)] text-[var(--pr-on-gold)]',
        badgeLabel: '⚠️ STATO BLOCCANTE',
      };
    case 'paused':
      return {
        containerClass:
          'border border-[var(--pr-accent-gold)]/60 bg-[var(--pr-accent-gold)]/10',
        badgeClass:
          'border border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]',
        badgeLabel: '⏸️ PAUSA ROLEPLAY',
      };
    case 'waiting':
      return {
        containerClass:
          'border border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)]',
        badgeClass:
          'border border-[var(--pr-border-strong)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]',
        badgeLabel: '⏳ IN ATTESA',
      };
    case 'idle':
    default:
      return {
        containerClass:
          'border border-[var(--pr-border)] bg-[var(--pr-surface-alt)]',
        badgeClass:
          'border border-[var(--pr-border)] bg-[var(--pr-surface)] text-[var(--pr-text-muted)]',
        badgeLabel: '🏟️ ARENA',
      };
  }
}

export const ARENA_REACTION_LABELS: Record<ArenaReactionKind, string> = {
  dodge: 'Schivata',
  clash: 'Contrasto',
  reaction: 'Reazione',
  arena_action: 'Azione in Arena',
};

export const SWITCH_POKEMON_LABELS: Record<MasterSwitchKind, string> = {
  switch: 'Cambia Pokémon',
  deploy: 'Schiera Pokémon',
};

const FOLLOW_ME_MOVE_IDS = new Set([
  'follow-me',
  'sonoqui',
  'rage-powder',
  'polverabbia',
]);

const ALLY_SHIELD_MOVE_IDS = new Set([
  'bodyguard',
  'fai-da-scudo',
  'wide-guard',
  'quick-guard',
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
): { label: string; className: string } | null {
  const idSlug = mv.id.trim().toLowerCase();
  if (FOLLOW_ME_MOVE_IDS.has(idSlug)) {
    return {
      label: '📣 Attira attacchi',
      className:
        'border-[var(--pr-accent-gold)]/50 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]',
    };
  }
  if (ALLY_SHIELD_MOVE_IDS.has(idSlug)) {
    return {
      label: '🛡️ Scudo Alleato',
      className:
        'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]',
    };
  }
  if (mv.target === 'allFoes') {
    return {
      label: '🎯 Tutti i nemici',
      className:
        'border-[var(--pr-accent-crimson)]/50 bg-[var(--pr-accent-crimson)]/15 text-[var(--pr-accent-crimson-text)]',
    };
  }
  if (mv.target === 'area') {
    return {
      label: '💥 Ad Area',
      className:
        'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]',
    };
  }
  if (mv.target === 'ally' || mv.target === 'allies') {
    return {
      label: '🤝 Alleato',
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
): Array<{ label: string; className: string }> {
  const badges: Array<{ label: string; className: string }> = [];
  const seenKinds = new Set<TargetRedirectionEffect['kind']>();
  for (const r of redirections) {
    if (r.refId !== refId || seenKinds.has(r.kind)) continue;
    seenKinds.add(r.kind);
    if (r.kind === 'follow_me') {
      badges.push({
        label: '📣 Sonoqui',
        className:
          'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]',
      });
    } else if (r.kind === 'rage_powder') {
      badges.push({
        label: '🍄 Polverabbia',
        className:
          'border-[var(--pr-accent-emerald)]/55 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]',
      });
    } else if (r.kind === 'bodyguard') {
      badges.push({
        label: '🛡️ Fai da Scudo',
        className:
          'border-[var(--pr-accent-sky)]/55 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]',
      });
    }
  }
  if (hasAbility(pokemon, 'parafulmine') || hasAbility(pokemon, 'lightning-rod')) {
    badges.push({
      label: '⚡ Parafulmine',
      className:
        'border-[var(--pr-accent-gold)]/55 bg-[var(--pr-chip-gold-bg)] text-[var(--pr-accent-gold-text)]',
    });
  }
  if (hasAbility(pokemon, 'acquascolo') || hasAbility(pokemon, 'storm-drain')) {
    badges.push({
      label: '💧 Acquascolo',
      className:
        'border-[var(--pr-accent-teal)]/55 bg-[var(--pr-chip-teal-bg)] text-[var(--pr-accent-teal-text)]',
    });
  }
  if (hasTelepathyAbility(pokemon)) {
    badges.push({
      label: '🧠 Telepatia',
      className:
        'border-[var(--pr-accent-violet)]/55 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]',
    });
  }
  return badges;
}

export function getReactionChipMeta(prompt: PendingReactionPrompt): {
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
      text: `💨 ${prompt.defenderName}: Schiva`,
      className:
        'border-[var(--pr-accent-sky)]/50 bg-[var(--pr-chip-sky-bg)] text-[var(--pr-accent-sky-text)]',
    };
  }
  if (choice === 'shield' || choice === 'reaction_move') {
    return {
      text: `🛡️ ${prompt.defenderName}: Scudo`,
      className:
        'border-[var(--pr-accent-teal)]/50 bg-[var(--pr-chip-teal-bg)] text-[var(--pr-accent-teal-text)]',
    };
  }
  if (choice === 'clash') {
    return {
      text: `⚔️ ${prompt.defenderName}: Contrasta`,
      className:
        'border-[var(--pr-accent-violet)]/50 bg-[var(--pr-chip-violet-bg)] text-[var(--pr-accent-violet-text)]',
    };
  }
  if (choice === 'auto_immune') {
    return {
      text: `✨ ${prompt.defenderName}: Immune`,
      className:
        'border-[var(--pr-accent-emerald)]/50 bg-[var(--pr-chip-emerald-bg)] text-[var(--pr-accent-emerald-text)]',
    };
  }
  return {
    text: `💥 ${prompt.defenderName}: Incassa`,
    className:
      'border-[var(--pr-border-strong)] bg-[var(--pr-surface-alt)] text-[var(--pr-text-muted)]',
  };
}
