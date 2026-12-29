import { useState, type PointerEvent } from 'react';
import { useElementWidth } from '@shared/hooks';
import type { ChartPoint } from './LineChart';
import { linePath, niceTicks } from './scale';
import styles from './charts.module.css';

export interface CompareSeries {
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
  describe: (series: CompareSeries, point: ChartPoint) => string;
  height?: number;
}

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
  describe,
  height = 170,
}: CompareChartProps) {
  const { ref, width } = useElementWidth<HTMLDivElement>(320);
  const [active, setActive] = useState<{ id: number; index: number } | null>(null);

  const shown = series.filter((s) => !hidden.has(s.id));
  const all = shown.flatMap((s) => s.points);
  const xs = all.map((p) => p.x);
  const ys = all.map((p) => p.y);
  const [xMin, xMax] = all.length ? [Math.min(...xs), Math.max(...xs)] : [0, 1];
  const yScale =
    yTicks ?? (all.length ? niceTicks(Math.min(...ys), Math.max(...ys), 4, ySteps) : [0, 1]);
  const [yLow, yHigh] = [yScale[0], yScale[yScale.length - 1]];

  const plotWidth = Math.max(40, width - PAD.left - PAD.right);
  const X = (x: number) => PAD.left + ((x - xMin) / (xMax - xMin || 1)) * plotWidth;
  const Y = (y: number) =>
    PAD.top + (1 - (y - yLow) / (yHigh - yLow || 1)) * (height - PAD.top - PAD.bottom);
  const xTicks = niceTicks(xMin, xMax, Math.max(2, Math.floor(plotWidth / 70)), xSteps).filter(
    (t) => t >= xMin - 1e-6 && t <= xMax + 1e-6
  );

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    let nearest: typeof active = null;
    let best = Infinity;
    for (const s of shown) {
      s.points.forEach((p, index) => {
        const distance = Math.hypot(X(p.x) - x, Y(p.y) - y);
        if (distance < best) {
          best = distance;
          nearest = { id: s.id, index };
        }
      });
    }
    setActive(nearest);
  };

  const current = shown.find((s) => s.id === active?.id);
  const point = current && active ? current.points[active.index] : undefined;

  return (
    <>
      <div
        ref={ref}
        className={styles.chart}
        style={{ height }}
        role="img"
        aria-label={label}
        onPointerMove={onPointerMove}
        onPointerLeave={() => setActive(null)}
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
            {current && point && (
              <circle
                cx={X(point.x)}
                cy={Y(point.y)}
                r={5.5}
                className={styles.dot}
                style={{ fill: current.color }}
              />
            )}
          </svg>
        )}
        {current && point && (
          <div
            className={styles.tooltip}
            style={{
              left: Math.min(Math.max(X(point.x), 96), Math.max(96, width - 96)),
              top: Y(point.y) > 50 ? Y(point.y) - 12 : Y(point.y) + 40,
            }}
          >
            <span className={styles.key} style={{ backgroundColor: current.color }} />
            {describe(current, point)}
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
