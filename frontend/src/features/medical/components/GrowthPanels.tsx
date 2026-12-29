import { useMemo } from 'react';
import Card from '@shared/components/Card';
import LineChart from '@shared/components/charts/LineChart';
import {
  formatAgeShort,
  formatDay,
  formatHeight,
  formatWeight,
  growthPoints,
  latest,
  ordinal,
} from '@lib/health';
import type { GrowthMetric } from '@lib/health';
import type { Person, Visit } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import styles from './GrowthPanels.module.css';

interface GrowthPanelsProps {
  person: Person;
  visits: Visit[];
  /** Drawn in gray at the same age, for comparison. */
  siblings?: Person[];
}

interface Panel {
  title: string;
  metric: GrowthMetric;
  format: (value: number) => string;
  formatTick?: (value: number) => string;
  ySteps?: number[];
  percentile?: boolean;
}

const feet = (inches: number) => (inches % 12 ? `${inches}″` : `${inches / 12} ft`);
const plain = (n: number) => String(n);

const PANELS: Panel[] = [
  { title: 'Height', metric: 'height', format: formatHeight, formatTick: feet, ySteps: [2, 6, 12, 24] },
  { title: 'Weight', metric: 'weight', format: (v) => formatWeight(v), formatTick: plain },
  { title: 'Height percentile', metric: 'heightPercentile', format: ordinal, percentile: true },
  { title: 'Weight percentile', metric: 'weightPercentile', format: ordinal, percentile: true },
  { title: 'BMI', metric: 'bmi', format: (v) => v.toFixed(1), formatTick: plain },
  { title: 'BMI percentile', metric: 'bmiPercentile', format: ordinal, percentile: true },
  { title: 'Head size', metric: 'head', format: (v) => `${v}″`, formatTick: (v) => `${v}″` },
  { title: 'Head size percentile', metric: 'headPercentile', format: ordinal, percentile: true },
];

function ageTick(age: number): string {
  if (age === 0) return 'Birth';
  return Number.isInteger(age) ? `${age} yr${age === 1 ? '' : 's'}` : `${Math.round(age * 12)} mo`;
}

/** Every growth chart we have data for, plus the numbers behind them. */
function GrowthPanels({ person, visits, siblings = [] }: GrowthPanelsProps) {
  const points = useMemo(() => growthPoints(person, visits), [person, visits]);
  const siblingPoints = useMemo(
    () => siblings.map((s) => growthPoints(s, visits)),
    [siblings, visits]
  );

  if (points.length === 0) {
    return (
      <Card>
        <p className={ui.empty}>
          No measurements yet. Add height and weight to a visit and they’ll chart here.
        </p>
      </Card>
    );
  }

  const measured = [...points].reverse();

  return (
    <div className={styles.grid}>
      {PANELS.map((panel) => {
        const own = points.filter((p) => p[panel.metric] != null);
        // Birth on its own says nothing about growth.
        if (own.length === 0 || (own.length === 1 && own[0].age === 0)) return null;
        const last = latest(points, panel.metric);
        const value = (p: (typeof own)[number]) => p[panel.metric] as number;
        return (
          <Card
            key={panel.metric}
            title={panel.title}
            action={last && `${panel.format(value(last))} at ${formatAgeShort(last.age)}`}
          >
            <LineChart
              label={`${panel.title} for ${person.name}: ${own.map((p) => `${panel.format(value(p))} at ${formatAgeShort(p.age)}`).join(', ')}`}
              points={own.map((p) => ({ x: p.age, y: value(p) }))}
              others={
                panel.percentile
                  ? []
                  : siblingPoints
                      .map((s) =>
                        s.filter((p) => p[panel.metric] != null).map((p) => ({ x: p.age, y: value(p) }))
                      )
                      .filter((s) => s.length > 1)
              }
              band={panel.percentile ? [25, 75] : undefined}
              yTicks={panel.percentile ? [0, 25, 50, 75, 100] : undefined}
              ySteps={panel.ySteps}
              xSteps={[0.25, 0.5, 1, 2, 3, 5, 10, 20]}
              formatY={panel.percentile ? plain : (panel.formatTick ?? panel.format)}
              formatX={ageTick}
              describe={(p, i) => `${panel.format(p.y)}, ${formatDay(own[i].date)}`}
            />
          </Card>
        );
      })}
      <Card className={styles.table}>
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Age</th>
                <th>Date</th>
                <th className={ui.number}>Height</th>
                <th className={ui.number}>Percentile</th>
                <th className={ui.number}>Weight</th>
                <th className={ui.number}>Percentile</th>
              </tr>
            </thead>
            <tbody>
              {measured.map((p) => (
                <tr key={`${p.date}-${p.visitId}`}>
                  <td>{formatAgeShort(p.age)}</td>
                  <td className={ui.muted}>{formatDay(p.date)}</td>
                  <td className={`${ui.number} ${ui.strong}`}>{p.height != null ? formatHeight(p.height) : ''}</td>
                  <td className={`${ui.number} ${ui.muted}`}>
                    {p.heightPercentile != null ? ordinal(p.heightPercentile) : ''}
                  </td>
                  <td className={`${ui.number} ${ui.strong}`}>{p.weight != null ? formatWeight(p.weight) : ''}</td>
                  <td className={`${ui.number} ${ui.muted}`}>
                    {p.weightPercentile != null ? ordinal(p.weightPercentile) : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export default GrowthPanels;
