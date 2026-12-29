import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import Card from '@shared/components/Card';
import { formatDay } from '@lib/health';
import type { Visit } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import styles from './VaccineTable.module.css';

/** Each vaccine and every date it was given. */
function VaccineTable({ visits }: { visits: Visit[] }) {
  const vaccines = useMemo(() => {
    const doses = new Map<string, Visit[]>();
    // Visits come newest first; doses read better in order
    for (const visit of [...visits].reverse()) {
      for (const name of visit.vaccines_administered ?? []) {
        doses.set(name, [...(doses.get(name) ?? []), visit]);
      }
    }
    return [...doses.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [visits]);

  return (
    <Card title="Vaccines given">
      {vaccines.length === 0 ? (
        <p className={ui.empty}>None recorded yet. Add them when you log a checkup.</p>
      ) : (
        <ul className={ui.rows}>
          {vaccines.map(([name, doses]) => (
            <li key={name} className={styles.vaccine}>
              <span className={ui.rowTitle}>{name}</span>
              <span className={styles.doses}>
                {doses.map((visit) => (
                  <Link key={visit.id} to={`/visits/${visit.id}`} className={ui.link}>
                    {formatDay(visit.visit_date)}
                  </Link>
                ))}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default VaccineTable;
