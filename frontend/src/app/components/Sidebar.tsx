/**
 * Sidebar – desktop navigation: log a visit, the four main views, each person,
 * and the account menu. Mobile uses BottomTabBar and MoreMenuSheet instead.
 */

import { Link, useLocation } from 'react-router-dom';
import { LuPlus, LuSearch } from 'react-icons/lu';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import { useHealthData } from '@/contexts/HealthDataContext';
import Button, { LinkButton } from '@shared/components/Button';
import LogoMark from '@shared/components/LogoMark';
import { PersonAvatar } from '@features/people/components';
import AccountMenu from './AccountMenu';
import { VIEWS, activeView } from './views';
import styles from './Sidebar.module.css';

const IS_MAC = /Mac|iPhone|iPad/.test(navigator.userAgent);

function Sidebar({ onSearch }: { onSearch: () => void }) {
  const { pathname } = useLocation();
  const { canEdit } = useFamilyPermissions();
  const { people, sickIds } = useHealthData();

  const active = activeView(pathname);
  const activePersonId = Number(/^\/people\/(\d+)/.exec(pathname)?.[1]);

  return (
    <aside className={styles.root}>
      <Link to="/" className={styles.brand}>
        <LogoMark />
        Trajectory
      </Link>

      <div className={styles.actions}>
        {canEdit && (
          <LinkButton to="/visits/new" fullWidth>
            <LuPlus aria-hidden="true" />
            Log a visit
          </LinkButton>
        )}
        <Button variant="secondary" fullWidth className={styles.search} onClick={onSearch}>
          <LuSearch aria-hidden="true" />
          Search
          <kbd className={styles.shortcut}>{IS_MAC ? '⌘K' : 'Ctrl K'}</kbd>
        </Button>
      </div>

      <div className={styles.scroll}>
        <nav aria-label="Primary" className={styles.group}>
          {VIEWS.map(({ to, label, Icon }) => (
            <Link
              key={to}
              to={to}
              className={styles.item}
              aria-current={active === to ? 'page' : undefined}
            >
              <Icon className={styles.icon} aria-hidden="true" />
              {label}
            </Link>
          ))}
        </nav>

        {people.length > 0 && (
          <nav aria-label="People" className={styles.group}>
            <div className={styles.heading}>Family</div>
            {people.map((person) => (
              <Link
                key={person.id}
                to={`/people/${person.id}`}
                className={styles.item}
                aria-current={person.id === activePersonId ? 'page' : undefined}
              >
                <PersonAvatar
                  avatar={person.avatar}
                  gender={person.gender}
                  alt=""
                  className={styles.avatar}
                />
                <span className={styles.personName}>{person.name}</span>
                {sickIds.has(person.id) && <span className={styles.sick}>Sick</span>}
              </Link>
            ))}
          </nav>
        )}
      </div>

      <AccountMenu />
    </aside>
  );
}

export default Sidebar;
