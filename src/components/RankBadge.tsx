import { RANK_CONFIGS } from '../engine';
import { getLocalizedRankLabel, useI18n } from '../i18n';
import { getLocalizedSubtreeLangProps } from '../i18n/unlocalizedLang';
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
  const { lang, t } = useI18n();
  const localizedLangProps = getLocalizedSubtreeLangProps(lang);
  const cfg = RANK_CONFIGS[rank] ?? RANK_CONFIGS.starter;
  const label = getLocalizedRankLabel(cfg.id, lang);
  const iconSize = size === 'sm' ? 13 : 15;
  const paddingClass =
    size === 'sm' ? 'gap-1 px-2 py-0.5 text-[11px]' : 'gap-1.5 px-2.5 py-1 text-xs';

  return (
    <span
      {...localizedLangProps}
      title={t('badges.rankLabel', { rank: label })}
      className={`font-display inline-flex shrink-0 items-center rounded-md font-bold tracking-wide text-[var(--pr-text)] shadow-xs ${paddingClass}`}
      style={{
        backgroundColor: `color-mix(in oklab, ${cfg.color} 16%, var(--pr-surface))`,
        border: `1px solid color-mix(in oklab, ${cfg.color} 48%, var(--pr-border-strong))`,
      }}
    >
      {showIcon && (
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center justify-center"
          style={{
            color: `color-mix(in oklab, ${cfg.color} 88%, var(--pr-text))`,
          }}
        >
          <RankIcon rank={cfg.id} size={iconSize} className="shrink-0" />
        </span>
      )}
      <span className="leading-none">{label}</span>
      {showTier && (
        <span
          className="font-mono-num rounded px-1 py-0.5 text-[10px] font-bold"
          style={{
            backgroundColor: `color-mix(in oklab, ${cfg.color} 20%, transparent)`,
            color: 'var(--pr-text)',
          }}
        >
          R{cfg.tier}
        </span>
      )}
    </span>
  );
}
