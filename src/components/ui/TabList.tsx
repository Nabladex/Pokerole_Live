import { useMemo, type CSSProperties, type ReactNode } from 'react';
import { useRovingTablist } from '../../hooks/useRovingTablist';

export interface TabListItem<T extends string> {
  id: T;
  label: ReactNode;
  className?: string;
  activeClassName?: string;
  inactiveClassName?: string;
  style?: CSSProperties;
  activeStyle?: CSSProperties;
  inactiveStyle?: CSSProperties;
}

export interface TabListProps<T extends string> {
  /** Shared prefix used to generate paired `<prefix>-tab-<id>` and `<prefix>-panel-<id>` IDs. */
  idPrefix: string;
  /** Accessible name for the `role="tablist"` container. */
  ariaLabel: string;
  /** Ordered tab definitions rendered inside the tablist. */
  tabs: readonly TabListItem<T>[];
  /** Currently active tab ID. */
  activeTab: T;
  /** Callback invoked when a tab is clicked or activated via arrow/Home/End keys. */
  onSelect: (tab: T) => void;
  /** Optional className for the `role="tablist"` container. */
  className?: string;
  /** Base className applied to every tab button. */
  tabClassName?: string;
  /** Extra className applied to the selected tab button. */
  activeTabClassName?: string;
  /** Extra className applied to unselected tab buttons. */
  inactiveTabClassName?: string;
  /** Inline style applied to the selected tab button. */
  activeTabStyle?: CSSProperties;
  /** Inline style applied to unselected tab buttons. */
  inactiveTabStyle?: CSSProperties;
}

/**
 * Accessible horizontal `role="tablist"` primitive wired with roving `tabIndex`,
 * `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard navigation, and paired `aria-controls` IDs
 * matching `<TabPanel idPrefix={idPrefix} tabId={...} activeTab={activeTab} />`.
 */
export function TabList<T extends string>({
  idPrefix,
  ariaLabel,
  tabs,
  activeTab,
  onSelect,
  className,
  tabClassName,
  activeTabClassName,
  inactiveTabClassName,
  activeTabStyle,
  inactiveTabStyle,
}: TabListProps<T>) {
  const tabIds = useMemo(() => tabs.map((tab) => tab.id), [tabs]);
  const { getTabProps } = useRovingTablist<T>({
    tabs: tabIds,
    activeTab,
    onSelect,
    idPrefix,
  });

  return (
    <div role="tablist" aria-label={ariaLabel} className={className}>
      {tabs.map((tab) => {
        const selected = activeTab === tab.id;
        const resolvedClassName = [
          tabClassName,
          tab.className,
          selected
            ? (tab.activeClassName ?? activeTabClassName)
            : (tab.inactiveClassName ?? inactiveTabClassName),
        ]
          .filter(Boolean)
          .join(' ');
        const stateStyle = selected
          ? (tab.activeStyle ?? activeTabStyle)
          : (tab.inactiveStyle ?? inactiveTabStyle);
        const resolvedStyle =
          tab.style || stateStyle ? { ...tab.style, ...stateStyle } : undefined;

        return (
          <button
            key={tab.id}
            type="button"
            {...getTabProps(tab.id)}
            onClick={() => onSelect(tab.id)}
            className={
              resolvedClassName
                ? `pr-target-min ${resolvedClassName}`
                : 'pr-target-min'
            }
            style={resolvedStyle}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
