import type { PokemonType, TypeChart } from '../types';
import { COREBOOK_TYPE_COLORS, TypeIcon } from './icons';

const FALLBACK_TYPE_NAMES: Record<PokemonType, string> = {
  Normal: 'Normale',
  Bug: 'Coleottero',
  Dark: 'Buio',
  Dragon: 'Drago',
  Electric: 'Elettro',
  Fairy: 'Folletto',
  Fight: 'Lotta',
  Fire: 'Fuoco',
  Flying: 'Volante',
  Ghost: 'Spettro',
  Grass: 'Erba',
  Ground: 'Terra',
  Ice: 'Ghiaccio',
  Poison: 'Veleno',
  Psychic: 'Psico',
  Rock: 'Roccia',
  Steel: 'Acciaio',
  Water: 'Acqua',
};

interface TypeBadgeProps {
  type: PokemonType;
  typeChart?: TypeChart;
  size?: 'xs' | 'sm' | 'md';
  showIcon?: boolean;
}

export function TypeBadge({
  type,
  typeChart,
  size = 'md',
  showIcon = true,
}: TypeBadgeProps) {
  const color =
    COREBOOK_TYPE_COLORS[type] ?? typeChart?.[type]?.color ?? '#94a3b8';
  const label = typeChart?.[type]?.nameIt ?? FALLBACK_TYPE_NAMES[type] ?? type;
  const iconSize = size === 'xs' ? 11 : size === 'sm' ? 12 : 14;
  const paddingClass =
    size === 'xs'
      ? 'gap-1 px-1.5 py-0.5 text-[10px]'
      : size === 'sm'
        ? 'gap-1.5 px-2 py-0.5 text-[11px]'
        : 'gap-1.5 px-2.5 py-1 text-xs';

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-md font-semibold tracking-wide text-[var(--pr-text)] ${paddingClass}`}
      style={{
        backgroundColor: `color-mix(in oklab, ${color} 18%, var(--pr-surface))`,
        border: `1px solid color-mix(in oklab, ${color} 46%, var(--pr-border))`,
      }}
    >
      {showIcon ? (
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center justify-center"
          style={{ color: `color-mix(in oklab, ${color} 86%, var(--pr-text))` }}
        >
          <TypeIcon type={type} size={iconSize} className="shrink-0" />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: color }}
        />
      )}
      <span className="leading-none">{label}</span>
    </span>
  );
}
