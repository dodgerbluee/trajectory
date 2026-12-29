import { useMemo, useState } from 'react';
import Card from '@shared/components/Card';
import DayHeatmap, { HeatmapLegend } from '@shared/components/charts/DayHeatmap';
import { formatDay, joinNames, sickDays } from '@lib/health';
import type { Illness, Person } from '@shared/types/api';
import ui from '@shared/styles/ui.module.css';

interface IllnessYearProps {
  year: number;
  illnesses: Illness[];
  people: Person[];
  /** Counts need no legend when only one person can be sick. */
  showLegend?: boolean;
}

/** A year of sick days, with the pressed day spelled out underneath. */
function IllnessYear({ year, illnesses, people, showLegend = true }: IllnessYearProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const [from, to] = [`${year}-01-01`, `${year}-12-31`];
  const days = useMemo(() => sickDays(illnesses, from, to), [illnesses, from, to]);
  const names = new Map(people.map((p) => [p.id, p.name]));
  const day = picked && days.has(picked) ? picked : null;

  return (
    <Card>
      <DayHeatmap
        from={from}
        to={to}
        days={days}
        people={people}
        selectedDay={day}
        onSelectDay={(d) => setPicked(d === day ? null : d)}
      />
      {showLegend && <HeatmapLegend />}
      <p className={`${ui.small} ${ui.muted}`} style={{ margin: 'var(--spacing-sm) 0 0' }} aria-live="polite">
        {day
          ? `${formatDay(day)}: ${joinNames([...(days.get(day) ?? [])].map((id) => names.get(id) ?? 'Someone'))}`
          : days.size
            ? 'Press a day to see who was sick.'
            : 'No sick days.'}
      </p>
    </Card>
  );
}

export default IllnessYear;
