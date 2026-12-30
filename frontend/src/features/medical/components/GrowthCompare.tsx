import { useState } from 'react';
import { Link } from 'react-router-dom';
import Card from '@shared/components/Card';
import CompareChart from '@shared/components/charts/CompareChart';
import { formatAgeShort, formatHeight, formatWeight, latest, formatPercentile } from '@lib/health';
import type { GrowthMetric } from '@lib/health';
import type { ComparedPerson } from './growth-compare';
import GrowthCard from './GrowthCard';
import { GROWTH_PANELS, gridUnit, growthScale } from './growth-metrics';
import ui from '@shared/styles/ui.module.css';
import styles from './GrowthPanels.module.css';

/** Every growth chart with everyone on it, lined up by age. */
function GrowthCompare({ people }: { people: ComparedPerson[] }) {
  const [hidden, setHidden] = useState<ReadonlySet<number>>(new Set());

  const toggle = (id: number) =>
    setHidden((was) => {
      const next = new Set(was);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const newest = (entry: ComparedPerson, metric: GrowthMetric, format: (v: number) => string) => {
    const value = latest(entry.points, metric)?.[metric];
    return value != null ? format(value) : '';
  };

  return (
    <div className={styles.grid}>
      {GROWTH_PANELS.map((panel) => {
        const series = people
          .map(({ person, color, points }) => ({
            id: person.id,
            name: person.name,
            color,
            points: points
              .filter((p) => p[panel.metric] != null)
              .map((p) => ({ x: p.age, y: p[panel.metric] as number })),
          }))
          .filter((s) => s.points.some((p) => p.x > 0));
        if (series.length === 0) return null;
        return (
          <GrowthCard
            key={panel.metric}
            title={panel.title}
            note={gridUnit(panel)}
            chart={(size) => (
              <CompareChart
                {...size}
                label={`${panel.title} by age. Latest: ${series
                  .filter((s) => !hidden.has(s.id))
                  .map((s) => {
                    const last = s.points[s.points.length - 1];
                    return `${s.name} ${panel.format(last.y)} at ${formatAgeShort(last.x)}`;
                  })
                  .join(', ')}`}
                series={series}
                hidden={hidden}
                onToggle={toggle}
                {...growthScale(panel)}
                formatValue={panel.format}
                formatAge={formatAgeShort}
              />
            )}
          />
        );
      })}
      <Card className={styles.table} title="Latest">
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Age</th>
                <th className={ui.number}>Height</th>
                <th className={ui.number}>Percentile</th>
                <th className={ui.number}>Weight</th>
                <th className={ui.number}>Percentile</th>
              </tr>
            </thead>
            <tbody>
              {people.map((entry) => (
                <tr key={entry.person.id}>
                  <td>
                    <Link to={`/trends?person=${entry.person.id}`} className={ui.link}>
                      {entry.person.name}
                    </Link>
                  </td>
                  <td className={ui.muted}>
                    {formatAgeShort(entry.points[entry.points.length - 1].age)}
                  </td>
                  <td className={`${ui.number} ${ui.strong}`}>{newest(entry, 'height', formatHeight)}</td>
                  <td className={`${ui.number} ${ui.muted}`}>{newest(entry, 'heightPercentile', formatPercentile)}</td>
                  <td className={`${ui.number} ${ui.strong}`}>
                    {newest(entry, 'weight', (v) => formatWeight(v))}
                  </td>
                  <td className={`${ui.number} ${ui.muted}`}>{newest(entry, 'weightPercentile', formatPercentile)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

export default GrowthCompare;
