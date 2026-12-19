import type { PokemonType } from '../../types';
import { normalizePokemonType, type IconBaseProps } from './iconTypes';

export interface TypeIconProps extends IconBaseProps {
  type: PokemonType | string;
}

export function TypeIcon({ type, size = 16, className, title }: TypeIconProps) {
  const canonical = normalizePokemonType(type);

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
      {canonical === 'Fire' && (
        <>
          <path
            d="M12.6 2.6c.4 3.1-1.3 4.8-2.3 6.2-.7-.8-1-1.8-.9-3C6.8 7.5 5.4 10.2 5.4 13.1c0 4 3 7.1 6.6 7.1s6.6-3 6.6-7.1c0-4.2-2.6-7.6-6-10.5Z"
            fill="currentColor"
          />
          <path
            d="M12 12.1c-.9 1.3-2 2.4-2 4.1a2.4 2.4 0 0 0 4.8 0c0-1.9-1.3-3-2.8-4.1Z"
            fill="var(--pr-surface, #181e29)"
            fillOpacity="0.65"
          />
        </>
      )}
      {canonical === 'Water' && (
        <>
          <path
            d="M12 2.8C9.3 6.8 5.8 10.8 5.8 14.3a6.2 6.2 0 1 0 12.4 0C18.2 10.8 14.7 6.8 12 2.8Z"
            fill="currentColor"
          />
          <path
            d="M9.4 14.2a2.9 2.9 0 0 0 3.2 3.1"
            stroke="var(--pr-surface, #181e29)"
            strokeOpacity="0.55"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
        </>
      )}
      {canonical === 'Grass' && (
        <>
          <path
            d="M19.5 4.5C11.4 4.5 5 8.8 5 16.5c0 .9.1 1.6.2 2.3.7.1 1.4.2 2.3.2 7.7 0 12-6.4 12-14.5Z"
            fill="currentColor"
          />
          <path
            d="M6.2 18.2 14.5 9.9M9.5 14.9v-3.5m0 3.5h3.5"
            stroke="var(--pr-surface, #181e29)"
            strokeOpacity="0.6"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </>
      )}
      {canonical === 'Electric' && (
        <path
          d="M13.6 2.5 5.4 13.2h5.5L9.8 21.5l8.8-10.9h-5.6l.6-8.1Z"
          fill="currentColor"
        />
      )}
      {canonical === 'Ice' && (
        <>
          <path
            d="M12 2.5 19.8 7v10L12 21.5 4.2 17V7L12 2.5Z"
            fill="currentColor"
            fillOpacity="0.22"
          />
          <path
            d="M12 3.5v17M4.9 7.6l14.2 8.8M19.1 7.6 4.9 16.4"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
        </>
      )}
      {canonical === 'Fight' && (
        <>
          <path
            d="M7.5 10.5V7.8a1.7 1.7 0 0 1 3.4 0v1.9m0 0V6.8a1.7 1.7 0 0 1 3.4 0v2.9m0 0V7.6a1.7 1.7 0 0 1 3.4 0v5.1c0 3.6-2.5 6.8-6.2 6.8-2.7 0-5.1-1.5-5.9-4.1l-1.2-3.4a1.6 1.6 0 0 1 2.9-1.3l.2.5Z"
            fill="currentColor"
          />
          <path
            d="M8 12.6h6.8"
            stroke="var(--pr-surface, #181e29)"
            strokeOpacity="0.5"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </>
      )}
      {canonical === 'Poison' && (
        <>
          <circle cx="12" cy="14" r="5.8" fill="currentColor" />
          <circle cx="7.4" cy="7.2" r="2.4" fill="currentColor" fillOpacity="0.75" />
          <circle cx="16.4" cy="6.1" r="1.8" fill="currentColor" fillOpacity="0.5" />
          <circle cx="10.1" cy="13.5" r="1.1" fill="var(--pr-surface, #181e29)" fillOpacity="0.6" />
          <circle cx="13.9" cy="13.5" r="1.1" fill="var(--pr-surface, #181e29)" fillOpacity="0.6" />
        </>
      )}
      {canonical === 'Ground' && (
        <>
          <path d="M2.8 18.5 8.5 7.2l4.4 6.7 2.8-4.1 5.5 8.7H2.8Z" fill="currentColor" />
          <path
            d="M2.8 18.5h18.4"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      )}
      {canonical === 'Flying' && (
        <>
          <path
            d="M3.2 14.5c3.2-1.8 6.8-6.9 10.6-9.5-1.1 2.7-.8 4.4.8 4.7 2.3.4 4.1-.5 6.2-1.6-1.8 4.6-4.7 8.4-9.5 9.8-3 .9-5.8.1-8.1-1.4v-2Z"
            fill="currentColor"
          />
          <path
            d="M7.5 14.8c2.6-.7 5.2-2.2 7.5-4.3"
            stroke="var(--pr-surface, #181e29)"
            strokeOpacity="0.45"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </>
      )}
      {canonical === 'Psychic' && (
        <>
          <circle cx="12" cy="12" r="8.2" fill="currentColor" fillOpacity="0.22" />
          <path
            d="M12 6.8c2.9 0 5.2 2.3 5.2 5.2s-2.3 5.2-5.2 5.2S6.8 14.9 6.8 12"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
          />
          <circle cx="12" cy="12" r="2.6" fill="currentColor" />
          <circle cx="7.4" cy="7.4" r="1.4" fill="currentColor" />
        </>
      )}
      {canonical === 'Bug' && (
        <>
          <ellipse cx="12" cy="14" rx="5.2" ry="6.2" fill="currentColor" />
          <circle cx="12" cy="6.8" r="2.7" fill="currentColor" />
          <path
            d="M9.6 4.7 7.6 2.8m6.8 1.9 2-1.9M6.8 11.4H4m16 0h-2.8M6.5 15.6H4.2m15.6 0h-2.3"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M12 10.6v8.8"
            stroke="var(--pr-surface, #181e29)"
            strokeOpacity="0.55"
            strokeWidth="1.4"
          />
        </>
      )}
      {canonical === 'Rock' && (
        <>
          <path
            d="M6.2 5.6 13.8 3.6 20 9.6l-2 9.4-9.8 1.4L3.8 13l2.4-7.4Z"
            fill="currentColor"
          />
          <path
            d="M6.2 5.6 12 11.4l8-1.8M12 11.4l-3.8 9"
            stroke="var(--pr-surface, #181e29)"
            strokeOpacity="0.45"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </>
      )}
      {canonical === 'Ghost' && (
        <>
          <path
            d="M12 3.2a6.8 6.8 0 0 0-6.8 6.8v9.4l2.7-2 2.1 2 2-2 2 2 2.1-2 2.7 2V10A6.8 6.8 0 0 0 12 3.2Z"
            fill="currentColor"
          />
          <circle cx="9.6" cy="10.4" r="1.4" fill="var(--pr-surface, #181e29)" fillOpacity="0.72" />
          <circle cx="14.4" cy="10.4" r="1.4" fill="var(--pr-surface, #181e29)" fillOpacity="0.72" />
        </>
      )}
      {canonical === 'Dragon' && (
        <>
          <path
            d="M4.5 17.5C6 11 10.2 5.8 18.8 4.2c-1.1 2.7-1.6 4.7-.5 6.8-3.4-.3-5.7 1.4-6.4 4.1 2.1.4 3.7 1.5 4.9 3.6-4.1 1.2-8.2 1.2-12.3-1.2Z"
            fill="currentColor"
          />
          <circle cx="13.8" cy="8.2" r="1.1" fill="var(--pr-surface, #181e29)" fillOpacity="0.6" />
        </>
      )}
      {canonical === 'Dark' && (
        <path
          d="M16.2 18.8a8.4 8.4 0 1 1-5-15.1 6.7 6.7 0 1 0 5 15.1Z"
          fill="currentColor"
        />
      )}
      {canonical === 'Steel' && (
        <>
          <path
            d="M12 2.8 19.8 7.3v9.4L12 21.2 4.2 16.7V7.3L12 2.8Z"
            fill="currentColor"
          />
          <circle
            cx="12"
            cy="12"
            r="3.8"
            fill="var(--pr-surface, #181e29)"
            fillOpacity="0.62"
          />
        </>
      )}
      {canonical === 'Fairy' && (
        <path
          d="M12 2.4 14.5 9.5 21.6 12l-7.1 2.5L12 21.6l-2.5-7.1L2.4 12l7.1-2.5L12 2.4Z"
          fill="currentColor"
        />
      )}
      {canonical === 'Normal' && (
        <>
          <circle cx="12" cy="12" r="8.4" fill="currentColor" fillOpacity="0.22" />
          <circle cx="12" cy="12" r="8.4" stroke="currentColor" strokeWidth="2.1" />
          <circle cx="12" cy="12" r="3.6" fill="currentColor" />
        </>
      )}
    </svg>
  );
}
