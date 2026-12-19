import type { StatusAilmentId } from '../../types';
import { normalizeStatusId, type IconBaseProps } from './iconTypes';

export interface StatusIconProps extends IconBaseProps {
  status: StatusAilmentId | string;
}

/**
 * Stati alterati Corebook 3.0 (pag. 90):
 * - Bruciatura 1 / 2 / 3 (fiamma con grado)
 * - Paralisi (fulmini)
 * - Avvelenamento / Intossicazione (goccia/teschio con + per degenerativa)
 * - Sonno (Zzz)
 * - Congelamento (cristallo)
 * - Confusione (orbita a stella)
 * - Volatili: flinch, infatuated, trapped + fallback pulito
 */
export function StatusIcon({ status, size = 16, className, title }: StatusIconProps) {
  const canonical = normalizeStatusId(status);
  const burnLevel =
    canonical === 'burn1' ? '1' : canonical === 'burn2' ? '2' : canonical === 'burn3' ? '3' : null;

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

      {burnLevel !== null && (
        <>
          <path
            d="M12.3 2.4c.5 3.1-1.2 4.7-2.2 6.2-.6-.8-1-1.8-.9-3-2.5 1.8-3.8 4.6-3.8 7.6 0 4 3 7.2 6.6 7.2s6.6-3.1 6.6-7.2c0-4.3-2.6-7.9-6.3-10.8Z"
            fill="currentColor"
          />
          <circle cx="12" cy="14.9" r="3.4" fill="var(--pr-surface, #181e29)" fillOpacity="0.72" />
          <text
            x="12"
            y="17.2"
            textAnchor="middle"
            fontSize="6.4"
            fontWeight="800"
            fill="currentColor"
            fontFamily="var(--font-mono, monospace)"
          >
            {burnLevel}
          </text>
        </>
      )}

      {canonical === 'paralysis' && (
        <>
          <path
            d="M13.5 2.4 5.8 13h5.1L9.6 21.6l8.6-10.8h-5.2l.5-8.4Z"
            fill="currentColor"
          />
          <path
            d="M3.6 7.5 5.4 9m15-1.5L18.6 9M3.6 16.5 5.4 15m15 1.5L18.6 15"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeOpacity="0.72"
          />
        </>
      )}

      {canonical === 'poison' && (
        <>
          <path
            d="M12 3.2c-2.6 3.5-5.8 6.8-5.8 10.6a5.8 5.8 0 1 0 11.6 0C17.8 10 14.6 6.7 12 3.2Z"
            fill="currentColor"
          />
          <circle cx="10" cy="13.5" r="1.3" fill="var(--pr-surface, #181e29)" fillOpacity="0.72" />
          <circle cx="14" cy="13.5" r="1.3" fill="var(--pr-surface, #181e29)" fillOpacity="0.72" />
        </>
      )}

      {canonical === 'badlyPoisoned' && (
        <>
          <circle cx="10.2" cy="11.2" r="6.2" fill="currentColor" />
          <rect x="7.4" y="15.2" width="5.6" height="4.2" rx="1.4" fill="currentColor" />
          <circle cx="8.3" cy="10.8" r="1.3" fill="var(--pr-surface, #181e29)" fillOpacity="0.75" />
          <circle cx="12.1" cy="10.8" r="1.3" fill="var(--pr-surface, #181e29)" fillOpacity="0.75" />
          <path
            d="M18.6 5.4v5.6M15.8 8.2h5.6"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
        </>
      )}

      {canonical === 'sleep' && (
        <>
          <path
            d="M5 7.2h5.5L5.2 13h5.5"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M13 11.6h4.8l-4.6 5.2H18"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity="0.85"
          />
          <path
            d="M15.8 4.4h3.2l-3 3.4h3.2"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity="0.6"
          />
        </>
      )}

      {canonical === 'frozen' && (
        <>
          <path
            d="M12 2.4 19.6 6.8v10.4L12 21.6 4.4 17.2V6.8L12 2.4Z"
            fill="currentColor"
            fillOpacity="0.22"
            stroke="currentColor"
            strokeWidth="1.8"
          />
          <path
            d="M12 5.2v13.6M6.2 8.6l11.6 6.8M17.8 8.6 6.2 15.4"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      )}

      {canonical === 'confusion' && (
        <>
          <ellipse cx="12" cy="13.2" rx="8.6" ry="3.8" stroke="currentColor" strokeWidth="1.9" />
          <path
            d="m12 4.2 1.2 2.7 2.9.2-2.2 1.9.7 2.8-2.6-1.5-2.6 1.5.7-2.8-2.2-1.9 2.9-.2L12 4.2Z"
            fill="currentColor"
          />
          <circle cx="19.2" cy="12.5" r="1.4" fill="currentColor" />
        </>
      )}

      {canonical === 'flinch' && (
        <>
          <path
            d="M4.2 12 8.5 5.2 10 9.4l4-4.2-1 5 6.8-2.4-4.2 6.8L18 19l-6-3-2.8 3.2-.6-4.2-4.4-3Z"
            fill="currentColor"
          />
        </>
      )}

      {canonical === 'infatuated' && (
        <path
          d="M12 20.2S4.2 15.1 4.2 9.4a4.4 4.4 0 0 1 7.8-2.8 4.4 4.4 0 0 1 7.8 2.8c0 5.7-7.8 10.8-7.8 10.8Z"
          fill="currentColor"
        />
      )}

      {canonical === 'trapped' && (
        <>
          <rect x="4.5" y="4.5" width="15" height="15" rx="3" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.9" />
          <path
            d="M8.2 4.5v15M15.8 4.5v15M4.5 9.8h15M4.5 14.2h15"
            stroke="currentColor"
            strokeWidth="1.7"
          />
        </>
      )}

      {canonical === 'unknown' && (
        <>
          <circle cx="12" cy="12" r="8.6" fill="currentColor" fillOpacity="0.2" stroke="currentColor" strokeWidth="1.9" />
          <path d="M12 7.6v5.2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="12" cy="16.2" r="1.4" fill="currentColor" />
        </>
      )}
    </svg>
  );
}
