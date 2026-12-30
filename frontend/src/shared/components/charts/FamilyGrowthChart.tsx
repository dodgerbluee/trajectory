import { Link } from 'react-router-dom';
import PersonAvatar from '@features/people/components/PersonAvatar';
import { useElementWidth } from '@shared/hooks';
import { formatHeight, parseDay } from '@lib/health';
import type { GrowthPoint } from '@lib/health';
import { gridSteps, getUnits, round, toShown } from '@lib/units';
import type { Person } from '@shared/types/api';
import { linePath, niceTicks } from './scale';
import styles from './charts.module.css';

interface GrowthLine {
  person: Person;
  points: GrowthPoint[];
}

interface FamilyGrowthChartProps {
  lines: GrowthLine[];
  height?: number;
  /** Hide names on small or decorative charts. */
  showNames?: boolean;
}

const FOOT = 12;
const LABEL_GAP = 21;
/** Room for "5 ft" before the lines start. */
const LEFT = 30;

function tickLabel(inches: number): string {
  return getUnits() === 'metric' ? `${round(toShown('length', inches), 0)}` : `${inches / FOOT} ft`;
}

/** Everyone's height over the years, each line ending at its person. */
function FamilyGrowthChart({ lines, height = 184, showNames = true }: FamilyGrowthChartProps) {
  const { ref, width } = useElementWidth<HTMLDivElement>(340);

  const drawn = lines
    .map(({ person, points }) => ({
      person,
      points: points
        .filter((p) => p.height != null)
        .map((p) => ({ x: parseDay(p.date).getTime(), y: p.height as number })),
    }))
    .filter((l) => l.points.length > 0);
  if (drawn.length === 0) return null;

  const right = showNames ? 136 : 36;
  const [top, bottom] = [20, 24];
  const all = drawn.flatMap((l) => l.points);
  const [xMin, xMax] = [Math.min(...all.map((p) => p.x)), Math.max(...all.map((p) => p.x))];
  const yTicks = niceTicks(
    Math.min(...all.map((p) => p.y)),
    Math.max(...all.map((p) => p.y)),
    4,
    getUnits() === 'metric' ? gridSteps('length')?.filter((step) => step > 7) : [FOOT, 2 * FOOT]
  );
  const [yLow, yHigh] = [yTicks[0], yTicks[yTicks.length - 1]];
  const plotWidth = Math.max(60, width - right);
  const X = (x: number) => ((x - xMin) / (xMax - xMin || 1)) * (plotWidth - LEFT - 4) + LEFT;
  const Y = (y: number) => top + (1 - (y - yLow) / (yHigh - yLow || 1)) * (height - top - bottom);

  const years = niceTicks(
    new Date(xMin).getFullYear() + 1,
    new Date(xMax).getFullYear(),
    Math.max(2, Math.floor(plotWidth / 60)),
    [1, 2, 3, 4, 5, 10]
  )
    .map((year) => ({ year, x: X(new Date(year, 0, 1).getTime()) }))
    .filter((t) => t.x >= LEFT && t.x <= plotWidth - 10);

  // Labels in height order, pushed down just enough not to overlap, then
  // pulled back up if the last one would fall off the bottom.
  const ends = [...drawn]
    .map((l) => ({ ...l, last: l.points[l.points.length - 1] }))
    .sort((a, b) => b.last.y - a.last.y);
  const labelY: number[] = [];
  ends.forEach((l, i) => {
    labelY.push(Math.max(Y(l.last.y), i ? labelY[i - 1] + LABEL_GAP : 10));
  });
  for (let i = labelY.length - 1; i >= 0; i--) {
    const limit = i === labelY.length - 1 ? height - 10 : labelY[i + 1] - LABEL_GAP;
    labelY[i] = Math.min(labelY[i], limit);
  }

  return (
    <div ref={ref} className={styles.chart} style={{ height }}>
      <svg width={width} height={height} aria-hidden="true">
        {yTicks.map((t) => (
          <line key={t} x1={0} x2={plotWidth} y1={Y(t)} y2={Y(t)} className={styles.grid} />
        ))}
        {years.map((t) => (
          <text key={t.year} x={t.x} y={height - 4} textAnchor="middle" className={styles.tick}>
            {t.year}
          </text>
        ))}
        {drawn.map((l) => (
          <path
            key={l.person.id}
            d={linePath(l.points.map((p) => [X(p.x), Y(p.y)]))}
            className={styles.line}
          />
        ))}
        {ends.map((l, i) => (
          <path
            key={l.person.id}
            d={linePath([
              [X(l.last.x), Y(l.last.y)],
              [plotWidth + 6, labelY[i]],
            ])}
            className={styles.leader}
          />
        ))}
        {yTicks.map((t) => (
          <text key={t} x={0} y={Y(t) - 5} className={styles.tick}>
            {t > yLow ? tickLabel(t) : ''}
          </text>
        ))}
      </svg>
      {ends.map((l, i) => (
        <Link
          key={l.person.id}
          to={`/people/${l.person.id}`}
          className={styles.endLabel}
          style={{ left: plotWidth + 6, top: labelY[i] }}
        >
          <PersonAvatar
            avatar={l.person.avatar}
            gender={l.person.gender}
            alt=""
            className={styles.endAvatar}
          />
          <span className={showNames ? styles.endText : styles.hidden}>
            <b>{l.person.name}</b> {formatHeight(l.last.y, 0)}
          </span>
        </Link>
      ))}
    </div>
  );
}

export default FamilyGrowthChart;
