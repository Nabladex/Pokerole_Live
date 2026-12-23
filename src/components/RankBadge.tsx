import { RANK_CONFIGS } from '../engine';
import type { RankId } from '../types';
import { RankIcon } from './icons';

interface RankBadgeProps {
  rank: RankId;
  showTier?: boolean;
  showIcon?: boolean;
  size?: 'sm' | 'md';
}

export function RankBadge({
  rank,
  showTier = false,
  showIcon = true,
  size = 'md',
}: RankBadgeProps) {
  const cfg = RANK_CONFIGS[rank] ?? RANK_CONFIGS.starter;
  const iconSize = size === 'sm' ? 13 : 15;
  const paddingClass =
    size === 'sm' ? 'gap-1 px-2 py-0.5 text-[11px]' : 'gap-1.5 px-2.5 py-1 text-xs';

  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-md font-semibold text-[var(--pr-text)] ${paddingClass}`}
      style={{
        backgroundColor: `color-mix(in oklab, ${cfg.color} 14%, var(--pr-surface-alt))`,
        border: `1px solid color-mix(in oklab, ${cfg.color} 42%, var(--pr-border))`,
      }}
    >
      {showIcon && (
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center justify-center"
          style={{
            color: `color-mix(in oklab, ${cfg.color} 86%, var(--pr-text))`,
          }}
        >
          <RankIcon rank={cfg.id} size={iconSize} className="shrink-0" />
        </span>
      )}
      <span className="leading-none">{cfg.nameIt}</span>
      {showTier && (
        <span className="font-mono-num text-[11px] font-medium text-[var(--pr-text-muted)]">
          R{cfg.tier}
        </span>
      )}
    </span>
  );
}
