import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { LuPaperclip } from 'react-icons/lu';
import Button from '@shared/components/Button';
import VisitTypeChip from '@shared/components/VisitTypeChip';
import { useIsMobile } from '@shared/hooks';
import { getDateFormat } from '@lib/date-utils';
import { formatDay, isUpcoming, needsResults, parseDay, visitExtras, visitFact, visitPlace, visitTitle } from '@lib/health';
import type { Person, Visit } from '@shared/types/api';
import { PersonAvatar } from '@features/people/components';
import ui from '@shared/styles/ui.module.css';
import styles from './VisitList.module.css';

const PAGE = 60;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface VisitListProps {
  /** Newest first. */
  visits: Visit[];
  people: Person[];
  /** Off on a person's own page. */
  showPerson?: boolean;
  empty: string;
}

interface Group {
  title: string;
  visits: Visit[];
}

/** Upcoming first (soonest on top), then visits still missing results, then one group per month. */
function groupVisits(visits: Visit[]): Group[] {
  const upcoming = visits.filter(isUpcoming).reverse();
  const groups: Group[] = upcoming.length ? [{ title: 'Upcoming', visits: upcoming }] : [];
  const due = visits.filter(needsResults);
  if (due.length) groups.push({ title: 'Needs results', visits: due });
  for (const visit of visits) {
    if (isUpcoming(visit) || needsResults(visit)) continue;
    const title = parseDay(visit.visit_date).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
    const last = groups[groups.length - 1];
    if (last?.title === title) last.visits.push(visit);
    else groups.push({ title, visits: [visit] });
  }
  return groups;
}

function rowDate(visit: Visit): string {
  if (isUpcoming(visit) || needsResults(visit) || getDateFormat() === 'YYYY-MM-DD') return formatDay(visit.visit_date);
  const day = parseDay(visit.visit_date);
  return `${WEEKDAYS[day.getDay()]} ${day.getDate()}`;
}

function VisitList({ visits, people, showPerson = true, empty }: VisitListProps) {
  const isMobile = useIsMobile();
  const [limit, setLimit] = useState(PAGE);
  const groups = useMemo(() => groupVisits(visits.slice(0, limit)), [visits, limit]);
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  if (visits.length === 0) return <p className={ui.empty}>{empty}</p>;

  return (
    <div className={styles.root}>
      {groups.map((group) => (
        <section key={group.title} className={styles.group}>
          <h2 className={styles.heading}>{group.title}</h2>
          <div className={ui.rows}>
            {group.visits.map((visit) => {
              const person = byId.get(visit.person_id);
              const title = visitTitle(visit);
              const fact = visitFact(visit);
              const place = visitPlace(visit);
              const extras = visitExtras(visit);
              if (isMobile && visit.has_attachments) extras.push('Files');
              return (
                <div key={visit.id} className={`${ui.row} ${styles.row} ${showPerson ? '' : styles.noPerson}`}>
                  <VisitTypeChip type={visit.visit_type} size={36} />
                  <span className={ui.rowText}>
                    <Link
                      to={`/visits/${visit.id}`}
                      className={`${ui.rowTitle} ${styles.title}`}
                      aria-label={[isMobile && showPerson && person?.name, title, !isMobile && showPerson && person?.name, formatDay(visit.visit_date)].filter(Boolean).join(', ')}
                    >
                      {isMobile && showPerson && person ? `${person.name}, ${title}` : title}
                    </Link>
                    <span className={ui.rowSub}>{isMobile ? [fact, place].filter(Boolean).join(', ') : place}</span>
                    {extras.length > 0 && <span className={ui.rowSub}>{extras.join(', ')}</span>}
                  </span>
                  {showPerson && (
                    <span className={styles.person}>
                      {person && (
                        <Link to={`/people/${person.id}`} className={styles.personLink}>
                          <PersonAvatar
                            avatar={person.avatar}
                            gender={person.gender}
                            alt=""
                            className={ui.avatarSm}
                          />
                          <span>{person.name}</span>
                        </Link>
                      )}
                    </span>
                  )}
                  <span className={styles.fact}>
                    {fact && <span className={ui.strong}>{fact}</span>}
                    {visit.has_attachments && (
                      <span className={ui.rowSub}>
                        <LuPaperclip aria-hidden="true" />
                        Files
                      </span>
                    )}
                  </span>
                  <span className={ui.rowEnd}>{rowDate(visit)}</span>
                </div>
              );
            })}
          </div>
        </section>
      ))}
      {visits.length > limit && (
        <div className={styles.more}>
          <Button variant="secondary" onClick={() => setLimit((n) => n + PAGE)}>
            Show older visits
          </Button>
        </div>
      )}
    </div>
  );
}

export default VisitList;
