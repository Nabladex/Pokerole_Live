import type { HTMLAttributes, ReactNode } from 'react';
import { buildRovingTabIds } from '../../hooks/useRovingTablist';

export interface TabPanelProps<T extends string>
  extends Omit<HTMLAttributes<HTMLDivElement>, 'id' | 'role' | 'hidden' | 'children'> {
  /** Shared prefix matching the corresponding `<TabList idPrefix={...} />`. */
  idPrefix: string;
  /** Tab ID that controls this panel. */
  tabId: T;
  /** Currently active tab ID. */
  activeTab: T;
  /**
   * Panel content rendered only when `activeTab === tabId`.
   * Accepts a `ReactNode` or a lazy render function `() => ReactNode` to avoid
   * constructing heavy inactive subtrees while keeping a `hidden` `role="tabpanel"`
   * placeholder in the DOM so `aria-controls` always resolves.
   */
  children?: ReactNode | (() => ReactNode);
}

/**
 * Accessible `role="tabpanel"` primitive paired with `<TabList>`.
 * Renders an empty `hidden` `role="tabpanel"` placeholder when inactive so
 * every tab's `aria-controls` target remains valid in the DOM without mounting
 * inactive child subtrees.
 */
export function TabPanel<T extends string>({
  idPrefix,
  tabId,
  activeTab,
  className,
  children,
  ...rest
}: TabPanelProps<T>) {
  const { tabId: tabElementId, panelId } = buildRovingTabIds(idPrefix, tabId);
  const isActive = activeTab === tabId;

  if (!isActive) {
    return (
      <div
        role="tabpanel"
        id={panelId}
        aria-labelledby={tabElementId}
        hidden
      />
    );
  }

  return (
    <div
      role="tabpanel"
      id={panelId}
      aria-labelledby={tabElementId}
      className={className}
      {...rest}
    >
      {typeof children === 'function' ? children() : children}
    </div>
  );
}
