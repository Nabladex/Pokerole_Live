import type { MoveCategory } from '../../types';
import { normalizeMoveCategory, type IconBaseProps } from './iconTypes';

export interface MoveCategoryIconProps extends IconBaseProps {
  category: MoveCategory | string;
}

/**
 * Categorie Mossa Corebook 3.0 (pag. 451):
 * - Physical (Fisica): esplosione/impatto a punte
 * - Special (Speciale): onde/anelli concentrici energetici
 * - Support (Supporto): yin-yang / aura di stato
 */
export function MoveCategoryIcon({
  category,
  size = 16,
  className,
  title,
}: MoveCategoryIconProps) {
  const canonical = normalizeMoveCategory(category);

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

      {canonical === 'Physical' && (
        <>
          <path
            d="m12 2.2 2.1 4.6 4.9-2.2-1.2 5 4.4 2.4-4.4 2.4 1.2 5-4.9-2.2L12 21.8l-2.1-4.6L5 19.4l1.2-5-4.4-2.4 4.4-2.4L5 4.6l4.9 2.2L12 2.2Z"
            fill="currentColor"
          />
          <path
            d="m12 7.5 1.3 2.8 3 .2-2.2 2 .7 3-2.8-1.6-2.8 1.6.7-3-2.2-2 3-.2L12 7.5Z"
            fill="var(--pr-surface, #181e29)"
            fillOpacity="0.65"
          />
        </>
      )}

      {canonical === 'Special' && (
        <>
          <ellipse cx="12" cy="12" rx="9.5" ry="6.8" fill="currentColor" fillOpacity="0.22" stroke="currentColor" strokeWidth="1.9" />
          <ellipse cx="12" cy="12" rx="5.8" ry="4" stroke="currentColor" strokeWidth="1.9" />
          <circle cx="12" cy="12" r="2.1" fill="currentColor" />
        </>
      )}

      {canonical === 'Support' && (
        <>
          <circle cx="12" cy="12" r="9.2" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.9" />
          <path
            d="M12 2.8a9.2 9.2 0 0 1 0 18.4 4.6 4.6 0 0 1 0-9.2 4.6 4.6 0 0 0 0-9.2Z"
            fill="currentColor"
          />
          <circle cx="12" cy="7.4" r="1.7" fill="currentColor" />
          <circle cx="12" cy="16.6" r="1.7" fill="var(--pr-surface, #181e29)" fillOpacity="0.82" />
        </>
      )}
    </svg>
  );
}
