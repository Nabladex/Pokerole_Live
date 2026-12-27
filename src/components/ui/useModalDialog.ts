import {
  useCallback,
  useEffect,
  useRef,
  type RefObject,
  type SyntheticEvent,
} from 'react';

export interface ModalDialogLike {
  open: boolean;
  showModal?: () => void;
  close?: () => void;
}

export interface FocusableTriggerLike {
  isConnected: boolean;
  focus: (options?: FocusOptions) => void;
  closest?: (selector: string) => unknown;
}

export interface DocumentLike {
  activeElement: unknown;
  body?: unknown;
  documentElement?: unknown;
}

export interface UseModalDialogOptions {
  open: boolean;
  onClose: () => void;
  busy?: boolean;
}

export interface UseModalDialogResult {
  dialogRef: RefObject<HTMLDialogElement | null>;
  requestClose: () => void;
  handleCancel: (event: SyntheticEvent<HTMLDialogElement>) => void;
  handleClose: (event: SyntheticEvent<HTMLDialogElement>) => void;
}

function isFocusableTrigger(value: unknown): value is FocusableTriggerLike {
  if (!value || typeof value !== 'object') return false;
  if (typeof HTMLElement !== 'undefined') {
    return value instanceof HTMLElement;
  }
  const candidate = value as Partial<FocusableTriggerLike>;
  return (
    typeof candidate.focus === 'function' &&
    typeof candidate.isConnected === 'boolean'
  );
}

/**
 * Captures `document.activeElement` immediately before opening a modal `<dialog>`,
 * returning `null` in non-DOM environments or when focus is on `<body>` / `<html>`.
 */
export function captureActiveTriggerElement(
  doc: DocumentLike | null | undefined = typeof document !== 'undefined'
    ? document
    : null,
): FocusableTriggerLike | null {
  if (!doc) return null;
  const active = doc.activeElement;
  if (!active || active === doc.body || active === doc.documentElement) {
    return null;
  }
  return isFocusableTrigger(active) ? active : null;
}

/**
 * Restores focus to the captured trigger element when it is still connected to the DOM
 * and focus has not moved inside another active open `<dialog>` (such as a nested alertdialog).
 */
export function restoreTriggerFocus(
  trigger: FocusableTriggerLike | null,
  closingDialog?: ModalDialogLike | null,
  doc: DocumentLike | null | undefined = typeof document !== 'undefined'
    ? document
    : null,
): boolean {
  if (!trigger || !trigger.isConnected) return false;

  const active = doc?.activeElement;
  if (
    active &&
    typeof active === 'object' &&
    'closest' in active &&
    typeof (active as FocusableTriggerLike).closest === 'function'
  ) {
    const activeDialog = (active as FocusableTriggerLike).closest?.('dialog[open]');
    if (activeDialog && activeDialog !== closingDialog) {
      return false;
    }
  }

  trigger.focus();
  return true;
}

/**
 * Handles native `<dialog>` `onCancel` (Escape key) for standard modal dialogs:
 * allows native dismissal by default and only calls `preventDefault()` while `busy` is true.
 * Ignores events bubbled from nested `<dialog>` elements (`target !== currentTarget`).
 */
export function handleModalDialogCancelEvent(
  event: Pick<SyntheticEvent, 'preventDefault'> & {
    target?: unknown;
    currentTarget?: unknown;
  },
  busy: boolean,
): void {
  if (
    event.target !== undefined &&
    event.currentTarget !== undefined &&
    event.target !== event.currentTarget
  ) {
    return;
  }
  if (busy) {
    event.preventDefault();
  }
}

/**
 * Synchronizes a native modal `<dialog>` with React `open` state, capturing the opening
 * trigger element before `showModal()`, calling `dialog.close()` before close/unmount,
 * allowing native Escape dismissal unless `busy`, and restoring focus to connected triggers.
 */
export function syncModalDialogOpenState(
  dialog: ModalDialogLike | null,
  open: boolean,
  triggerRef: { current: FocusableTriggerLike | null },
  hasClosedSessionRef: { current: boolean },
  doc?: DocumentLike | null,
): () => void {
  if (!dialog) return () => {};

  if (open) {
    if (!dialog.open) {
      triggerRef.current = captureActiveTriggerElement(doc);
      hasClosedSessionRef.current = false;
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    }
  } else if (dialog.open) {
    hasClosedSessionRef.current = true;
    if (typeof dialog.close === 'function') {
      dialog.close();
    }
    restoreTriggerFocus(triggerRef.current, dialog, doc);
    triggerRef.current = null;
  }

  return () => {
    if (dialog.open) {
      hasClosedSessionRef.current = true;
      if (typeof dialog.close === 'function') {
        dialog.close();
      }
      restoreTriggerFocus(triggerRef.current, dialog, doc);
      triggerRef.current = null;
    }
  };
}

/**
 * Imperatively closes an open modal `<dialog>` (close button or backdrop click),
 * restores focus to the captured trigger, and invokes `onClose` unless `busy`.
 */
export function requestModalDialogClose(
  dialog: ModalDialogLike | null,
  busy: boolean,
  triggerRef: { current: FocusableTriggerLike | null },
  hasClosedSessionRef: { current: boolean },
  onClose: () => void,
  doc?: DocumentLike | null,
): void {
  if (busy) return;
  hasClosedSessionRef.current = true;
  if (dialog?.open && typeof dialog.close === 'function') {
    dialog.close();
  }
  restoreTriggerFocus(triggerRef.current, dialog, doc);
  triggerRef.current = null;
  onClose();
}

/**
 * Handles the native `<dialog>` `onClose` event (e.g. after native Escape dismissal),
 * restoring focus and notifying `onClose` once per open session while ignoring bubbled
 * close events from nested dialogs and stale queued `close` events while `dialog.open` is true.
 */
export function handleModalDialogCloseEvent(
  event: { target?: unknown; currentTarget?: unknown },
  dialog: ModalDialogLike | null,
  triggerRef: { current: FocusableTriggerLike | null },
  hasClosedSessionRef: { current: boolean },
  onClose: () => void,
  doc?: DocumentLike | null,
): void {
  if (
    event.target !== undefined &&
    event.currentTarget !== undefined &&
    event.target !== event.currentTarget
  ) {
    return;
  }
  if (dialog?.open) {
    return;
  }
  if (hasClosedSessionRef.current) {
    return;
  }
  hasClosedSessionRef.current = true;
  restoreTriggerFocus(triggerRef.current, dialog, doc);
  triggerRef.current = null;
  onClose();
}

/**
 * Shared modal `<dialog>` lifecycle hook providing WCAG 2.2 SC 2.4.3 focus restoration,
 * native Escape dismissal (blocked only when `busy` is true), safe `dialog.close()`
 * before conditional unmount, and nested `<dialog>` isolation.
 */
export function useModalDialog({
  open,
  onClose,
  busy = false,
}: UseModalDialogOptions): UseModalDialogResult {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<FocusableTriggerLike | null>(null);
  const hasClosedSessionRef = useRef(false);
  const onCloseRef = useRef(onClose);
  const busyRef = useRef(busy);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);

  useEffect(() => {
    return syncModalDialogOpenState(
      dialogRef.current,
      open,
      triggerRef,
      hasClosedSessionRef,
    );
  }, [open]);

  const requestClose = useCallback(() => {
    requestModalDialogClose(
      dialogRef.current,
      busyRef.current,
      triggerRef,
      hasClosedSessionRef,
      () => onCloseRef.current(),
    );
  }, []);

  const handleCancel = useCallback((event: SyntheticEvent<HTMLDialogElement>) => {
    handleModalDialogCancelEvent(event, busyRef.current);
  }, []);

  const handleClose = useCallback((event: SyntheticEvent<HTMLDialogElement>) => {
    handleModalDialogCloseEvent(
      event,
      dialogRef.current,
      triggerRef,
      hasClosedSessionRef,
      () => onCloseRef.current(),
    );
  }, []);

  return {
    dialogRef,
    requestClose,
    handleCancel,
    handleClose,
  };
}
