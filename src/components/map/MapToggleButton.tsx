import type { ButtonHTMLAttributes } from 'react';

export interface MapToggleButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  pressed: boolean;
  activeClassName?: string;
  inactiveClassName?: string;
}

export function MapToggleButton({
  pressed,
  className = '',
  activeClassName = '',
  inactiveClassName = '',
  children,
  ...rest
}: MapToggleButtonProps) {
  const stateClasses = pressed ? activeClassName : inactiveClassName;
  const combinedClassName = ['pr-target-min', 'pr-focus-ring', className, stateClasses]
    .filter(Boolean)
    .join(' ');

  return (
    <button
      type="button"
      aria-pressed={pressed}
      className={combinedClassName}
      {...rest}
    >
      {children}
    </button>
  );
}
