import type { ReactNode } from 'react';
import type { IconBaseProps } from './iconTypes';

export interface StatDotsProps {
  value: number;
  max: number;
  bonus?: number;
  penalty?: number;
  totalSlots?: number;
  size?: 'xs' | 'sm' | 'md';
  accentClassName?: string;
  interactive?: boolean;
  onSelect?: (nextValue: number) => void;
  ariaLabel?: string;
}

const DOT_SIZE_CLASSES: Record<NonNullable<StatDotsProps['size']>, string> = {
  xs: 'h-2 w-2',
  sm: 'h-2.5 w-2.5',
  md: 'h-3 w-3',
};

/**
 * Pallini statistiche fedeli alla scheda ufficiale Corebook 3.0 (pag. 24, 650, 651).
 * Distingue a colpo d'occhio: punti pieni, slot vuoti fino al limite, bonus oltre limite e malus.
 */
export function StatDots({
  value,
  max,
  bonus = 0,
  penalty = 0,
  totalSlots,
  size = 'sm',
  accentClassName,
  interactive = false,
  onSelect,
  ariaLabel,
}: StatDotsProps) {
  const safeMax = Math.max(0, max);
  const safeValue = Math.max(0, value);
  const safeBonus = Math.max(0, bonus);
  const safePenalty = Math.max(0, penalty);
  const effectiveSlots = Math.max(totalSlots ?? safeMax, safeMax, safeValue + safeBonus);
  const dotClass = DOT_SIZE_CLASSES[size];

  const slots = Array.from({ length: effectiveSlots }, (_, idx) => {
    const slotNum = idx + 1;
    const isWithinLimit = slotNum <= safeMax;
    const isFilledBase = slotNum <= safeValue;
    const isBonus = !isFilledBase && slotNum <= safeValue + safeBonus;
    const isPenalized =
      safePenalty > 0 && isFilledBase && slotNum > Math.max(0, safeValue - safePenalty);

    let bg = 'var(--pr-dot-empty)';
    let border = 'var(--pr-dot-limit)';
    const isBeyondLimitEmpty = !isWithinLimit && !isFilledBase && !isBonus;

    if (isPenalized) {
      bg = 'var(--pr-dot-penalty)';
      border = 'var(--pr-dot-penalty)';
    } else if (isBonus) {
      bg = 'var(--pr-dot-bonus)';
      border = 'var(--pr-dot-bonus)';
    } else if (isFilledBase) {
      bg = accentClassName ? 'currentColor' : 'var(--pr-dot-filled)';
      border = bg;
    }

    if (interactive && onSelect) {
      return (
        <button
          key={slotNum}
          type="button"
          onClick={() => onSelect(slotNum === safeValue ? Math.max(0, slotNum - 1) : slotNum)}
          aria-label={ariaLabel ? `${ariaLabel}: ${slotNum}` : `Imposta valore a ${slotNum}`}
          className="group inline-flex min-h-6 min-w-6 shrink-0 items-center justify-center rounded-full"
        >
          <span
            aria-hidden="true"
            className={`inline-block shrink-0 rounded-full border-[1.5px] transition-transform group-hover:scale-110 ${
              isBeyondLimitEmpty ? 'border-dashed' : ''
            } ${dotClass} ${accentClassName ?? ''}`}
            style={{
              backgroundColor: bg,
              borderColor: border,
            }}
          />
        </button>
      );
    }

    return (
      <span
        key={slotNum}
        aria-hidden="true"
        className={`inline-block shrink-0 rounded-full border-[1.5px] ${
          isBeyondLimitEmpty ? 'border-dashed' : ''
        } ${dotClass} ${accentClassName ?? ''}`}
        style={{
          backgroundColor: bg,
          borderColor: border,
        }}
      />
    );
  });

  const isInteractive = Boolean(interactive && onSelect);

  return (
    <span
      className={`inline-flex flex-wrap items-center ${isInteractive ? 'gap-0' : 'gap-1'}`}
      role={interactive ? 'group' : 'img'}
      aria-label={
        ariaLabel ??
        `Valore ${safeValue} su limite ${safeMax}${safeBonus > 0 ? `, bonus +${safeBonus}` : ''}${safePenalty > 0 ? `, malus -${safePenalty}` : ''}`
      }
    >
      {slots}
    </span>
  );
}

export interface ValueDotTrackProps {
  value: number;
  max: number;
  /** Optional total number of dot slots to render (defaults to max). */
  totalSlots?: number;
  /** Accessible label announced to assistive technology (defaults to `${value} su ${max}`). */
  ariaLabel?: string;
  /** Visual surface preset matching dark bars, light cards, or violet Willpower pips. */
  tone?: 'dark' | 'light' | 'violet';
  /** Optional decorative leading icon rendered inside the indicator. */
  leadingIcon?: ReactNode;
  /** Tailwind gap utility between individual dot pips. */
  dotsGapClassName?: string;
  className?: string;
}

/**
 * Shared accessible dot-track indicator exposing its numeric value via role="img" + aria-label
 * while marking all decorative pips aria-hidden="true" (WCAG 2.2 SC 4.1.2 & SC 1.1.1).
 */
export function ValueDotTrack({
  value,
  max,
  totalSlots,
  ariaLabel,
  tone = 'light',
  leadingIcon,
  dotsGapClassName = 'gap-1',
  className,
}: ValueDotTrackProps) {
  const safeMax = Math.max(0, max);
  const safeValue = Math.max(0, value);
  const total = Math.max(safeMax, totalSlots ?? safeMax, safeValue);

  return (
    <span
      role="img"
      aria-label={ariaLabel ?? `${safeValue} su ${safeMax}`}
      className={`inline-flex shrink-0 items-center gap-1${className ? ` ${className}` : ''}`}
    >
      {leadingIcon}
      <span aria-hidden="true" className={`inline-flex items-center ${dotsGapClassName}`}>
        {Array.from({ length: total }, (_, idx) => {
          const n = idx + 1;
          const filled = n <= safeValue;
          const withinCap = n <= safeMax;

          if (tone === 'violet') {
            return (
              <span
                key={n}
                className="h-2.5 w-2.5 rounded-full border"
                style={{
                  backgroundColor: filled
                    ? 'var(--pr-accent-violet)'
                    : 'var(--pr-dot-empty)',
                  borderColor: filled
                    ? 'var(--pr-accent-violet)'
                    : 'var(--pr-border-strong)',
                }}
              />
            );
          }

          const darkBg = tone === 'dark';
          return (
            <span
              key={n}
              className={`inline-block h-2.5 w-2.5 rounded-full border ${
                filled
                  ? darkBg
                    ? 'border-white bg-white'
                    : 'border-[#232323] bg-[#232323]'
                  : withinCap
                    ? darkBg
                      ? 'border-white/65 bg-black/25'
                      : 'border-[var(--pr-border-strong)] bg-transparent'
                    : darkBg
                      ? 'border-white/20 bg-black/20 opacity-45'
                      : 'border-[var(--pr-border)] bg-transparent opacity-40'
              }`}
            />
          );
        })}
      </span>
    </span>
  );
}

export const FINITE_PULSE_CLASS = 'pr-pulse-once';

export interface StatusDotIndicatorProps {
  /**
   * Optional accessible status text exposed via sr-only inside interactive controls
   * (e.g. tab buttons) when adjacent visible text does not already convey status.
   */
  label?: string;
  dotClassName: string;
  title?: string;
  /**
   * When true, applies a finite pulse animation (`pr-pulse-once`, < 5s) under
   * `prefers-reduced-motion: no-preference`, settling to a static high-contrast ring.
   * Defaults to `false` (static high-contrast indicator).
   */
  pulse?: boolean;
}

/**
 * Accessible live status dot intended for use inside interactive buttons/tabs and status badges.
 * Renders a high-contrast static ring by default or a finite pulse (< 5s, WCAG 2.2 SC 2.2.2 G11/G152)
 * that stops all motion under `prefers-reduced-motion: reduce` (Technique C39).
 * Uses aria-hidden="true" on the visual dot + optional sr-only text instead of nested role="img"
 * so screen readers compute the parent control's accessible name reliably.
 */
export function StatusDotIndicator({
  label,
  dotClassName,
  title,
  pulse = false,
}: StatusDotIndicatorProps) {
  const classes = pulse ? `${dotClassName} ${FINITE_PULSE_CLASS}` : dotClassName;
  return (
    <>
      <span aria-hidden="true" title={title ?? label} className={classes} />
      {label ? <span className="sr-only"> ({label})</span> : null}
    </>
  );
}

export interface AccessibleIconBadgeProps {
  /** Full accessible label exposed to screen readers even when visibleText is hidden on mobile. */
  label: string;
  /** Decorative icon or emoji rendered with aria-hidden="true". */
  icon: ReactNode;
  className?: string;
  title?: string;
  /** Optional visible text (e.g. responsive `hidden sm:inline`), hidden from AT since `label` is exposed via sr-only. */
  visibleText?: ReactNode;
  visibleTextClassName?: string;
  role?: 'status';
}

/**
 * Shared accessible icon/emoji badge pairing a decorative visual icon (aria-hidden="true")
 * with sr-only text (and optional responsive visible text) without prohibited aria-label on unroled spans/divs.
 */
export function AccessibleIconBadge({
  label,
  icon,
  className,
  title,
  visibleText,
  visibleTextClassName,
  role,
}: AccessibleIconBadgeProps) {
  return (
    <span role={role} title={title} className={className}>
      <span aria-hidden="true" className="inline-flex shrink-0 items-center">
        {icon}
      </span>
      <span className="sr-only">{label}</span>
      {visibleText !== undefined && (
        <span aria-hidden="true" className={visibleTextClassName}>
          {visibleText}
        </span>
      )}
    </span>
  );
}

export function D6SuccessIcon({ size = 16, className, title }: IconBaseProps) {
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
      <rect
        x="3"
        y="3"
        width="18"
        height="18"
        rx="4"
        fill="currentColor"
        fillOpacity="0.18"
        stroke="currentColor"
        strokeWidth="1.9"
      />
      <circle cx="8.2" cy="7.6" r="1.5" fill="currentColor" />
      <circle cx="15.8" cy="7.6" r="1.5" fill="currentColor" />
      <circle cx="8.2" cy="12" r="1.5" fill="currentColor" />
      <circle cx="15.8" cy="12" r="1.5" fill="currentColor" />
      <circle cx="8.2" cy="16.4" r="1.5" fill="currentColor" />
      <circle cx="15.8" cy="16.4" r="1.5" fill="currentColor" />
    </svg>
  );
}

export function PokeballIcon({ size = 18, className, title }: IconBaseProps) {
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
      <circle cx="12" cy="12" r="9.4" fill="currentColor" fillOpacity="0.15" stroke="currentColor" strokeWidth="1.9" />
      <path d="M2.8 12a9.2 9.2 0 0 1 18.4 0H2.8Z" fill="currentColor" />
      <rect x="2.6" y="11" width="18.8" height="2" fill="var(--pr-surface, #181e29)" />
      <circle cx="12" cy="12" r="3.4" fill="var(--pr-surface, #181e29)" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="1.3" fill="currentColor" />
    </svg>
  );
}

export function HpHeartIcon({ size = 16, className, title }: IconBaseProps) {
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
      <path
        d="M12 20.5S4 15.2 4 9.2a4.5 4.5 0 0 1 8-2.8 4.5 4.5 0 0 1 8 2.8c0 6-8 11.3-8 11.3Z"
        fill="currentColor"
      />
      <path
        d="M7.6 8.8a2.1 2.1 0 0 1 2-1.6"
        stroke="var(--pr-surface, #181e29)"
        strokeOpacity="0.52"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function WillShieldIcon({ size = 16, className, title }: IconBaseProps) {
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
      <path
        d="M12 2.4 19.6 5.8v6.2c0 4.6-3.2 8-7.6 9.5-4.4-1.5-7.6-4.9-7.6-9.5V5.8L12 2.4Z"
        fill="currentColor"
        fillOpacity="0.22"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path
        d="M12 7.2 13.7 10.7l3.8.5-2.8 2.7.7 3.8L12 15.9l-3.4 1.8.7-3.8-2.8-2.7 3.8-.5L12 7.2Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function GymBadgeIcon({ size = 16, className, title }: IconBaseProps) {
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
      <path
        d="M12 2.4 19.8 7v10L12 21.6 4.2 17V7L12 2.4Z"
        fill="currentColor"
        fillOpacity="0.2"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path
        d="M12 6 16.4 12 12 18 7.6 12 12 6Z"
        fill="currentColor"
      />
    </svg>
  );
}

export function ContestRibbonIcon({ size = 16, className, title }: IconBaseProps) {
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
      <path
        d="M8.5 14.5 6.8 21.6l5.2-2.7 5.2 2.7-1.7-7.1"
        fill="currentColor"
        fillOpacity="0.72"
      />
      <circle cx="12" cy="9.2" r="6.1" fill="currentColor" stroke="var(--pr-surface, #181e29)" strokeWidth="1.2" />
      <circle cx="12" cy="9.2" r="2.7" fill="var(--pr-surface, #181e29)" fillOpacity="0.65" />
    </svg>
  );
}
