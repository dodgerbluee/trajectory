import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useFamilyPermissions } from '@/contexts/FamilyPermissionsContext';
import Card from '@shared/components/Card';
import LineChart from '@shared/components/charts/LineChart';
import PercentileBar from '@shared/components/charts/PercentileBar';
import VisitTypeChip from '@shared/components/VisitTypeChip';
import { VISIT_TYPES } from '@shared/components/VisitTypeFilter';
import {
  daysBetween,
  formatAgeShort,
  formatDay,
  formatHeight,
  formatWeight,
  growthPoints,
  illnessDetail,
  illnessTitle,
  isUpcoming,
  latest,
  visitFact,
  visitTitle,
  visitTypeLabel,
} from '@lib/health';
import type { Illness, Person, Visit } from '@shared/types/api';
import { gridSteps } from '@lib/units';
import { HEIGHT_STEPS, heightTick } from '@features/medical/components/growth-metrics';
import ui from '@shared/styles/ui.module.css';
import styles from './PersonOverview.module.css';

/** Kinds of visit people book ahead; nobody books a fever. */
const BOOKABLE = new Set(['wellness', 'vision', 'dental']);

interface PersonOverviewProps {
  person: Person;
  /** This person's, newest first. */
  visits: Visit[];
  illnesses: Illness[];
  onOpenTab: (tab: string) => void;
}

function PersonOverview({ person, visits, illnesses, onOpenTab }: PersonOverviewProps) {
  const thisYear = new Date().getFullYear();
  const past = visits.filter((v) => !isUpcoming(v));
  const illnessThisYear = illnesses.filter((i) => i.start_date.startsWith(String(thisYear)));

  return (
    <div className={styles.grid}>
      <GrowthCard person={person} visits={visits} onOpenTab={onOpenTab} />
      <LastAndNext person={person} visits={visits} />

      <Card
        title="History"
        action={
          past.length > 0 && (
            <button type="button" className={ui.link} onClick={() => onOpenTab('visits')}>
              All visits
            </button>
          )
        }
      >
        {past.length === 0 ? (
          <p className={ui.empty}>Visits you log will show up here.</p>
        ) : (
          <div className={ui.rows}>
            {past.slice(0, 5).map((v) => (
              <Link key={v.id} to={`/visits/${v.id}`} className={ui.row}>
                <VisitTypeChip type={v.visit_type} size={32} />
                <span className={`${ui.rowText} ${ui.rowTitle}`}>{visitTitle(v)}</span>
                <span className={`${ui.rowText} ${styles.fact}`}>{visitFact(v)}</span>
                <span className={ui.rowEnd}>{formatDay(v.visit_date)}</span>
              </Link>
            ))}
          </div>
        )}
      </Card>

      <Card
        title={`Illness in ${thisYear}`}
        action={
          illnesses.length > 0 && (
            <button type="button" className={ui.link} onClick={() => onOpenTab('illnesses')}>
              See days
            </button>
          )
        }
      >
        {illnessThisYear.length === 0 ? (
          <p className={ui.empty}>Not sick this year.</p>
        ) : (
          <div className={ui.rows}>
            {illnessThisYear.slice(0, 4).map((i) => (
              <Link key={i.id} to={`/illnesses/${i.id}`} className={ui.row}>
                <span className={ui.rowText}>
                  <span className={ui.rowTitle}>{illnessTitle(i.illness_types)}</span>
                  <span className={ui.rowSub}>{illnessDetail(i)}</span>
                </span>
                <span className={ui.rowEnd}>
                  <div>{formatDay(i.start_date)}</div>
                  {i.severity != null && <div>Severity {i.severity}</div>}
                </span>
              </Link>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function GrowthCard({
  person,
  visits,
  onOpenTab,
}: Pick<PersonOverviewProps, 'person' | 'visits' | 'onOpenTab'>) {
  const points = useMemo(() => growthPoints(person, visits), [person, visits]);
  const [height, weight, bmi] = (['height', 'weight', 'bmi'] as const).map((m) => latest(points, m));
  const heights = points.filter((p) => p.height != null);

  // How much they grew over roughly the last year, while they are still growing
  const lastHeight = heights[heights.length - 1];
  const yearAgo =
    lastHeight &&
    [...heights].reverse().find((p) => {
      const days = daysBetween(p.date, lastHeight.date);
      return days >= 300 && days <= 430;
    });
  const grew =
    yearAgo && lastHeight.height != null && yearAgo.height != null
      ? Math.round((lastHeight.height - yearAgo.height) * 2) / 2
      : 0;

  if (points.length === 0) {
    return (
      <Card title="Growth">
        <p className={ui.empty}>Add height and weight to a checkup to start a growth chart.</p>
      </Card>
    );
  }

  return (
    <Card
      title="Growth"
      action={
        <button type="button" className={ui.link} onClick={() => onOpenTab('metrics')}>
          {grew > 0 ? `${formatHeight(grew)} in the last year` : 'All charts'}
        </button>
      }
    >
      <div className={styles.measures}>
        {height?.height != null && (
          <PercentileBar label="Height" value={formatHeight(height.height)} percentile={height.heightPercentile} />
        )}
        {weight?.weight != null && (
          <PercentileBar label="Weight" value={formatWeight(weight.weight)} percentile={weight.weightPercentile} />
        )}
        {bmi?.bmi != null && (
          <PercentileBar label="BMI" value={bmi.bmi.toFixed(1)} percentile={bmi.bmiPercentile} />
        )}
      </div>
      {heights.length > 1 && (
        <LineChart
          label={`Height for ${person.name}: ${heights.map((p) => `${formatHeight(p.height as number)} at ${formatAgeShort(p.age)}`).join(', ')}`}
          points={heights.map((p) => ({ x: p.age, y: p.height as number }))}
          ySteps={gridSteps('length', HEIGHT_STEPS)}
          xSteps={[0.25, 0.5, 1, 2, 3, 5, 10, 20]}
          formatY={heightTick}
          formatX={(age) => (age === 0 ? 'Birth' : age < 1 ? `${Math.round(age * 12)} mo` : `${age} yr${age === 1 ? '' : 's'}`)}
          describe={(p, i) => `${formatHeight(p.y)}, ${formatDay(heights[i].date)}`}
          height={170}
        />
      )}
    </Card>
  );
}

function LastAndNext({ person, visits }: { person: Person; visits: Visit[] }) {
  const canEdit = useFamilyPermissions().canEditRecords(person);
  const upcoming = visits.filter(isUpcoming).reverse();

  return (
    <Card title="Last and next visits">
      <table className={ui.table}>
        <thead>
          <tr>
            <th>Type</th>
            <th>Last</th>
            <th>Next</th>
          </tr>
        </thead>
        <tbody>
          {VISIT_TYPES.map((type) => {
            const last = visits.find((v) => v.visit_type === type && !isUpcoming(v));
            const next = upcoming.find((v) => v.visit_type === type);
            return (
              <tr key={type}>
                <td>
                  <span className={styles.type}>
                    <VisitTypeChip type={type} size={30} />
                    {visitTypeLabel(type)}
                  </span>
                </td>
                <td>
                  {last ? (
                    <Link to={`/visits/${last.id}`} className={styles.date}>
                      {formatDay(last.visit_date)}
                    </Link>
                  ) : (
                    <span className={ui.muted}>None</span>
                  )}
                </td>
                <td>
                  {next ? (
                    <Link to={`/visits/${next.id}`} className={styles.date}>
                      {formatDay(next.visit_date)}
                    </Link>
                  ) : (
                    canEdit &&
                    BOOKABLE.has(type) && (
                      <Link
                        to={`/people/${person.id}/visits/new?type=${type}&book`}
                        className={ui.link}
                        aria-label={`Book a ${visitTypeLabel(type).toLowerCase()} visit`}
                      >
                        Book
                      </Link>
                    )
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}

export default PersonOverview;
