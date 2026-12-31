import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { PersonAvatar } from '@features/people/components';
import Card from '@shared/components/Card';
import DayHeatmap from '@shared/components/charts/DayHeatmap';
import VisitTypeChip, { VisitTypeIcon } from '@shared/components/VisitTypeChip';
import { formatTime } from '@lib/date-utils';
import {
  formatAgeLong,
  formatDay,
  formatDaysAway,
  formatHeight,
  formatRelativeDay,
  formatWeight,
  growthPoints,
  illnessDays,
  illnessTitle,
  isSickNow,
  isUpcoming,
  latest,
  lowerFirst,
  needsResults,
  parseDay,
  plural,
  sickDays,
  toDayKey,
  visitTitle,
  visitTypeLabel,
} from '@lib/health';
import { formatTemperature } from '@lib/units';
import type { Illness, Person, Visit } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import styles from './HomeCards.module.css';

const nameOf = (people: Person[], id: number) => people.find((p) => p.id === id);

/** Everyone, one tap away. Phones only; the sidebar does this on larger screens. */
export function PeopleRow({ people, sickIds }: { people: Person[]; sickIds: Set<number> }) {
  return (
    <nav aria-label="People" className={styles.people}>
      {people.map((p) => (
        <Link key={p.id} to={`/people/${p.id}`} className={styles.person} data-onboarding="child-card">
          <PersonAvatar
            avatar={p.avatar}
            gender={p.gender}
            alt=""
            className={`${styles.personPhoto} ${sickIds.has(p.id) ? styles.personSick : ''}`}
          />
          <span className={styles.personName}>{p.name}</span>
          {sickIds.has(p.id) && <span className={ui.srOnly}>, sick</span>}
        </Link>
      ))}
    </nav>
  );
}

/** Everyone who is sick, when it's more than one. A single illness is in the page header. */
export function SickNowCard({ people, illnesses }: { people: Person[]; illnesses: Illness[] }) {
  return (
    <Card title="Sick now">
      <div className={ui.rows}>
        {illnesses.map((i) => {
          const person = nameOf(people, i.person_id);
          return (
            <Link key={i.id} to={`/illnesses/${i.id}`} className={ui.row}>
              {person && (
                <PersonAvatar avatar={person.avatar} gender={person.gender} alt="" className={ui.avatarMd} />
              )}
              <span className={ui.rowText}>
                <span className={ui.rowTitle}>
                  {person?.name}, {lowerFirst(illnessTitle(i.illness_types))}
                </span>
                <span className={ui.rowSub}>
                  {[i.temperature && formatTemperature(i.temperature), i.symptoms?.trim()].filter(Boolean).join(', ')}
                </span>
              </span>
              <span className={ui.rowEnd}>Day {illnessDays(i)}</span>
            </Link>
          );
        })}
      </div>
    </Card>
  );
}

const SHOWN = 4;

/** `visits`: soonest first. `due`: past visits with nothing recorded, newest first. */
export function ComingUpCard({
  people,
  visits,
  due,
  canEdit,
}: {
  people: Person[];
  visits: Visit[];
  due: Visit[];
  canEdit: (personId: number) => boolean;
}) {
  const late = due.slice(0, 2);
  const next = visits.slice(0, SHOWN - late.length);
  const hidden = visits.length + due.length - next.length - late.length;
  return (
    <Card
      title="Coming up"
      action={
        <Link to="/visits" className={ui.link}>
          All visits
        </Link>
      }
    >
      {visits.length + due.length === 0 ? (
        <p className={ui.empty}>Nothing booked. Log a visit with a future date to see it here.</p>
      ) : (
        <div className={ui.rows}>
          {late.map((v) => {
            const name = nameOf(people, v.person_id)?.name;
            const title = visitTitle(v);
            return (
              <Link key={v.id} to={`/visits/${v.id}${canEdit(v.person_id) ? '/edit' : ''}`} className={ui.row}>
                <VisitTypeChip type={v.visit_type} size={34} />
                <span className={ui.rowText}>
                  <span className={ui.rowTitle}>{name ? `${name}, ${lowerFirst(title)}` : title}</span>
                  <span className={`${ui.rowSub} ${styles.due}`}>
                    {canEdit(v.person_id) ? 'Add how it went' : 'Needs results'}
                  </span>
                </span>
                <span className={ui.rowEnd}>
                  <b>{formatDay(v.visit_date)}</b>
                  {formatDaysAway(v.visit_date)}
                </span>
              </Link>
            );
          })}
          {next.map((v) => {
            const weekday = parseDay(v.visit_date).toLocaleDateString('en-US', { weekday: 'short' });
            const name = nameOf(people, v.person_id)?.name;
            const title = visitTitle(v);
            return (
              <Link key={v.id} to={`/visits/${v.id}`} className={ui.row}>
                <VisitTypeChip type={v.visit_type} size={34} />
                <span className={ui.rowText}>
                  <span className={ui.rowTitle}>{name ? `${name}, ${lowerFirst(title)}` : title}</span>
                  <span className={ui.rowSub}>
                    {weekday} {v.visit_time ? formatTime(v.visit_time) : ''}
                  </span>
                </span>
                <span className={ui.rowEnd}>
                  <b>{formatDay(v.visit_date)}</b>
                  {formatDaysAway(v.visit_date)}
                </span>
              </Link>
            );
          })}
          {hidden > 0 && (
            <Link to="/visits" className={`${ui.row} ${ui.small}`}>
              {hidden} more
            </Link>
          )}
        </div>
      )}
    </Card>
  );
}

/** `visits`: newest first. */
export function RecentCard({ people, visits }: { people: Person[]; visits: Visit[] }) {
  const recent = visits.filter((v) => !isUpcoming(v) && !needsResults(v)).slice(0, 4);
  return (
    <Card title="Recent">
      {recent.length === 0 ? (
        <p className={ui.empty}>Past visits will show up here.</p>
      ) : (
        <div>
          {recent.map((v) => {
            const person = nameOf(people, v.person_id);
            return (
              <Link key={v.id} to={`/visits/${v.id}`} className={`${ui.row} ${styles.recent}`}>
                {person && (
                  <PersonAvatar
                    avatar={person.avatar}
                    gender={person.gender}
                    alt=""
                    className={ui.avatarMd}
                  />
                )}
                <span className={ui.rowText}>
                  <span className={ui.rowTitle}>{visitTitle(v)}</span>
                  <span className={ui.rowSub}>
                    <VisitTypeIcon type={v.visit_type} size={14} />
                    {person?.name}
                  </span>
                </span>
                <span className={ui.rowEnd}>{formatRelativeDay(v.visit_date)}</span>
              </Link>
            );
          })}
        </div>
      )}
    </Card>
  );
}

export function FamilyCard({
  people,
  visits,
  className,
}: {
  people: Person[];
  visits: Visit[];
  className?: string;
}) {
  const rows = useMemo(
    () =>
      people.map((person) => {
        const own = visits.filter((v) => v.person_id === person.id);
        const points = growthPoints(person, visits).filter((p) => p.age > 0);
        return {
          person,
          height: latest(points, 'height')?.height,
          weight: latest(points, 'weight')?.weight,
          checkup: own.find((v) => v.visit_type === 'wellness' && !isUpcoming(v)),
          next: own.filter(isUpcoming).pop(),
        };
      }),
    [people, visits]
  );

  return (
    <Card title="Family" className={className}>
      <div className={ui.tableWrap}>
        <table className={ui.table}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Age</th>
              <th>Height</th>
              <th>Weight</th>
              <th>Last checkup</th>
              <th>Next visit</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ person, height, weight, checkup, next }) => (
              <tr key={person.id}>
                <td>
                  <Link to={`/people/${person.id}`} className={styles.name} data-onboarding="child-card">
                    <PersonAvatar
                      avatar={person.avatar}
                      gender={person.gender}
                      alt=""
                      className={ui.avatarSm}
                    />
                    {person.name}
                  </Link>
                </td>
                <td>{formatAgeLong(person.date_of_birth)}</td>
                <td>{height ? formatHeight(height, 0) : <Missing />}</td>
                <td>{weight ? formatWeight(weight) : <Missing />}</td>
                <td>{checkup ? formatDay(checkup.visit_date) : <Missing text="None yet" />}</td>
                <td>
                  {next ? (
                    `${visitTypeLabel(next.visit_type)}, ${formatDay(next.visit_date)}`
                  ) : (
                    <Missing text="None booked" />
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Missing({ text = 'Not recorded' }: { text?: string }) {
  return <span className={ui.muted}>{text}</span>;
}

/** The last four months or so, one square per day. */
export function SickDaysCard({ people, illnesses }: { people: Person[]; illnesses: Illness[] }) {
  const to = toDayKey(new Date());
  const start = new Date();
  start.setDate(start.getDate() - start.getDay() - 16 * 7);
  const from = toDayKey(start);
  const days = useMemo(() => sickDays(illnesses, from, to), [illnesses, from, to]);
  const recent = illnesses.filter((i) => (i.end_date ?? to) >= from).slice(0, 3);

  return (
    <Card
      title="Recent sick days"
      action={
        <Link to="/illnesses" className={ui.link}>
          Illness
        </Link>
      }
    >
      <DayHeatmap from={from} to={to} days={days} people={people} />
      <ul className={styles.sick}>
        {recent.length === 0 && <li className={ui.muted}>No one has been sick lately.</li>}
        {recent.map((i) => (
          <li key={i.id}>
            <span>
              <b>{nameOf(people, i.person_id)?.name}</b>{' '}
              <span className={ui.muted}>{lowerFirst(illnessTitle(i.illness_types))}</span>
            </span>
            <span className={ui.muted}>{isSickNow(i) ? 'now' : plural(illnessDays(i), 'day')}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
