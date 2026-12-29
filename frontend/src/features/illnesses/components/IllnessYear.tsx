import { useMemo, useState } from 'react';
import Card from '@shared/components/Card';
import DayHeatmap, { HeatmapLegend } from '@shared/components/charts/DayHeatmap';
import { formatDay, illnessStats, joinNames, severityDays, severityLevel, sickDays } from '@lib/health';
import type { Illness, Person } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';
import detail from '@shared/styles/detail.module.css';

interface IllnessYearProps {
  year: number;
  illnesses: Illness[];
  people: Person[];
  /** Only one person here, so shade by how sick they were instead of how many. */
  bySeverity?: boolean;
}

/** A year of sick days, with the pressed day spelled out underneath. */
function IllnessYear({ year, illnesses, people, bySeverity = false }: IllnessYearProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const [from, to] = [`${year}-01-01`, `${year}-12-31`];
  const days = useMemo(() => sickDays(illnesses, from, to), [illnesses, from, to]);
  const severity = useMemo(
    () => (bySeverity ? severityDays(illnesses, from, to) : null),
    [bySeverity, illnesses, from, to]
  );
  const levels = useMemo(
    () => severity && new Map([...severity].map(([d, s]) => [d, severityLevel(s)])),
    [severity]
  );
  const stats = useMemo(() => illnessStats(illnesses, from, to, bySeverity), [illnesses, from, to, bySeverity]);
  const names = new Map(people.map((p) => [p.id, p.name]));
  const day = picked && days.has(picked) ? picked : null;

  return (
    <Card>
      {days.size > 0 && (
        <dl className={detail.stats} style={{ marginBottom: 'var(--spacing-md)' }}>
          <Stat label="Illnesses" value={stats.illnesses} />
          <Stat label={bySeverity ? 'Sick days' : 'Sick days, added up'} value={stats.sickDays} />
          {bySeverity ? (
            <Stat label="Worst severity" value={stats.worstSeverity && `${stats.worstSeverity} of 10`} />
          ) : (
            <Stat label="Most sick at once" value={stats.mostAtOnce} />
          )}
          <Stat label="Worst day" value={stats.worstDay && formatDay(stats.worstDay)} />
        </dl>
      )}
      <DayHeatmap
        from={from}
        to={to}
        days={days}
        people={people}
        levels={levels ?? undefined}
        selectedDay={day}
        onSelectDay={(d) => setPicked(d === day ? null : d)}
      />
      {(!bySeverity || days.size > 0) && <HeatmapLegend severity={bySeverity} />}
      <p className={`${ui.small} ${ui.muted}`} style={{ margin: 'var(--spacing-sm) 0 0' }} aria-live="polite">
        {day
          ? `${formatDay(day)}: ${joinNames([...(days.get(day) ?? [])].map((id) => names.get(id) ?? 'Someone'))}${
              severity?.get(day) ? `, severity ${severity.get(day)} of 10` : ''
            }`
          : days.size
            ? bySeverity
              ? 'Press a day to see how bad it was.'
              : 'Press a day to see who was sick.'
            : 'No sick days.'}
      </p>
    </Card>
  );
}

function Stat({ label, value }: { label: string; value: string | number | null }) {
  if (value == null) return null;
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

export default IllnessYear;
