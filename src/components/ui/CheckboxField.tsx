import { useId, type InputHTMLAttributes, type ReactNode } from 'react';

export type CheckboxFieldSize = 'sm' | 'md';
export type CheckboxFieldGap = '1.5' | '2';

const INPUT_SIZE_CLASSES: Record<CheckboxFieldSize, string> = {
  sm: 'h-3.5 w-3.5',
  md: 'h-4 w-4',
};

const GAP_CLASSES: Record<CheckboxFieldGap, string> = {
  '1.5': 'gap-1.5',
  '2': 'gap-2',
};

export interface CheckboxFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'children'> {
  /** Label text or custom JSX content rendered alongside the checkbox. */
  children: ReactNode;
  /** When true, renders `inline-flex` instead of `flex`. Defaults to `false`. */
  inline?: boolean;
  /** Spacing between the checkbox input and label content. Defaults to `'2'`. */
  gap?: CheckboxFieldGap;
  /** Visual size of the native checkbox indicator (`sm` = 14px, `md` = 16px). Defaults to `'sm'`. */
  inputSize?: CheckboxFieldSize;
  /** Optional Tailwind accent color utility (e.g. `accent-[var(--pr-accent-emerald)]`, `accent-[var(--pr-accent-gold)]`). */
  accentClassName?: string;
  /** Optional extra CSS classes applied to the native `<input type="checkbox">`. */
  inputClassName?: string;
}

/**
 * Accessible checkbox row primitive conforming to WCAG 2.2 SC 2.5.8 (Target Size Minimum)
 * and Technique C42. Keeps the visual checkbox indicator compact while ensuring the
 * clickable `<label>` row is at least 24px tall (`pr-checkbox-row` + `min-h-6`).
 */
export function CheckboxField({
  children,
  id,
  inline = false,
  gap = '2',
  inputSize = 'sm',
  accentClassName,
  inputClassName,
  className,
  disabled,
  ...inputProps
}: CheckboxFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  const labelClasses = [
    'pr-checkbox-row min-h-6',
    inline ? 'inline-flex' : 'flex',
    disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
    'items-center',
    GAP_CLASSES[gap],
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const checkboxClasses = [
    INPUT_SIZE_CLASSES[inputSize],
    'shrink-0 rounded',
    accentClassName,
    inputClassName,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <label htmlFor={inputId} className={labelClasses}>
      <input
        {...inputProps}
        id={inputId}
        type="checkbox"
        disabled={disabled}
        className={checkboxClasses}
      />
      {children}
    </label>
  );
}
