/**
 * Sidebar – desktop navigation: log a visit, the four main views, each person,
 * and the account menu. Mobile uses BottomTabBar and MoreMenuSheet instead.
 */

import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LuCalendarDays, LuHouse, LuPlus, LuThermometer, LuTrendingUp } from 'react-icons/lu';
import { useHomeTabRequest } from '@/contexts/HomeTabRequestContext';
import Button from '@shared/components/Button';
import LogoMark from '@shared/components/LogoMark';
import { PersonAvatar } from '@features/people/components';
import { useSidebarPeople } from '../hooks/useSidebarPeople';
import AccountMenu from './AccountMenu';
import styles from './Sidebar.module.css';

const VIEWS = [
  { tab: 'family', label: 'Home', Icon: LuHouse },
  { tab: 'visits', label: 'Visits', Icon: LuCalendarDays },
  { tab: 'illnesses', label: 'Illness', Icon: LuThermometer },
  { tab: 'trends', label: 'Trends', Icon: LuTrendingUp },
] as const;

type View = (typeof VIEWS)[number]['tab'];

function activeView(pathname: string, stateTab?: string): View | null {
  if (pathname === '/') return VIEWS.find((v) => v.tab === stateTab)?.tab ?? 'family';
  if (pathname.startsWith('/visits')) return 'visits';
  if (pathname.startsWith('/illnesses')) return 'illnesses';
  return null;
}

function Sidebar() {
  const navigate = useNavigate();
  const location = useLocation();
  const homeTabRequest = useHomeTabRequest();
  const { people, sickIds } = useSidebarPeople();

  const active = activeView(location.pathname, (location.state as { tab?: string } | null)?.tab);
  const activePersonId = Number(/^\/people\/(\d+)/.exec(location.pathname)?.[1]);

  const requestHome = () => homeTabRequest?.requestFamilyTab();

  return (
    <aside className={styles.root}>
      <Link to="/" state={{ tab: 'family' }} className={styles.brand} onClick={requestHome}>
        <LogoMark />
        Trajectory
      </Link>

      <Button onClick={() => navigate('/visits/new')} fullWidth>
        <LuPlus aria-hidden="true" />
        Log a visit
      </Button>

      <div className={styles.scroll}>
        <nav aria-label="Primary" className={styles.group}>
          {VIEWS.map(({ tab, label, Icon }) => (
            <Link
              key={tab}
              to="/"
              state={{ tab }}
              className={styles.item}
              aria-current={active === tab ? 'page' : undefined}
              onClick={tab === 'family' ? requestHome : undefined}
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
