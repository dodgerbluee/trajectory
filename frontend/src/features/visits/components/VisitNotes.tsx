import { Link } from 'react-router-dom';
import VisitTypeChip from '@shared/components/VisitTypeChip';
import { formatDay, visitTitle } from '@lib/health';
import type { Person, Visit } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import styles from './VisitNotes.module.css';

interface VisitNotesProps {
  visits: Visit[];
  people: Person[];
  showPerson?: boolean;
}

export const hasNotes = (visit: Visit) => Boolean(visit.notes?.trim() || visit.dental_notes?.trim());

/** Just what was written down, newest first, for reading back through. */
function VisitNotes({ visits, people, showPerson = true }: VisitNotesProps) {
  const withNotes = visits.filter(hasNotes);
  const names = new Map(people.map((p) => [p.id, p.name]));

  if (withNotes.length === 0) {
    return <p className={ui.empty}>None of these visits have notes.</p>;
  }

  return (
    <div className={ui.rows}>
      {withNotes.map((visit) => (
        <article key={visit.id} className={styles.note}>
          <VisitTypeChip type={visit.visit_type} size={36} />
          <div className={ui.rowText}>
            <Link to={`/visits/${visit.id}`} className={styles.title}>
              {showPerson && names.has(visit.person_id) ? `${names.get(visit.person_id)}, ` : ''}
              {visitTitle(visit)}
            </Link>
            <div className={ui.rowSub}>{formatDay(visit.visit_date)}</div>
            {visit.notes?.trim() && <p className={styles.body}>{visit.notes}</p>}
            {visit.dental_notes?.trim() && <p className={styles.body}>{visit.dental_notes}</p>}
          </div>
        </article>
      ))}
    </div>
  );
}

export default VisitNotes;
