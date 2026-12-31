/**
 * Sidebar – desktop navigation: the four main views, each person, and the
 * account menu. Phones use BottomTabBar instead.
 */

import { Link, useLocation } from 'react-router-dom';
import { useHealthData } from '@/contexts/HealthDataContext';
import { usePreferences } from '@/contexts/PreferencesContext';
import LogoMark from '@shared/components/LogoMark';
import { PersonAvatar } from '@features/people/components';
import AccountMenu from './AccountMenu';
import { VIEWS, activeView } from './views';
import styles from './Sidebar.module.css';

function Sidebar() {
  const { pathname } = useLocation();
  const { people, sickIds } = useHealthData();
  const { contributor } = usePreferences();

  const active = activeView(pathname);
  const activePersonId = Number(/^\/people\/(\d+)/.exec(pathname)?.[1]);

  return (
    <aside className={styles.root}>
      <Link to="/" className={styles.brand}>
        <LogoMark gold={contributor} />
        Trajectory
      </Link>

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
