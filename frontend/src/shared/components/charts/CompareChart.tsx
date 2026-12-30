import { useState, type PointerEvent } from 'react';
import { useElementWidth } from '@shared/hooks';
import type { ChartPoint } from './LineChart';
import { pressable } from './pressable';
import { CHART_HEIGHT, linePath, nearestBy, niceTicks, readingsAt, yTickCount } from './scale';
import styles from './charts.module.css';

interface CompareSeries {
  id: number;
  name: string;
  color: string;
  points: ChartPoint[];
}

interface CompareChartProps {
  /** Read out instead of the picture. */
  label: string;
  series: CompareSeries[];
  hidden: ReadonlySet<number>;
  onToggle: (id: number) => void;
  band?: [number, number];
  yTicks?: number[];
  ySteps?: number[];
  xSteps: number[];
  formatY: (y: number) => string;
  formatX: (x: number) => string;
  /** For the readout. */
  formatValue: (y: number) => string;
  formatAge: (x: number) => string;
  height?: number;
  /** Makes the chart pressable, to open a bigger one. */
  onExpand?: () => void;
}

/** Room to leave so the readout stays inside narrow charts. */
const READOUT_WIDTH = 215;
const PAD = { top: 10, right: 14, bottom: 24, left: 40 };

/** Several people on one chart, each in their own color. The legend shows and hides them. */
function CompareChart({
  label,
  series,
  hidden,
  onToggle,
  band,
  yTicks,
  ySteps,
  xSteps,
  formatY,
  formatX,
  formatValue,
  formatAge,
  height = CHART_HEIGHT,
  onExpand,
}: CompareChartProps) {
  const { ref, width } = useElementWidth<HTMLDivElement>(320);
  /** The age being pointed at, always one that somebody was measured at. */
  const [age, setAge] = useState<number | null>(null);

  const shown = series.filter((s) => !hidden.has(s.id));
  const all = shown.flatMap((s) => s.points);
  const xs = all.map((p) => p.x);
  const ys = all.map((p) => p.y);
  const [xMin, xMax] = all.length ? [Math.min(...xs), Math.max(...xs)] : [0, 1];
  const yScale =
    yTicks ?? (all.length ? niceTicks(Math.min(...ys), Math.max(...ys), yTickCount(height), ySteps) : [0, 1]);
  const [yLow, yHigh] = [yScale[0], yScale[yScale.length - 1]];

  const plotWidth = Math.max(40, width - PAD.left - PAD.right);
  const X = (x: number) => PAD.left + ((x - xMin) / (xMax - xMin || 1)) * plotWidth;
  const Y = (y: number) =>
    PAD.top + (1 - (y - yLow) / (yHigh - yLow || 1)) * (height - PAD.top - PAD.bottom);
  const xTicks = niceTicks(xMin, xMax, Math.max(2, Math.floor(plotWidth / 70)), xSteps).filter(
    (t) => t >= xMin - 1e-6 && t <= xMax + 1e-6
  );

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const nearest = nearestBy(all, (p) => Math.abs(X(p.x) - x));
    setAge(nearest?.x ?? null);
  };

  const readings = age == null ? [] : readingsAt(shown, age);

  return (
    <>
      <div
        ref={ref}
        className={`${styles.chart} ${onExpand ? styles.expandable : ''}`}
        style={{ height }}
        {...pressable(onExpand)}
        aria-label={label}
        onPointerMove={onPointerMove}
        onPointerDown={onPointerMove}
        onPointerLeave={(e) => e.pointerType !== 'touch' && setAge(null)}
      >
        {all.length > 0 && (
          <svg width={width} height={height} aria-hidden="true">
            {band && (
              <rect
                x={PAD.left}
                width={plotWidth}
                y={Y(band[1])}
                height={Y(band[0]) - Y(band[1])}
                className={styles.band}
              />
            )}
            {yScale.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={PAD.left + plotWidth} y1={Y(t)} y2={Y(t)} className={styles.grid} />
                <text x={0} y={Y(t)} dy="0.35em" className={styles.tick}>
                  {formatY(t)}
                </text>
              </g>
            ))}
            {xTicks.map((t) => (
              <text key={t} x={X(t)} y={height - 4} textAnchor="middle" className={styles.tick}>
                {formatX(t)}
              </text>
            ))}
            {age != null && (
              <line x1={X(age)} x2={X(age)} y1={PAD.top} y2={height - PAD.bottom} className={styles.cursor} />
            )}
            {shown.map((s) => (
              <g key={s.id}>
                <path
                  d={linePath(s.points.map((p) => [X(p.x), Y(p.y)]))}
                  className={styles.line}
                  style={{ stroke: s.color }}
                />
                {s.points.map((p, i) => (
                  <circle
                    key={i}
                    cx={X(p.x)}
                    cy={Y(p.y)}
                    r={s.points.length > 24 ? 2 : 3}
                    className={styles.dot}
                    style={{ fill: s.color }}
                  />
                ))}
              </g>
            ))}
            {readings.map(
              ({ series: s, point }) =>
                point && (
                  <circle
                    key={s.id}
                    cx={X(point.x)}
                    cy={Y(point.y)}
                    r={5.5}
                    className={styles.dot}
                    style={{ fill: s.color }}
                  />
                )
            )}
          </svg>
        )}
        {age != null && readings.length > 0 && (
          <div
            className={styles.readout}
            style={
              X(age) > width / 2
                ? { right: Math.max(0, Math.min(width - X(age) + 12, width - READOUT_WIDTH)) }
                : { left: Math.max(0, Math.min(X(age) + 12, width - READOUT_WIDTH)) }
            }
          >
            <div className={styles.readoutTitle}>Around {formatAge(age)}</div>
            {readings.map(({ series: s, point }) => (
              <div key={s.id} className={styles.reading}>
                <span className={styles.key} style={{ backgroundColor: s.color }} />
                <span className={styles.readingName}>{s.name}</span>
                {point ? <b>{formatValue(point.y)}</b> : <span className={styles.noReading}>None</span>}
                <span className={styles.readingAge}>
                  {point && formatAge(point.x) !== formatAge(age) && `at ${formatAge(point.x)}`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className={styles.people} role="group" aria-label="People on the charts">
        {series.map((s) => (
          <button
            key={s.id}
            type="button"
            className={styles.person}
            aria-pressed={!hidden.has(s.id)}
            onClick={() => onToggle(s.id)}
          >
            <span className={styles.key} style={{ backgroundColor: s.color }} />
            {s.name}
          </button>
        ))}
      </div>
    </>
  );
}

export default CompareChart;
