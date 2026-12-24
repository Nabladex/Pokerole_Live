import type { PokemonType, TypeChart } from '../types';
import { COREBOOK_TYPE_COLORS, getContrastTextForHex, TypeIcon } from './icons';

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
    COREBOOK_TYPE_COLORS[type] ?? typeChart?.[type]?.color ?? '#7D8591';
  const ink = getContrastTextForHex(color);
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
      className={`inline-flex shrink-0 items-center rounded-[5px] font-bold tracking-wide shadow-xs ${paddingClass}`}
      style={{
        backgroundColor: color,
        color: ink,
        border: '1px solid rgba(28, 28, 27, 0.24)',
        textShadow: ink === '#FFFFFF' ? '0 1px 1px rgba(0,0,0,0.22)' : 'none',
      }}
    >
      {showIcon ? (
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center justify-center opacity-95"
          style={{ color: ink }}
        >
          <TypeIcon type={type} size={iconSize} className="shrink-0" />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full opacity-90"
          style={{ backgroundColor: ink }}
        />
      )}
      <span className="leading-none">{label}</span>
    </span>
  );
}
