import type { ContestCategory } from '../../types';
import { normalizeContestCategory, type IconBaseProps } from './iconTypes';

export interface ContestCategoryIconProps extends IconBaseProps {
  category: ContestCategory | string;
}

/**
 * 5 Categorie Sociali / Gare Pokémon Corebook 3.0 (pag. 24):
 * - cool (Classe): stella a 5 punte decisa / carisma
 * - beauty (Bellezza): diamante / gemma brillante
 * - cute (Grazia): fiore a 5 petali morbido
 * - clever (Acume): lampadina / prisma mentale
 * - tough (Grinta / Tenacia): scudo / emblema fortezza
 */
export function ContestCategoryIcon({
  category,
  size = 16,
  className,
  title,
}: ContestCategoryIconProps) {
  const canonical = normalizeContestCategory(category);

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

      {canonical === 'cool' && (
        <path
          d="m12 2.4 2.9 6.1 6.7.9-4.9 4.7 1.2 6.7L12 17.5l-5.9 3.3 1.2-6.7L2.4 9.4l6.7-.9L12 2.4Z"
          fill="currentColor"
        />
      )}

      {canonical === 'beauty' && (
        <>
          <path
            d="M6.8 4.4h10.4L21 9.6 12 20.6 3 9.6l3.8-5.2Z"
            fill="currentColor"
            fillOpacity="0.88"
          />
          <path
            d="M3.2 9.6h17.6M8.7 4.4l-1.5 5.2L12 20.4l4.8-10.8-1.5-5.2"
            stroke="var(--pr-surface, #181e29)"
            strokeOpacity="0.52"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </>
      )}

      {canonical === 'cute' && (
        <>
          <circle cx="12" cy="6.8" r="3.4" fill="currentColor" />
          <circle cx="17" cy="10.4" r="3.4" fill="currentColor" />
          <circle cx="15.1" cy="16.3" r="3.4" fill="currentColor" />
          <circle cx="8.9" cy="16.3" r="3.4" fill="currentColor" />
          <circle cx="7" cy="10.4" r="3.4" fill="currentColor" />
          <circle cx="12" cy="12" r="2.7" fill="var(--pr-surface, #181e29)" fillOpacity="0.72" />
        </>
      )}

      {canonical === 'clever' && (
        <>
          <path
            d="M12 3.2a6.4 6.4 0 0 0-3.8 11.5c.6.5 1 1.2 1.1 2h5.4c.1-.8.5-1.5 1.1-2A6.4 6.4 0 0 0 12 3.2Z"
            fill="currentColor"
          />
          <rect x="9.2" y="18" width="5.6" height="2" rx="1" fill="currentColor" />
          <path d="M10.4 21.2h3.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </>
      )}

      {canonical === 'tough' && (
        <>
          <path
            d="M12 2.6 19.6 6v6.1c0 4.6-3.1 7.9-7.6 9.3-4.5-1.4-7.6-4.7-7.6-9.3V6L12 2.6Z"
            fill="currentColor"
          />
          <path
            d="M12 6.8v9.8M7.8 10.6h8.4"
            stroke="var(--pr-surface, #181e29)"
            strokeOpacity="0.58"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      )}
    </svg>
  );
}
