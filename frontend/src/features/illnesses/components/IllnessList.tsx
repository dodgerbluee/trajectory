import { Link } from 'react-router-dom';
import { PersonAvatar } from '@features/people/components';
import { illnessDays, illnessSpan, illnessTitle, isSickNow, lowerFirst, plural } from '@lib/health';
import type { Illness, Person } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import styles from './IllnessList.module.css';

interface IllnessListProps {
  illnesses: Illness[];
  people: Person[];
  showPerson?: boolean;
  empty: string;
}

export function illnessDetail(illness: Illness): string {
  return [illness.temperature ? `${illness.temperature}°F` : '', illness.symptoms?.trim()]
    .filter(Boolean)
    .join(', ');
}

function IllnessList({ illnesses, people, showPerson = true, empty }: IllnessListProps) {
  const byId = new Map(people.map((p) => [p.id, p]));
  if (illnesses.length === 0) return <p className={ui.empty}>{empty}</p>;

  return (
    <div className={ui.rows}>
      {illnesses.map((illness) => {
        const person = byId.get(illness.person_id);
        const title = illnessTitle(illness.illness_types);
        const now = isSickNow(illness);
        return (
          <Link key={illness.id} to={`/illnesses/${illness.id}`} className={`${ui.row} ${styles.row}`}>
            {showPerson && person && (
              <PersonAvatar
                avatar={person.avatar}
                gender={person.gender}
                alt=""
                className={ui.avatarMd}
              />
            )}
            <span className={ui.rowText}>
              <span className={ui.rowTitle}>
                {showPerson && person ? `${person.name}, ${lowerFirst(title)}` : title}
              </span>
              <span className={styles.sub}>{illnessDetail(illness)}</span>
            </span>
            <span className={styles.severity}>
              {illness.severity != null && (
                <>
                  <span className={styles.track} aria-hidden="true">
                    <span style={{ width: `${illness.severity * 10}%` }} />
                  </span>
                  <span>
                    <span className={ui.srOnly}>Severity </span>
                    {illness.severity}/10
                  </span>
                </>
              )}
            </span>
            <span className={styles.days}>{plural(illnessDays(illness), 'day')}</span>
            <span className={`${ui.rowEnd} ${styles.span} ${now ? styles.now : ''}`}>
              {illnessSpan(illness)}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

export default IllnessList;
