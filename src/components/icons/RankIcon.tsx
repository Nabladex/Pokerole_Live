import type { RankId } from '../../types';
import { normalizeRankId, type IconBaseProps } from './iconTypes';

export interface RankIconProps extends IconBaseProps {
  rank: RankId | string;
}

/**
 * 8 Ranghi Corebook 3.0 (pag. 30–31):
 * Iniziale -> Principiante -> Standard -> Avanzato -> Esperto -> Asso -> Maestro -> Campione
 * Silhouette ispirate alle Ball/emblemi ufficiali del manuale, in stile duotone currentColor.
 */
export function RankIcon({ rank, size = 16, className, title }: RankIconProps) {
  const canonical = normalizeRankId(rank);

  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      className={className}
    >
      {title ? <title>{title}</title> : null}

      {/* Outer emblem shell */}
      <circle cx="12" cy="12" r="9.5" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.9" />

      {/* Upper cap fill for progressive ranks */}
      {canonical !== 'starter' && (
        <path d="M2.8 12a9.2 9.2 0 0 1 18.4 0H2.8Z" fill="currentColor" />
      )}

      {/* Center band */}
      <rect x="2.5" y="10.9" width="19" height="2.2" fill="var(--pr-surface, #181e29)" />

      {/* Rank-specific silhouette motifs matching Corebook 3.0 p.30-31 */}
      {canonical === 'standard' && (
        <path
          d="M6.4 5.8 9 9.2M17.6 5.8 15 9.2"
          stroke="var(--pr-surface, #181e29)"
          strokeOpacity="0.72"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      )}

      {canonical === 'advanced' && (
        <path
          d="M8 10.6V4.5m8 6.1V4.5M8 5.4h8"
          stroke="var(--pr-surface, #181e29)"
          strokeOpacity="0.78"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      )}

      {canonical === 'expert' && (
        <>
          <circle cx="12" cy="12" r="6.4" stroke="var(--pr-surface, #181e29)" strokeOpacity="0.55" strokeWidth="1.4" />
          <path d="M12 2.8v2.7" stroke="var(--pr-surface, #181e29)" strokeOpacity="0.7" strokeWidth="1.6" />
        </>
      )}

      {canonical === 'ace' && (
        <path
          d="M12 4.1 13.6 7.5 17.2 7.8 14.5 10.2h-5L6.8 7.8l3.6-.3L12 4.1Z"
          fill="var(--pr-surface, #181e29)"
          fillOpacity="0.65"
        />
      )}

      {canonical === 'master' && (
        <>
          <circle cx="6.8" cy="6.6" r="2.1" fill="currentColor" stroke="var(--pr-surface, #181e29)" strokeWidth="1.1" />
          <circle cx="17.2" cy="6.6" r="2.1" fill="currentColor" stroke="var(--pr-surface, #181e29)" strokeWidth="1.1" />
          <path
            d="M9.4 9.5V5.7l2.6 2.5 2.6-2.5v3.8"
            stroke="var(--pr-surface, #181e29)"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      )}

      {canonical === 'champion' && (
        <>
          <path
            d="M12 1.2 13.1 3.7 15.8 3.9 13.8 5.6 14.4 8.2 12 6.8 9.6 8.2 10.2 5.6 8.2 3.9 10.9 3.7 12 1.2Z"
            fill="var(--pr-surface, #181e29)"
            stroke="currentColor"
            strokeWidth="0.9"
          />
          <path
            d="M5.6 16.8a7.4 7.4 0 0 0 12.8 0"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </>
      )}

      {/* Center button */}
      <circle cx="12" cy="12" r="3.4" fill="var(--pr-surface, #181e29)" />
      <circle
        cx="12"
        cy="12"
        r="1.9"
        fill={canonical === 'starter' ? 'currentColor' : 'var(--pr-text)'}
      />
    </svg>
  );
}
