import type { FocusEvent, KeyboardEvent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  resolveInitialMenuFocusIndex,
  resolveNextMenuFocusIndex,
  useMenuKeyboard,
  type UseMenuKeyboardResult,
} from './useMenuKeyboard';

interface MockMenuItem {
  disabled: boolean;
  ariaDisabled?: string | null;
  focus: ReturnType<typeof vi.fn>;
  getAttribute: (name: string) => string | null;
}

function makeMockMenuItem(options: {
  disabled?: boolean;
  ariaDisabled?: string | null;
} = {}): MockMenuItem {
  return {
    disabled: Boolean(options.disabled),
    ariaDisabled: options.ariaDisabled ?? null,
    focus: vi.fn(),
    getAttribute: (name: string) =>
      name === 'aria-disabled' ? (options.ariaDisabled ?? null) : null,
  };
}

function captureMenuKeyboard(options: {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
}): UseMenuKeyboardResult {
  let captured: UseMenuKeyboardResult | null = null;
  function Harness() {
    captured = useMenuKeyboard(options);
    return <div />;
  }
  renderToStaticMarkup(<Harness />);
  if (!captured) {
    throw new Error('useMenuKeyboard did not capture result');
  }
  return captured;
}

function createKeyEvent<T extends HTMLElement>(key: string) {
  const preventDefault = vi.fn();
  const stopPropagation = vi.fn();
  const event = {
    key,
    preventDefault,
    stopPropagation,
  } as unknown as KeyboardEvent<T>;
  return { event, preventDefault, stopPropagation };
}

describe('useMenuKeyboard', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('resolves initial focus index for first and last enabled items', () => {
    expect(resolveInitialMenuFocusIndex([false, false, false], 'first')).toBe(0);
    expect(resolveInitialMenuFocusIndex([false, false, false], 'last')).toBe(2);

    // First item disabled
    expect(resolveInitialMenuFocusIndex([true, false, false], 'first')).toBe(1);
    // Last item disabled (e.g. Reset Sessione when resetBusy)
    expect(resolveInitialMenuFocusIndex([false, false, true], 'last')).toBe(1);
    // Middle and last disabled (e.g. Importa JSON in Live + Reset busy)
    expect(resolveInitialMenuFocusIndex([false, true, true], 'last')).toBe(0);
    // All disabled or empty
    expect(resolveInitialMenuFocusIndex([true, true, true], 'first')).toBeNull();
    expect(resolveInitialMenuFocusIndex([], 'first')).toBeNull();
  });

  it('navigates ArrowDown, ArrowUp, Home, and End with wrap-around while skipping disabled items', () => {
    // All enabled: [Esporta, Importa, Reset]
    const allEnabled = [false, false, false];
    expect(resolveNextMenuFocusIndex(allEnabled, 0, 'ArrowDown')).toBe(1);
    expect(resolveNextMenuFocusIndex(allEnabled, 2, 'ArrowDown')).toBe(0);
    expect(resolveNextMenuFocusIndex(allEnabled, 0, 'ArrowUp')).toBe(2);
    expect(resolveNextMenuFocusIndex(allEnabled, 2, 'ArrowUp')).toBe(1);
    expect(resolveNextMenuFocusIndex(allEnabled, 2, 'Home')).toBe(0);
    expect(resolveNextMenuFocusIndex(allEnabled, 0, 'End')).toBe(2);

    // Importa JSON disabled when isRoomLive = true: [false, true, false]
    const liveRoomFlags = [false, true, false];
    expect(resolveNextMenuFocusIndex(liveRoomFlags, 0, 'ArrowDown')).toBe(2);
    expect(resolveNextMenuFocusIndex(liveRoomFlags, 2, 'ArrowDown')).toBe(0);
    expect(resolveNextMenuFocusIndex(liveRoomFlags, 2, 'ArrowUp')).toBe(0);
    expect(resolveNextMenuFocusIndex(liveRoomFlags, 0, 'ArrowUp')).toBe(2);

    // Reset Sessione disabled when resetBusy = true: [false, false, true]
    const resetBusyFlags = [false, false, true];
    expect(resolveNextMenuFocusIndex(resetBusyFlags, 1, 'ArrowDown')).toBe(0);
    expect(resolveNextMenuFocusIndex(resetBusyFlags, 0, 'ArrowUp')).toBe(1);
    expect(resolveNextMenuFocusIndex(resetBusyFlags, 0, 'End')).toBe(1);

    // Both Importa & Reset disabled: [false, true, true]
    const onlyFirstEnabled = [false, true, true];
    expect(resolveNextMenuFocusIndex(onlyFirstEnabled, 0, 'ArrowDown')).toBe(0);
    expect(resolveNextMenuFocusIndex(onlyFirstEnabled, 0, 'ArrowUp')).toBe(0);

    // Unknown active index falls back cleanly
    expect(resolveNextMenuFocusIndex(allEnabled, -1, 'ArrowDown')).toBe(0);
    expect(resolveNextMenuFocusIndex(allEnabled, -1, 'ArrowUp')).toBe(2);

    // Non-navigation keys return null
    expect(resolveNextMenuFocusIndex(allEnabled, 0, 'Tab')).toBeNull();
    expect(resolveNextMenuFocusIndex(allEnabled, 0, 'Escape')).toBeNull();
    expect(resolveNextMenuFocusIndex(allEnabled, 0, 'Enter')).toBeNull();
  });

  it('opens menu on trigger ArrowDown/ArrowUp and exposes menuItemTabIndex = -1', () => {
    const onOpen = vi.fn();
    const onClose = vi.fn();
    const menu = captureMenuKeyboard({ isOpen: false, onOpen, onClose });

    expect(menu.menuItemTabIndex).toBe(-1);

    const downEv = createKeyEvent<HTMLButtonElement>('ArrowDown');
    menu.onTriggerKeyDown(downEv.event);
    expect(downEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(1);

    const upEv = createKeyEvent<HTMLButtonElement>('ArrowUp');
    menu.onTriggerKeyDown(upEv.event);
    expect(upEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(2);
  });

  it('moves focus between enabled menuitems, restores focus to trigger on Escape, and leaves Tab unblocked', () => {
    const onOpen = vi.fn();
    const onClose = vi.fn();
    const menu = captureMenuKeyboard({ isOpen: true, onOpen, onClose });

    const exportBtn = makeMockMenuItem();
    const importBtn = makeMockMenuItem({ disabled: true });
    const resetBtn = makeMockMenuItem();
    const triggerFocus = vi.fn();

    menu.triggerRef.current = {
      focus: triggerFocus,
    } as unknown as HTMLButtonElement;

    menu.menuRef.current = {
      querySelectorAll: () => [exportBtn, importBtn, resetBtn],
    } as unknown as HTMLDivElement;

    // Simulate activeElement on exportBtn (index 0); ArrowDown skips disabled importBtn -> resetBtn
    vi.stubGlobal('document', { activeElement: exportBtn });
    const downEv = createKeyEvent<HTMLDivElement>('ArrowDown');
    menu.onMenuKeyDown(downEv.event);
    expect(downEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(resetBtn.focus).toHaveBeenCalledTimes(1);
    expect(importBtn.focus).not.toHaveBeenCalled();

    // Simulate activeElement on resetBtn (index 2); ArrowDown wraps -> exportBtn
    vi.stubGlobal('document', { activeElement: resetBtn });
    const wrapEv = createKeyEvent<HTMLDivElement>('ArrowDown');
    menu.onMenuKeyDown(wrapEv.event);
    expect(exportBtn.focus).toHaveBeenCalledTimes(1);

    // Home / End
    const endEv = createKeyEvent<HTMLDivElement>('End');
    menu.onMenuKeyDown(endEv.event);
    expect(resetBtn.focus).toHaveBeenCalledTimes(2);

    const homeEv = createKeyEvent<HTMLDivElement>('Home');
    menu.onMenuKeyDown(homeEv.event);
    expect(exportBtn.focus).toHaveBeenCalledTimes(2);

    // Tab must not preventDefault
    const tabEv = createKeyEvent<HTMLDivElement>('Tab');
    menu.onMenuKeyDown(tabEv.event);
    expect(tabEv.preventDefault).not.toHaveBeenCalled();

    // Escape closes menu and restores focus to trigger button
    const escEv = createKeyEvent<HTMLDivElement>('Escape');
    menu.onMenuKeyDown(escEv.event);
    expect(escEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(escEv.stopPropagation).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(triggerFocus).toHaveBeenCalledTimes(1);
  });

  it('closes without stealing focus when focus leaves container on blur, while ignoring internal or null targets', () => {
    const onClose = vi.fn();
    const menu = captureMenuKeyboard({
      isOpen: true,
      onOpen: vi.fn(),
      onClose,
    });

    const triggerFocus = vi.fn();
    menu.triggerRef.current = {
      focus: triggerFocus,
    } as unknown as HTMLButtonElement;

    const insideNode = {} as Node;
    const outsideNode = {} as Node;
    menu.containerRef.current = {
      contains: (node: Node | null) => node === insideNode,
    } as unknown as HTMLDivElement;

    // Focus moves inside container -> stay open
    menu.onContainerBlur({
      relatedTarget: insideNode,
    } as unknown as FocusEvent<HTMLDivElement>);
    expect(onClose).not.toHaveBeenCalled();

    // Null relatedTarget (e.g. clicking a disabled item inside menu) -> stay open
    menu.onContainerBlur({
      relatedTarget: null,
    } as unknown as FocusEvent<HTMLDivElement>);
    expect(onClose).not.toHaveBeenCalled();

    // Focus tabs out to an external element -> close without calling trigger.focus()
    menu.onContainerBlur({
      relatedTarget: outsideNode,
    } as unknown as FocusEvent<HTMLDivElement>);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(triggerFocus).not.toHaveBeenCalled();
  });
});
