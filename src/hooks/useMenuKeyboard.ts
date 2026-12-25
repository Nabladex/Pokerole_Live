import {
  useCallback,
  useEffect,
  useRef,
  type FocusEvent,
  type KeyboardEvent,
  type RefObject,
} from 'react';

export type MenuInitialFocusTarget = 'first' | 'last';

export interface UseMenuKeyboardOptions {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
}

export interface UseMenuKeyboardResult {
  containerRef: RefObject<HTMLDivElement | null>;
  triggerRef: RefObject<HTMLButtonElement | null>;
  menuRef: RefObject<HTMLDivElement | null>;
  onTriggerKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  onMenuKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void;
  onContainerBlur: (event: FocusEvent<HTMLDivElement>) => void;
  menuItemTabIndex: -1;
}

/**
 * Resolves the index of the first or last enabled menu item from a list of disabled flags.
 * Returns `null` when all items are disabled or the list is empty.
 */
export function resolveInitialMenuFocusIndex(
  disabledFlags: readonly boolean[],
  target: MenuInitialFocusTarget,
): number | null {
  if (disabledFlags.length === 0) return null;

  if (target === 'first') {
    for (let i = 0; i < disabledFlags.length; i += 1) {
      if (!disabledFlags[i]) return i;
    }
    return null;
  }

  for (let i = disabledFlags.length - 1; i >= 0; i -= 1) {
    if (!disabledFlags[i]) return i;
  }
  return null;
}

/**
 * Pure helper computing the next enabled menuitem index for vertical menu navigation.
 * Supports ArrowDown, ArrowUp, Home, and End with wrap-around, skipping disabled items.
 */
export function resolveNextMenuFocusIndex(
  disabledFlags: readonly boolean[],
  currentIndex: number,
  key: string,
): number | null {
  const count = disabledFlags.length;
  if (count === 0) return null;

  if (key === 'Home') {
    return resolveInitialMenuFocusIndex(disabledFlags, 'first');
  }

  if (key === 'End') {
    return resolveInitialMenuFocusIndex(disabledFlags, 'last');
  }

  if (key === 'ArrowDown' || key === 'ArrowUp') {
    const step = key === 'ArrowDown' ? 1 : -1;
    const startIndex =
      currentIndex >= 0 && currentIndex < count
        ? currentIndex
        : step === 1
          ? -1
          : count;

    for (let offset = 1; offset <= count; offset += 1) {
      const candidate =
        (((startIndex + step * offset) % count) + count) % count;
      if (!disabledFlags[candidate]) {
        return candidate;
      }
    }
    return null;
  }

  return null;
}

function isElementDisabled(el: HTMLElement): boolean {
  if ('disabled' in el && Boolean((el as HTMLButtonElement).disabled)) {
    return true;
  }
  return el.getAttribute('aria-disabled') === 'true';
}

function queryMenuItems(menuEl: HTMLElement | null): HTMLElement[] {
  if (!menuEl) return [];
  return Array.from(menuEl.querySelectorAll<HTMLElement>('[role="menuitem"]'));
}

/**
 * Manages ARIA popup `role="menu"` keyboard navigation, initial focus entry,
 * disabled-item skipping, `Escape` focus restoration, and non-focus-stealing outside dismissal.
 */
export function useMenuKeyboard({
  isOpen,
  onOpen,
  onClose,
}: UseMenuKeyboardOptions): UseMenuKeyboardResult {
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const pendingFocusRef = useRef<MenuInitialFocusTarget>('first');

  const focusItemByTarget = useCallback((target: MenuInitialFocusTarget) => {
    const items = queryMenuItems(menuRef.current);
    const disabledFlags = items.map(isElementDisabled);
    const nextIndex = resolveInitialMenuFocusIndex(disabledFlags, target);
    if (nextIndex !== null) {
      items[nextIndex]?.focus();
    }
  }, []);

  const closeAndRestoreFocus = useCallback(() => {
    onClose();
    triggerRef.current?.focus();
  }, [onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const target = pendingFocusRef.current;
    pendingFocusRef.current = 'first';
    focusItemByTarget(target);
  }, [isOpen, focusItemByTarget]);

  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideMouseDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        onClose();
      }
    };

    const handleDocumentKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        closeAndRestoreFocus();
      }
    };

    document.addEventListener('mousedown', handleOutsideMouseDown);
    document.addEventListener('keydown', handleDocumentKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutsideMouseDown);
      document.removeEventListener('keydown', handleDocumentKeyDown);
    };
  }, [isOpen, onClose, closeAndRestoreFocus]);

  const onTriggerKeyDown = useCallback(
    (event: KeyboardEvent<HTMLButtonElement>) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        if (isOpen) {
          focusItemByTarget('first');
        } else {
          pendingFocusRef.current = 'first';
          onOpen();
        }
        return;
      }

      if (event.key === 'ArrowUp') {
        event.preventDefault();
        if (isOpen) {
          focusItemByTarget('last');
        } else {
          pendingFocusRef.current = 'last';
          onOpen();
        }
        return;
      }

      if (event.key === 'Escape' && isOpen) {
        event.preventDefault();
        closeAndRestoreFocus();
      }
    },
    [isOpen, onOpen, focusItemByTarget, closeAndRestoreFocus],
  );

  const onMenuKeyDown = useCallback(
    (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeAndRestoreFocus();
        return;
      }

      const items = queryMenuItems(menuRef.current);
      if (items.length === 0) return;

      const disabledFlags = items.map(isElementDisabled);
      const activeEl =
        typeof document !== 'undefined'
          ? (document.activeElement as HTMLElement | null)
          : null;
      const currentIndex = activeEl ? items.indexOf(activeEl) : -1;
      const nextIndex = resolveNextMenuFocusIndex(
        disabledFlags,
        currentIndex,
        event.key,
      );

      if (nextIndex === null) return;
      event.preventDefault();
      items[nextIndex]?.focus();
    },
    [closeAndRestoreFocus],
  );

  const onContainerBlur = useCallback(
    (event: FocusEvent<HTMLDivElement>) => {
      if (!isOpen) return;
      const relatedTarget = event.relatedTarget as Node | null;
      if (
        relatedTarget &&
        containerRef.current &&
        !containerRef.current.contains(relatedTarget)
      ) {
        onClose();
      }
    },
    [isOpen, onClose],
  );

  return {
    containerRef,
    triggerRef,
    menuRef,
    onTriggerKeyDown,
    onMenuKeyDown,
    onContainerBlur,
    menuItemTabIndex: -1,
  };
}
