import type { ButtonHTMLAttributes } from 'react';

export interface MapToggleButtonProps
  extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  pressed: boolean;
  activeClassName?: string;
  inactiveClassName?: string;
}

const FOCUS_VISIBLE_CLASSES =
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#38B6C9]';

export function MapToggleButton({
  pressed,
  className = '',
  activeClassName = '',
  inactiveClassName = '',
  children,
  ...rest
}: MapToggleButtonProps) {
  const stateClasses = pressed ? activeClassName : inactiveClassName;
  const combinedClassName = ['pr-target-min', FOCUS_VISIBLE_CLASSES, className, stateClasses]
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
