import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type IconButtonBreakpoint = 'sm' | 'md' | 'lg' | 'xl';
export type IconButtonLabelMode = 'icon-only' | 'responsive' | 'visible';

const RESPONSIVE_LABEL_CLASSES: Record<IconButtonBreakpoint, string> = {
  sm: 'sr-only sm:not-sr-only',
  md: 'sr-only md:not-sr-only',
  lg: 'sr-only lg:not-sr-only',
  xl: 'sr-only xl:not-sr-only',
};

export interface IconButtonProps<L extends string = string>
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** Required non-empty accessible label for the button. */
  label: L extends '' ? never : L;
  /** Decorative icon rendered inside an `aria-hidden="true"` wrapper. */
  icon: ReactNode;
  /**
   * Controls how `label` is exposed to assistive technology and sighted users:
   * - `'icon-only'` (default): permanently icon-only button; exposes `label` via `aria-label` with no visible text span.
   * - `'responsive'`: visually hidden below `labelBreakpoint` via `sr-only <bp>:not-sr-only` (no `aria-label`).
   * - `'visible'`: always visible inline text next to the icon (no `aria-label`).
   */
  labelMode?: IconButtonLabelMode;
  /** Breakpoint at which the label becomes visible when `labelMode="responsive"`. Defaults to `'sm'`. */
  labelBreakpoint?: IconButtonBreakpoint;
  /** Optional extra CSS classes for the label `<span>` in `'responsive'` or `'visible'` modes. */
  labelClassName?: string;
}

export function IconButton<L extends string>({
  label,
  icon,
  labelMode = 'icon-only',
  labelBreakpoint = 'sm',
  labelClassName,
  type = 'button',
  children,
  className,
  ...rest
}: IconButtonProps<L>) {
  const isIconOnly = labelMode === 'icon-only';
  const resolvedLabelClassName =
    labelMode === 'responsive'
      ? [RESPONSIVE_LABEL_CLASSES[labelBreakpoint], labelClassName]
          .filter(Boolean)
          .join(' ')
      : labelClassName;

  return (
    <button
      type={type}
      aria-label={isIconOnly ? label : undefined}
      className={className ? `pr-target-min ${className}` : 'pr-target-min'}
      {...rest}
    >
      <span aria-hidden="true" className="inline-flex shrink-0 items-center">
        {icon}
      </span>
      {!isIconOnly && (
        <span className={resolvedLabelClassName || undefined}>{label}</span>
      )}
      {!isIconOnly && children}
    </button>
  );
}
