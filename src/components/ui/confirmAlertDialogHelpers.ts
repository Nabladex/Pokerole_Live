import type { SyntheticEvent } from 'react';
import {
  syncModalDialogOpenState,
  type DocumentLike,
  type FocusableTriggerLike,
} from './useModalDialog';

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
