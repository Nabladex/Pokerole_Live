import { createElement, type KeyboardEvent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import masterFightTabSource from '../components/arena/MasterFightTab.tsx?raw';
import { ArenaMoveCard } from '../components/arena/MoveDisplay';
import type { MoveData, TypeChart } from '../types';
import {
  getRovingRadioTabIndex,
  resolveNextRovingRadio,
  useRovingRadioGroup,
  type UseRovingRadioGroupResult,
} from './useRovingRadioGroup';

function createKeyEvent(key: string) {
  const preventDefault = vi.fn();
  const event = {
    key,
    preventDefault,
  } as unknown as KeyboardEvent<HTMLButtonElement>;
  return { event, preventDefault };
}

function captureRovingRadioGroup<T extends string>(options: {
  items: readonly T[];
  selectedValue: T | null | undefined;
  onSelect: (value: T) => void;
}): { result: UseRovingRadioGroupResult<T>; html: string } {
  let captured: UseRovingRadioGroupResult<T> | null = null;

  function Harness() {
    const group = useRovingRadioGroup(options);
    captured = group;
    return createElement(
      'div',
      { role: 'radiogroup', 'aria-label': 'Mosse test' },
      ...options.items.map((item) =>
        createElement(
          'button',
          { key: item, type: 'button', ...group.getRadioProps(item) },
          item,
        ),
      ),
    );
  }

  const html = renderToStaticMarkup(createElement(Harness));
  if (!captured) {
    throw new Error('useRovingRadioGroup did not capture result');
  }
  return { result: captured, html };
}

const SAMPLE_MOVE: MoveData = {
  id: 'tackle',
  name: 'Tackle',
  nameIt: 'Azione',
  type: 'Normal',
  category: 'Physical',
  power: 2,
  accuracyAttributes: ['dexterity'],
  accuracySkills: ['brawl'],
  damageAttributes: ['strength'],
  target: 'single',
  effectIt: '',
};

const SAMPLE_TYPE_CHART = {
  Normal: {
    nameIt: 'Normale',
    color: '#A8A878',
    weaknesses: ['Fighting'],
    resistances: [],
    immunities: ['Ghost'],
  },
} as unknown as TypeChart;

describe('useRovingRadioGroup', () => {
  it('resolves ArrowRight, ArrowDown, ArrowLeft, ArrowUp, Home, and End with wrap-around', () => {
    const items = ['tackle', 'ember', 'water-gun', 'vine-whip'] as const;

    expect(resolveNextRovingRadio(items, 'tackle', 'ArrowRight')).toBe('ember');
    expect(resolveNextRovingRadio(items, 'tackle', 'ArrowDown')).toBe('ember');
    expect(resolveNextRovingRadio(items, 'vine-whip', 'ArrowRight')).toBe('tackle');
    expect(resolveNextRovingRadio(items, 'vine-whip', 'ArrowDown')).toBe('tackle');

    expect(resolveNextRovingRadio(items, 'tackle', 'ArrowLeft')).toBe('vine-whip');
    expect(resolveNextRovingRadio(items, 'tackle', 'ArrowUp')).toBe('vine-whip');
    expect(resolveNextRovingRadio(items, 'water-gun', 'ArrowLeft')).toBe('ember');
    expect(resolveNextRovingRadio(items, 'water-gun', 'ArrowUp')).toBe('ember');

    expect(resolveNextRovingRadio(items, 'water-gun', 'Home')).toBe('tackle');
    expect(resolveNextRovingRadio(items, 'tackle', 'End')).toBe('vine-whip');
  });

  it('ignores non-navigation keys and handles empty, single, or missing items safely', () => {
    const items = ['a', 'b'] as const;
    expect(resolveNextRovingRadio(items, 'a', 'Tab')).toBeNull();
    expect(resolveNextRovingRadio(items, 'a', 'Enter')).toBeNull();
    expect(resolveNextRovingRadio(items, 'a', ' ')).toBeNull();
    expect(resolveNextRovingRadio(items, 'a', 'Escape')).toBeNull();

    expect(resolveNextRovingRadio([], 'a', 'ArrowRight')).toBeNull();
    expect(resolveNextRovingRadio(['only'], 'only', 'ArrowRight')).toBe('only');
    expect(resolveNextRovingRadio(['only'], 'only', 'ArrowUp')).toBe('only');
    expect(resolveNextRovingRadio(['a', 'b'], 'missing', 'ArrowRight')).toBe('a');
    expect(resolveNextRovingRadio(['a', 'b'], 'missing', 'ArrowUp')).toBe('b');
  });

  it('computes roving tabIndex with 0 for the checked item or first item fallback and -1 for others', () => {
    const items = ['tackle', 'ember', 'water-gun'] as const;

    expect(getRovingRadioTabIndex(items, 'ember', 'tackle')).toBe(-1);
    expect(getRovingRadioTabIndex(items, 'ember', 'ember')).toBe(0);
    expect(getRovingRadioTabIndex(items, 'ember', 'water-gun')).toBe(-1);

    // Fallback to first item when nothing is selected or selected item is absent
    expect(getRovingRadioTabIndex(items, null, 'tackle')).toBe(0);
    expect(getRovingRadioTabIndex(items, null, 'ember')).toBe(-1);
    expect(getRovingRadioTabIndex(items, 'missing', 'tackle')).toBe(0);
    expect(getRovingRadioTabIndex([], null, 'tackle')).toBe(-1);

    const { html: checkedHtml } = captureRovingRadioGroup({
      items,
      selectedValue: 'ember',
      onSelect: vi.fn(),
    });
    expect(checkedHtml).toContain('role="radio" aria-checked="false" tabindex="-1">tackle</button>');
    expect(checkedHtml).toContain('role="radio" aria-checked="true" tabindex="0">ember</button>');
    expect(checkedHtml).toContain('role="radio" aria-checked="false" tabindex="-1">water-gun</button>');

    const { html: fallbackHtml } = captureRovingRadioGroup({
      items,
      selectedValue: null,
      onSelect: vi.fn(),
    });
    expect(fallbackHtml).toContain('role="radio" aria-checked="false" tabindex="0">tackle</button>');
    expect(fallbackHtml).toContain('role="radio" aria-checked="false" tabindex="-1">ember</button>');
  });

  it('prevents default, selects the target radio, moves focus, and cleans up refs on unmount', () => {
    const onSelect = vi.fn();
    const items = ['tackle', 'ember', 'water-gun'] as const;
    const { result } = captureRovingRadioGroup({
      items,
      selectedValue: 'tackle',
      onSelect,
    });

    const focusSpies = {
      tackle: vi.fn(),
      ember: vi.fn(),
      'water-gun': vi.fn(),
    };

    for (const id of items) {
      result.getRadioProps(id).ref({ focus: focusSpies[id] } as unknown as HTMLButtonElement);
    }

    const downEv = createKeyEvent('ArrowDown');
    result.getRadioProps('tackle').onKeyDown(downEv.event);
    expect(downEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenLastCalledWith('ember');
    expect(focusSpies.ember).toHaveBeenCalledTimes(1);

    const upWrapEv = createKeyEvent('ArrowUp');
    result.getRadioProps('tackle').onKeyDown(upWrapEv.event);
    expect(upWrapEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenLastCalledWith('water-gun');
    expect(focusSpies['water-gun']).toHaveBeenCalledTimes(1);

    const rightWrapEv = createKeyEvent('ArrowRight');
    result.getRadioProps('water-gun').onKeyDown(rightWrapEv.event);
    expect(rightWrapEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenLastCalledWith('tackle');
    expect(focusSpies.tackle).toHaveBeenCalledTimes(1);

    const endEv = createKeyEvent('End');
    result.getRadioProps('tackle').onKeyDown(endEv.event);
    expect(endEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenLastCalledWith('water-gun');
    expect(focusSpies['water-gun']).toHaveBeenCalledTimes(2);

    const homeEv = createKeyEvent('Home');
    result.getRadioProps('water-gun').onKeyDown(homeEv.event);
    expect(homeEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenLastCalledWith('tackle');
    expect(focusSpies.tackle).toHaveBeenCalledTimes(2);

    const tabEv = createKeyEvent('Tab');
    result.getRadioProps('tackle').onKeyDown(tabEv.event);
    expect(tabEv.preventDefault).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledTimes(5);

    // Ref cleanup prevents focusing an unmounted element
    result.getRadioProps('ember').ref(null);
    const afterCleanupEv = createKeyEvent('ArrowRight');
    result.getRadioProps('tackle').onKeyDown(afterCleanupEv.event);
    expect(focusSpies.ember).toHaveBeenCalledTimes(1);
  });

  it('wires useRovingRadioGroup in MasterFightTab and preserves default role="button" on ArenaMoveCard', () => {
    expect(masterFightTabSource).toContain('useRovingRadioGroup');
    expect(masterFightTabSource).toContain('moveRadioGroup.getRadioProps');
    expect(masterFightTabSource).toContain('tabIndex={radioProps.tabIndex}');
    expect(masterFightTabSource).toContain('onKeyDown={radioProps.onKeyDown}');
    expect(masterFightTabSource).toContain('buttonRef={radioProps.ref}');

    // Radio mode renders role="radio", aria-checked, and explicit roving tabIndex
    const radioHtml = renderToStaticMarkup(
      createElement(ArenaMoveCard, {
        move: SAMPLE_MOVE,
        effectiveType: 'Normal',
        typeChart: SAMPLE_TYPE_CHART,
        selected: true,
        role: 'radio',
        tabIndex: 0,
        onSelect: vi.fn(),
      }),
    );
    expect(radioHtml).toContain('role="radio"');
    expect(radioHtml).toContain('aria-checked="true"');
    expect(radioHtml).toContain('tabindex="0"');

    // Default mode used by FightMenuPanel keeps aria-pressed without role="radio" or forced tabindex
    const buttonHtml = renderToStaticMarkup(
      createElement(ArenaMoveCard, {
        move: SAMPLE_MOVE,
        effectiveType: 'Normal',
        typeChart: SAMPLE_TYPE_CHART,
        selected: false,
        onSelect: vi.fn(),
      }),
    );
    expect(buttonHtml).toContain('aria-pressed="false"');
    expect(buttonHtml).not.toContain('role="radio"');
    expect(buttonHtml).not.toContain('tabindex=');
  });
});
