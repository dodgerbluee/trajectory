import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import styles from './Tabs.module.css';

interface Tab {
  id: string;
  label: string;
  content: ReactNode;
  /** Nothing in it yet. Lighter, but it still opens and says how to add something. */
  empty?: boolean;
}

interface TabsProps {
  tabs: Tab[];
  activeTab: string;
  /** Runs as well as going to the tab. */
  onTabChange: (tabId: string) => void;
  /** Optional props (e.g. data-onboarding-tab) to add to each tab */
  getTabButtonProps?: (tabId: string) => Record<string, string | number | boolean | undefined>;
}

/** Tabs of one page, each at `?tab=`. The first one is the page's own address. */
function Tabs({ tabs, activeTab, onTabChange, getTabButtonProps }: TabsProps) {
  return (
    <div className={styles.container}>
      <div className={styles.header}>
        {tabs.map((tab) => (
          <Link
            key={tab.id}
            to={{ search: tab === tabs[0] ? '' : `?tab=${tab.id}` }}
            replace
            aria-current={activeTab === tab.id ? 'page' : undefined}
            className={[
              styles.tabButton,
              activeTab === tab.id && styles.tabButtonActive,
              tab.empty && styles.tabButtonEmpty,
            ]
              .filter(Boolean)
              .join(' ')}
            onClick={() => onTabChange(tab.id)}
            {...(getTabButtonProps?.(tab.id) ?? {})}
          >
            {tab.label}
          </Link>
        ))}
      </div>
      <div className={styles.content}>
        {tabs.find(tab => tab.id === activeTab)?.content}
      </div>
    </div>
  );
}

export default Tabs;
