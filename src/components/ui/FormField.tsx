import { useId, type ReactNode } from 'react';

export type FormFieldBreakpoint = 'sm' | 'md' | 'lg' | 'xl';
export type FormFieldLabelMode = 'visible' | 'sr-only' | 'responsive';

const RESPONSIVE_LABEL_CLASSES: Record<FormFieldBreakpoint, string> = {
  sm: 'sr-only sm:not-sr-only',
  md: 'sr-only md:not-sr-only',
  lg: 'sr-only lg:not-sr-only',
  xl: 'sr-only xl:not-sr-only',
};

export interface FormFieldRenderProps {
  id: string;
}

export interface FormFieldProps<L extends string = string> {
  /** Required non-empty label text associated with the child control via htmlFor/id. */
  label: L extends '' ? never : L;
  /** Render prop receiving the generated (or explicit) control `id`. */
  children: (props: FormFieldRenderProps) => ReactNode;
  /** Optional explicit control ID; defaults to a unique React `useId()`. */
  id?: string;
  /**
   * Label visibility mode:
   * - `'visible'` (default): always visible
   * - `'sr-only'`: visually hidden, always exposed to assistive technology
   * - `'responsive'`: visually hidden below `labelBreakpoint` via `sr-only <bp>:not-sr-only`
   */
  labelMode?: FormFieldLabelMode;
  /** Breakpoint at which the label becomes visible when `labelMode="responsive"`. Defaults to `'sm'`. */
  labelBreakpoint?: FormFieldBreakpoint;
  /** Optional CSS classes for the `<label>` element. */
  labelClassName?: string;
  /** Optional CSS classes for the outer `<div>` wrapper (ignored when `noWrapper` is true). */
  className?: string;
  /** When true, renders `<label>` and control inside a Fragment without an extra wrapper `<div>`. */
  noWrapper?: boolean;
}

export function FormField<L extends string>({
  label,
  children,
  id,
  labelMode = 'visible',
  labelBreakpoint = 'sm',
  labelClassName,
  className,
  noWrapper = false,
}: FormFieldProps<L>) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;

  const visibilityClass =
    labelMode === 'sr-only'
      ? 'sr-only'
      : labelMode === 'responsive'
        ? RESPONSIVE_LABEL_CLASSES[labelBreakpoint]
        : '';

  const resolvedLabelClassName = [visibilityClass, labelClassName]
    .filter(Boolean)
    .join(' ');

  const content = (
    <>
      <label
        htmlFor={fieldId}
        className={resolvedLabelClassName || undefined}
      >
        {label}
      </label>
      {children({ id: fieldId })}
    </>
  );

  if (noWrapper) {
    return content;
  }

  return <div className={className}>{content}</div>;
}
