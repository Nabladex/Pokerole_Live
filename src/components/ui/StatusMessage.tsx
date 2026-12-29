import type { CSSProperties, ReactNode } from 'react';

export type StatusMessageVariant =
  | 'error'
  | 'status'
  | 'warning'
  | 'success'
  | 'info';

export type StatusMessageElement = 'p' | 'div' | 'span';

export interface StatusMessageProps {
  /** Severity variant mapped to WCAG 2.2 SC 4.1.3 live-region semantics. Defaults to `'status'`. */
  variant?: StatusMessageVariant;
  /** Wrapper element tag for block or inline layouts. Defaults to `'p'`. */
  as?: StatusMessageElement;
  /** Optional classes applied when a message is rendered. */
  className?: string;
  /** Optional inline styles applied only when a message is rendered. */
  style?: CSSProperties;
  /** Optional classes applied to the live-region content span when `action` is used (or merged with `className` otherwise). */
  contentClassName?: string;
  /** Optional element ID. */
  id?: string;
  /** Announces the entire message on update when `true`. Defaults to `true`. */
  ariaAtomic?: boolean;
  /**
   * Keeps an empty live-region container mounted when `children` is empty so
   * screen readers (NVDA, JAWS, VoiceOver) reliably announce newly injected text.
   * Defaults to `true`.
   */
  keepMounted?: boolean;
  /**
   * Optional interactive control (e.g. a dismiss button) rendered beside the
   * announced text so it stays outside the `aria-atomic="true"` live region.
   */
  action?: ReactNode;
  children?: ReactNode;
}

function hasRenderableContent(children: ReactNode): boolean {
  if (
    children === null ||
    children === undefined ||
    typeof children === 'boolean'
  ) {
    return false;
  }
  if (typeof children === 'string') {
    return children.trim().length > 0;
  }
  if (Array.isArray(children)) {
    return children.some(hasRenderableContent);
  }
  return true;
}

export function StatusMessage({
  variant = 'status',
  as = 'p',
  className,
  style,
  contentClassName,
  id,
  ariaAtomic = true,
  keepMounted = true,
  action,
  children,
}: StatusMessageProps) {
  const hasContent = hasRenderableContent(children);

  if (!hasContent && !keepMounted) {
    return null;
  }

  const role = variant === 'error' ? 'alert' : 'status';
  const ariaLive = variant === 'error' ? 'assertive' : 'polite';
  const Tag = as;

  if (action !== undefined) {
    return (
      <Tag
        id={id}
        className={hasContent ? className : 'sr-only'}
        style={hasContent ? style : undefined}
      >
        <span
          role={role}
          aria-live={ariaLive}
          aria-atomic={ariaAtomic}
          className={hasContent ? contentClassName : undefined}
        >
          {hasContent ? children : null}
        </span>
        {hasContent ? action : null}
      </Tag>
    );
  }

  const mergedClassName = hasContent
    ? [className, contentClassName].filter(Boolean).join(' ') || undefined
    : 'sr-only';

  return (
    <Tag
      id={id}
      role={role}
      aria-live={ariaLive}
      aria-atomic={ariaAtomic}
      className={mergedClassName}
      style={hasContent ? style : undefined}
    >
      {hasContent ? children : null}
    </Tag>
  );
}
