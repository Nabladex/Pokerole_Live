import {
  useCallback,
  useRef,
  type KeyboardEvent,
} from 'react';

export interface UseRovingRadioGroupOptions<T extends string> {
  items: readonly T[];
  selectedValue: T | null | undefined;
  onSelect: (value: T) => void;
}

export interface RovingRadioProps {
  role: 'radio';
  'aria-checked': boolean;
  tabIndex: 0 | -1;
  ref: (node: HTMLButtonElement | null) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}

export interface UseRovingRadioGroupResult<T extends string> {
  getRadioProps: (value: T) => RovingRadioProps;
}

/**
 * Pure helper computing the next radio value for ARIA radiogroup keyboard navigation.
 * Supports ArrowRight, ArrowDown, ArrowLeft, ArrowUp, Home, and End with wrap-around.
 */
export function resolveNextRovingRadio<T extends string>(
  items: readonly T[],
  currentValue: T,
  key: string,
): T | null {
  if (items.length === 0) return null;

  const currentIndex = items.indexOf(currentValue);

  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      if (currentIndex === -1) return items[0] ?? null;
      return items[(currentIndex + 1) % items.length] ?? null;
    case 'ArrowLeft':
    case 'ArrowUp':
      if (currentIndex === -1) return items[items.length - 1] ?? null;
      return items[(currentIndex - 1 + items.length) % items.length] ?? null;
    case 'Home':
      return items[0] ?? null;
    case 'End':
      return items[items.length - 1] ?? null;
    default:
      return null;
  }
}

/**
 * Pure helper computing the roving tabIndex for a radio item:
 * `0` for the checked item (or the first item if none is checked), `-1` for all others.
 */
export function getRovingRadioTabIndex<T extends string>(
  items: readonly T[],
  selectedValue: T | null | undefined,
  value: T,
): 0 | -1 {
  if (items.length === 0) return -1;
  const effectiveSelected =
    selectedValue != null && items.includes(selectedValue)
      ? selectedValue
      : items[0];
  return effectiveSelected === value ? 0 : -1;
}

/**
 * Manages ARIA `role="radiogroup"` keyboard navigation (roving `tabIndex` and
 * `ArrowRight`/`ArrowDown`/`ArrowLeft`/`ArrowUp`/`Home`/`End` with wrap-around).
 */
export function useRovingRadioGroup<T extends string>({
  items,
  selectedValue,
  onSelect,
}: UseRovingRadioGroupOptions<T>): UseRovingRadioGroupResult<T> {
  const itemRefs = useRef<Map<T, HTMLButtonElement>>(new Map());

  const getRadioProps = useCallback(
    (value: T): RovingRadioProps => {
      const isChecked = selectedValue === value;
      const tabIndex = getRovingRadioTabIndex(items, selectedValue, value);

      return {
        role: 'radio',
        'aria-checked': isChecked,
        tabIndex,
        ref: (node: HTMLButtonElement | null) => {
          if (node) {
            itemRefs.current.set(value, node);
          } else {
            itemRefs.current.delete(value);
          }
        },
        onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
          const nextValue = resolveNextRovingRadio(items, value, event.key);
          if (nextValue === null) return;
          event.preventDefault();
          onSelect(nextValue);
          itemRefs.current.get(nextValue)?.focus();
        },
      };
    },
    [items, onSelect, selectedValue],
  );

  return {
    getRadioProps,
  };
}
