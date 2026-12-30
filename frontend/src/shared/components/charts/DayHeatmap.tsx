import { useLayoutEffect, useMemo, useRef } from 'react';
import { formatDay, joinNames, parseDay, toDayKey, todayKey } from '@lib/health';
import type { Person } from '@shared/types/api';
import styles from './charts.module.css';

interface DayHeatmapProps {
  /** First and last day, inclusive. */
  from: string;
  to: string;
  days: Map<string, Set<number>>;
  people: Person[];
  /** Shade from 1 to 3 for each day. Without it, darker means more people. */
  levels?: Map<string, number>;
  /** Makes sick days pressable. */
  onSelectDay?: (day: string) => void;
  selectedDay?: string | null;
  className?: string;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** One square per day, a column per week, darker when more people were sick or, with `levels`, sicker. */
function DayHeatmap({ from, to, days, people, levels, onSelectDay, selectedDay, className = '' }: DayHeatmapProps) {
  const { cells, months, weeks } = useMemo(() => {
    const start = parseDay(from);
    const offset = start.getDay();
    const end = parseDay(to);
    const cells: Array<{ key: string; column: number; row: number }> = [];
    const months: Array<{ name: string; column: number }> = [];
    for (const day = new Date(start); day <= end; day.setDate(day.getDate() + 1)) {
      const index = cells.length + offset;
      const column = Math.floor(index / 7) + 1;
      if (day.getDate() === 1) months.push({ name: MONTHS[day.getMonth()], column });
      cells.push({ key: toDayKey(day), column, row: (index % 7) + 2 });
    }
    return { cells, months, weeks: Math.ceil((cells.length + offset) / 7) };
  }, [from, to]);

  const today = todayKey();
  const names = new Map(people.map((p) => [p.id, p.name]));

  // On a narrow screen, start at the latest weeks, not in January.
  const scroller = useRef<HTMLDivElement>(null);
  const latest = cells.findLast((c) => c.key <= today)?.column ?? weeks;
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = (latest / weeks) * el.scrollWidth - el.clientWidth;
  }, [latest, weeks]);

  return (
    <div ref={scroller} className={`${styles.heatScroll} ${className}`}>
      <div className={styles.heat} style={{ '--weeks': weeks } as React.CSSProperties}>
        {months
          .filter((m) => m.column <= weeks - 1)
          .map((m) => (
            <span key={`${m.name}-${m.column}`} className={styles.heatMonth} style={{ gridColumn: `${m.column} / span 3` }}>
              {m.name}
            </span>
          ))}
        {cells.map(({ key, column, row }) => {
          const who = days.get(key);
          const level = levels?.get(key) ?? Math.min(3, who?.size ?? 0);
          const style = { gridColumn: column, gridRow: row };
          if (!who) {
            return (
              <span
                key={key}
                className={`${styles.day} ${key > today ? styles.dayAhead : ''}`}
                style={style}
              />
            );
          }
          const text = `${formatDay(key)}: ${joinNames([...who].map((id) => names.get(id) ?? 'Someone'))}`;
          return onSelectDay ? (
            <button
              key={key}
              type="button"
              className={`${styles.day} ${styles[`heat${level}`]}`}
              style={style}
              title={text}
              aria-label={text}
              aria-pressed={selectedDay === key}
              onClick={() => onSelectDay(key)}
            />
          ) : (
            <span key={key} className={`${styles.day} ${styles[`heat${level}`]}`} style={style} title={text} />
          );
        })}
      </div>
    </div>
  );
}

const PEOPLE_LEGEND = ['No one sick', '1 person', '2 people', '3 or more'];
const SEVERITY_LEGEND = ['Not sick', 'Mild or not rated', 'Moderate', 'Severe'];

export function HeatmapLegend({ severity = false }: { severity?: boolean }) {
  return (
    <ul className={styles.legend}>
      {(severity ? SEVERITY_LEGEND : PEOPLE_LEGEND).map((text, i) => (
        <li key={text}>
          <span className={`${styles.swatch} ${i ? styles[`heat${i}`] : ''}`} aria-hidden="true" />
          {text}
        </li>
      ))}
    </ul>
  );
}

export default DayHeatmap;
