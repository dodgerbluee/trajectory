import { Link, useLocation } from 'react-router-dom';
import { LuPlus } from 'react-icons/lu';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { VIEWS, activeView } from './views';
import styles from './BottomTabBar.module.css';

/** Phone navigation: the four main pages, with logging a visit in the middle. */
function BottomTabBar() {
  const active = activeView(useLocation().pathname);
  const { canEdit } = useFamilyPermissions();

  const items = VIEWS.map(({ to, label, Icon }) => (
    <Link
      key={to}
      to={to}
      className={styles.tab}
      aria-current={active === to ? 'page' : undefined}
    >
      <Icon className={styles.icon} aria-hidden="true" />
      {label}
    </Link>
  ));

  return (
    <nav className={styles.bar} aria-label="Primary" data-testid="bottom-tab-bar">
      {items.slice(0, 2)}
      {canEdit && (
        <Link to="/visits/new" className={styles.add} aria-label="Log a visit">
          <LuPlus aria-hidden="true" />
        </Link>
      )}
      {items.slice(2)}
    </nav>
  );
}

export default BottomTabBar;
