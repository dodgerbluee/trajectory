import { NavLink } from 'react-router-dom';
import styles from './Tabs.module.css';

interface NavTabsProps {
  label: string;
  tabs: { to: string; label: string }[];
}

/** Tabs that are pages of their own, e.g. Settings. */
function NavTabs({ label, tabs }: NavTabsProps) {
  return (
    <nav className={styles.header} aria-label={label}>
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          className={({ isActive }) =>
            isActive ? `${styles.tabButton} ${styles.tabButtonActive}` : styles.tabButton
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}

export default NavTabs;
