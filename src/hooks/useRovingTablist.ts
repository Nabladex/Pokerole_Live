import {
  useCallback,
  useId,
  useRef,
  type KeyboardEvent,
} from 'react';

export interface UseRovingTablistOptions<T extends string> {
  tabs: readonly T[];
  activeTab: T;
  onSelect: (tab: T) => void;
  /**
   * Optional prefix for generated tab and panel IDs.
   * - Omit (`undefined`) to use a React `useId()` prefix (`<id>-tab-<tabId>`, `<id>-panel-<tabId>`).
   * - Pass `''` for bare IDs (`tab-<tabId>`, `panel-<tabId>`).
   * - Pass a non-empty string for `<prefix>-tab-<tabId>` and `<prefix>-panel-<tabId>`.
   */
  idPrefix?: string;
}

export interface RovingTabProps {
  id: string;
  role: 'tab';
  'aria-selected': boolean;
  'aria-controls': string;
  tabIndex: 0 | -1;
  ref: (node: HTMLButtonElement | null) => void;
  onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
}

export interface RovingTabPanelProps {
  id: string;
  role: 'tabpanel';
  'aria-labelledby': string;
}

export interface UseRovingTablistResult<T extends string> {
  getTabProps: (tabId: T) => RovingTabProps;
  getPanelProps: (tabId: T) => RovingTabPanelProps;
  getTabId: (tabId: T) => string;
  getPanelId: (tabId: T) => string;
}

/**
 * Pure helper computing the next tab ID for horizontal tablist navigation.
 * Supports ArrowRight, ArrowLeft, Home, and End with wrap-around.
 */
export function resolveNextRovingTab<T extends string>(
  tabs: readonly T[],
  currentTab: T,
  key: string,
): T | null {
  if (tabs.length === 0) return null;

  const currentIndex = tabs.indexOf(currentTab);

  switch (key) {
    case 'ArrowRight':
      if (currentIndex === -1) return tabs[0] ?? null;
      return tabs[(currentIndex + 1) % tabs.length] ?? null;
    case 'ArrowLeft':
      if (currentIndex === -1) return tabs[tabs.length - 1] ?? null;
      return tabs[(currentIndex - 1 + tabs.length) % tabs.length] ?? null;
    case 'Home':
      return tabs[0] ?? null;
    case 'End':
      return tabs[tabs.length - 1] ?? null;
    default:
      return null;
  }
}

export function buildRovingTabIds(
  prefix: string,
  tabId: string,
): { tabId: string; panelId: string } {
  if (prefix === '') {
    return {
      tabId: `tab-${tabId}`,
      panelId: `panel-${tabId}`,
    };
  }
  return {
    tabId: `${prefix}-tab-${tabId}`,
    panelId: `${prefix}-panel-${tabId}`,
  };
}

/**
 * Manages horizontal ARIA `role="tablist"` keyboard navigation (automatic activation
 * with roving `tabIndex`, `ArrowRight`/`ArrowLeft`/`Home`/`End` wrap-around) and
 * tab/tabpanel ARIA ID relationships.
 */
export function useRovingTablist<T extends string>({
  tabs,
  activeTab,
  onSelect,
  idPrefix,
}: UseRovingTablistOptions<T>): UseRovingTablistResult<T> {
  const autoId = useId();
  const resolvedPrefix = idPrefix !== undefined ? idPrefix : autoId;
  const tabRefs = useRef<Map<T, HTMLButtonElement>>(new Map());

  const effectiveActiveTab = tabs.includes(activeTab) ? activeTab : tabs[0];

  const getTabId = useCallback(
    (tabId: T) => buildRovingTabIds(resolvedPrefix, tabId).tabId,
    [resolvedPrefix],
  );

  const getPanelId = useCallback(
    (tabId: T) => buildRovingTabIds(resolvedPrefix, tabId).panelId,
    [resolvedPrefix],
  );

  const getTabProps = useCallback(
    (tabId: T): RovingTabProps => {
      const ids = buildRovingTabIds(resolvedPrefix, tabId);
      const isSelected = activeTab === tabId;
      const isTabbable = effectiveActiveTab === tabId;

      return {
        id: ids.tabId,
        role: 'tab',
        'aria-selected': isSelected,
        'aria-controls': ids.panelId,
        tabIndex: isTabbable ? 0 : -1,
        ref: (node: HTMLButtonElement | null) => {
          if (node) {
            tabRefs.current.set(tabId, node);
          } else {
            tabRefs.current.delete(tabId);
          }
        },
        onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
          const nextTab = resolveNextRovingTab(tabs, tabId, event.key);
          if (nextTab === null) return;
          event.preventDefault();
          onSelect(nextTab);
          tabRefs.current.get(nextTab)?.focus();
        },
      };
    },
    [activeTab, effectiveActiveTab, onSelect, resolvedPrefix, tabs],
  );

  const getPanelProps = useCallback(
    (tabId: T): RovingTabPanelProps => {
      const ids = buildRovingTabIds(resolvedPrefix, tabId);
      return {
        id: ids.panelId,
        role: 'tabpanel',
        'aria-labelledby': ids.tabId,
      };
    },
    [resolvedPrefix],
  );

  return {
    getTabProps,
    getPanelProps,
    getTabId,
    getPanelId,
  };
}
