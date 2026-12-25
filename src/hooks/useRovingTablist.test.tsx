import type { KeyboardEvent } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import {
  buildRovingTabIds,
  resolveNextRovingTab,
  useRovingTablist,
  type UseRovingTablistResult,
} from './useRovingTablist';

function createKeyEvent(key: string) {
  const preventDefault = vi.fn();
  const event = {
    key,
    preventDefault,
  } as unknown as KeyboardEvent<HTMLButtonElement>;
  return { event, preventDefault };
}

function captureRovingTablist<T extends string>(options: {
  tabs: readonly T[];
  activeTab: T;
  onSelect: (tab: T) => void;
  idPrefix?: string;
}): { result: UseRovingTablistResult<T>; html: string } {
  let captured: UseRovingTablistResult<T> | null = null;
  function Harness() {
    const tablist = useRovingTablist(options);
    captured = tablist;
    return (
      <div>
        <div role="tablist" aria-label="Test">
          {options.tabs.map((tab) => (
            <button key={tab} type="button" {...tablist.getTabProps(tab)}>
              {tab}
            </button>
          ))}
        </div>
        <div {...tablist.getPanelProps(options.activeTab)}>Panel</div>
      </div>
    );
  }
  const html = renderToStaticMarkup(<Harness />);
  if (!captured) {
    throw new Error('useRovingTablist did not capture result');
  }
  return { result: captured, html };
}

describe('useRovingTablist', () => {
  it('resolves ArrowRight, ArrowLeft, Home, and End with wrap-around', () => {
    const tabs = ['team', 'arena', 'map', 'contest', 'master'] as const;

    expect(resolveNextRovingTab(tabs, 'team', 'ArrowRight')).toBe('arena');
    expect(resolveNextRovingTab(tabs, 'master', 'ArrowRight')).toBe('team');
    expect(resolveNextRovingTab(tabs, 'team', 'ArrowLeft')).toBe('master');
    expect(resolveNextRovingTab(tabs, 'map', 'ArrowLeft')).toBe('arena');
    expect(resolveNextRovingTab(tabs, 'contest', 'Home')).toBe('team');
    expect(resolveNextRovingTab(tabs, 'team', 'End')).toBe('master');
  });

  it('ignores non-tablist navigation keys and handles edge-case tab lists', () => {
    const tabs = ['a', 'b'] as const;
    expect(resolveNextRovingTab(tabs, 'a', 'Tab')).toBeNull();
    expect(resolveNextRovingTab(tabs, 'a', 'ArrowDown')).toBeNull();
    expect(resolveNextRovingTab(tabs, 'a', 'ArrowUp')).toBeNull();
    expect(resolveNextRovingTab(tabs, 'a', 'Enter')).toBeNull();
    expect(resolveNextRovingTab(tabs, 'a', 'Escape')).toBeNull();

    expect(resolveNextRovingTab([], 'a', 'ArrowRight')).toBeNull();
    expect(resolveNextRovingTab(['only'], 'only', 'ArrowRight')).toBe('only');
    expect(resolveNextRovingTab(['only'], 'only', 'ArrowLeft')).toBe('only');
    expect(resolveNextRovingTab(['a', 'b'], 'missing', 'ArrowRight')).toBe('a');
    expect(resolveNextRovingTab(['a', 'b'], 'missing', 'ArrowLeft')).toBe('b');
  });

  it('builds bare and prefixed tab/panel IDs consistently', () => {
    expect(buildRovingTabIds('', 'team')).toEqual({
      tabId: 'tab-team',
      panelId: 'panel-team',
    });
    expect(buildRovingTabIds('trainer', 'skills')).toEqual({
      tabId: 'trainer-tab-skills',
      panelId: 'trainer-panel-skills',
    });
  });

  it('renders roving tabIndex, aria-selected, aria-controls, and matching tabpanel ARIA attributes', () => {
    const { html } = captureRovingTablist({
      tabs: ['team', 'arena', 'map'],
      activeTab: 'arena',
      onSelect: vi.fn(),
      idPrefix: '',
    });

    expect(html).toContain(
      'id="tab-team" role="tab" aria-selected="false" aria-controls="panel-team" tabindex="-1"',
    );
    expect(html).toContain(
      'id="tab-arena" role="tab" aria-selected="true" aria-controls="panel-arena" tabindex="0"',
    );
    expect(html).toContain(
      'id="tab-map" role="tab" aria-selected="false" aria-controls="panel-map" tabindex="-1"',
    );
    expect(html).toContain(
      'id="panel-arena" role="tabpanel" aria-labelledby="tab-arena"',
    );
  });

  it('keeps the first tab tabbable if activeTab is temporarily missing from dynamic tabs', () => {
    const { html } = captureRovingTablist({
      tabs: ['team', 'arena'],
      activeTab: 'master',
      onSelect: vi.fn(),
      idPrefix: '',
    });

    expect(html).toContain(
      'id="tab-team" role="tab" aria-selected="false" aria-controls="panel-team" tabindex="0"',
    );
    expect(html).toContain(
      'id="tab-arena" role="tab" aria-selected="false" aria-controls="panel-arena" tabindex="-1"',
    );
  });

  it('prevents default, activates the target tab, and moves focus on Arrow/Home/End keys', () => {
    const onSelect = vi.fn();
    const tabs = ['profile', 'skills', 'milestones'] as const;
    const { result } = captureRovingTablist({
      tabs,
      activeTab: 'profile',
      onSelect,
      idPrefix: 'dlg',
    });

    const focusSpies = {
      profile: vi.fn(),
      skills: vi.fn(),
      milestones: vi.fn(),
    };

    for (const id of tabs) {
      result.getTabProps(id).ref({ focus: focusSpies[id] } as unknown as HTMLButtonElement);
    }

    // ArrowRight from first -> second
    const rightEv = createKeyEvent('ArrowRight');
    result.getTabProps('profile').onKeyDown(rightEv.event);
    expect(rightEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenLastCalledWith('skills');
    expect(focusSpies.skills).toHaveBeenCalledTimes(1);

    // ArrowLeft from first -> wraps to last
    const leftEv = createKeyEvent('ArrowLeft');
    result.getTabProps('profile').onKeyDown(leftEv.event);
    expect(leftEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenLastCalledWith('milestones');
    expect(focusSpies.milestones).toHaveBeenCalledTimes(1);

    // ArrowRight from last -> wraps to first
    const wrapRightEv = createKeyEvent('ArrowRight');
    result.getTabProps('milestones').onKeyDown(wrapRightEv.event);
    expect(wrapRightEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenLastCalledWith('profile');
    expect(focusSpies.profile).toHaveBeenCalledTimes(1);

    // End from first -> last
    const endEv = createKeyEvent('End');
    result.getTabProps('profile').onKeyDown(endEv.event);
    expect(endEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenLastCalledWith('milestones');
    expect(focusSpies.milestones).toHaveBeenCalledTimes(2);

    // Home from last -> first
    const homeEv = createKeyEvent('Home');
    result.getTabProps('milestones').onKeyDown(homeEv.event);
    expect(homeEv.preventDefault).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenLastCalledWith('profile');
    expect(focusSpies.profile).toHaveBeenCalledTimes(2);

    // Non-navigation key (Tab) must not preventDefault or select
    const tabEv = createKeyEvent('Tab');
    result.getTabProps('profile').onKeyDown(tabEv.event);
    expect(tabEv.preventDefault).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledTimes(5);

    // Ref cleanup removes unmounted node safely
    result.getTabProps('skills').ref(null);
    const afterCleanupEv = createKeyEvent('ArrowRight');
    result.getTabProps('profile').onKeyDown(afterCleanupEv.event);
    expect(focusSpies.skills).toHaveBeenCalledTimes(1);
  });
});
