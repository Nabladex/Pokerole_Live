import {
  useEffect,
  useId,
  useRef,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import {
  syncModalDialogOpenState,
  type DocumentLike,
  type FocusableTriggerLike,
} from './useModalDialog';

export interface ConfirmAlertDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  icon?: ReactNode;
  initialFocus?: 'confirm' | 'cancel';
  titleId?: string;
  descriptionId?: string;
  accentTone?: 'gold' | 'crimson';
}

export interface AlertDialogLike {
  open: boolean;
  showModal?: () => void;
  close?: () => void;
  focus?: () => void;
}

export interface FocusableActionLike {
  disabled?: boolean;
  focus: () => void;
}

/**
 * Synchronizes a native `<dialog role="alertdialog">` with the React `open` state
 * via `syncModalDialogOpenState`, capturing/restoring trigger focus on close or unmount
 * and transferring initial focus to the designated action when opened.
 */
export function syncAlertDialogOpenState(
  dialog: AlertDialogLike | null,
  open: boolean,
  primaryTarget: FocusableActionLike | null,
  fallbackTarget?: FocusableActionLike | null,
  triggerRef: { current: FocusableTriggerLike | null } = { current: null },
  hasClosedSessionRef: { current: boolean } = { current: false },
  doc?: DocumentLike | null,
): () => void {
  const cleanup = syncModalDialogOpenState(
    dialog,
    open,
    triggerRef,
    hasClosedSessionRef,
    doc,
  );
  if (dialog && open) {
    if (primaryTarget && !primaryTarget.disabled) {
      primaryTarget.focus();
    } else if (fallbackTarget && !fallbackTarget.disabled) {
      fallbackTarget.focus();
    } else if (typeof dialog.focus === 'function') {
      dialog.focus();
    }
  }
  return cleanup;
}

/**
 * Handles native `<dialog>` `onCancel` (e.g. Escape key) for a nested `alertdialog`:
 * prevents default dismissal and stops React synthetic event propagation so any parent
 * `<dialog>` stays open, then delegates to `onCancel` unless `busy`.
 */
export function handleAlertDialogCancelEvent(
  event: Pick<SyntheticEvent, 'preventDefault' | 'stopPropagation'>,
  busy: boolean,
  onCancel: () => void,
): void {
  event.preventDefault();
  event.stopPropagation();
  if (!busy) {
    onCancel();
  }
}

/**
 * Reusable modal `<dialog role="alertdialog">` primitive opened via `showModal()`
 * with `aria-labelledby`, `aria-describedby`, initial focus transfer, and event
 * isolation for safe nesting inside parent `<dialog>` elements.
 */
export function ConfirmAlertDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  busy = false,
  icon,
  initialFocus = 'confirm',
  titleId,
  descriptionId,
  accentTone = 'gold',
}: ConfirmAlertDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<FocusableTriggerLike | null>(null);
  const hasClosedSessionRef = useRef(false);
  const initialFocusRef = useRef(initialFocus);
  const generatedTitleId = useId();
  const generatedDescriptionId = useId();

  const resolvedTitleId = titleId ?? generatedTitleId;
  const resolvedDescriptionId = descriptionId ?? generatedDescriptionId;

  useEffect(() => {
    initialFocusRef.current = initialFocus;
  }, [initialFocus]);

  useEffect(() => {
    const primaryTarget =
      initialFocusRef.current === 'cancel'
        ? cancelButtonRef.current
        : confirmButtonRef.current;
    const fallbackTarget =
      initialFocusRef.current === 'cancel'
        ? confirmButtonRef.current
        : cancelButtonRef.current;

    return syncAlertDialogOpenState(
      dialogRef.current,
      open,
      primaryTarget,
      fallbackTarget,
      triggerRef,
      hasClosedSessionRef,
    );
  }, [open]);

  const accentVar =
    accentTone === 'crimson'
      ? 'var(--pr-accent-crimson)'
      : 'var(--pr-accent-gold)';
  const onAccentVar =
    accentTone === 'crimson'
      ? 'var(--pr-on-crimson)'
      : 'var(--pr-on-gold)';

  return (
    <dialog
      ref={dialogRef}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={resolvedTitleId}
      aria-describedby={resolvedDescriptionId}
      onCancel={(e) => {
        handleAlertDialogCancelEvent(e, busy, onCancel);
      }}
      onClose={(e) => {
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
      }}
      className="pr-dialog m-auto w-[min(92vw,28rem)] overflow-hidden p-0"
    >
      <div
        className="space-y-4 p-4 text-sm text-[var(--pr-text)] sm:p-5"
        style={{
          borderTop: `3px solid ${accentVar}`,
          backgroundColor: `color-mix(in oklab, ${accentVar} 10%, var(--pr-surface))`,
        }}
      >
        <div className="flex items-start gap-2.5">
          {icon ?? (
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0"
              style={{ color: accentVar }}
              aria-hidden="true"
            />
          )}
          <div className="space-y-1.5">
            <h3
              id={resolvedTitleId}
              className="font-display text-sm font-bold text-[var(--pr-text)]"
            >
              {title}
            </h3>
            <div
              id={resolvedDescriptionId}
              className="text-xs leading-relaxed text-[var(--pr-text-muted)]"
            >
              {description}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            ref={confirmButtonRef}
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-[var(--pr-radius-btn)] px-3.5 text-xs font-extrabold transition-opacity hover:opacity-90 disabled:opacity-50"
            style={{
              backgroundColor: accentVar,
              color: onAccentVar,
            }}
          >
            {busy && (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            )}
            <span>{confirmLabel}</span>
          </button>
          <button
            ref={cancelButtonRef}
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="pr-btn-secondary min-h-9 px-3.5 text-xs"
          >
            {cancelLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
