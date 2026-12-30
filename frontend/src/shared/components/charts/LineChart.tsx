import { useState, type PointerEvent } from 'react';
import { useElementWidth } from '@shared/hooks';
import { pressable } from './pressable';
import { linePath, niceTicks, yTickCount } from './scale';
import styles from './charts.module.css';

export interface ChartPoint {
  x: number;
  y: number;
}

interface LineChartProps {
  /** Read out instead of the picture. */
  label: string;
  points: ChartPoint[];
  /** Drawn thin and gray behind the main line. */
  others?: ChartPoint[][];
  /** Shaded range, e.g. the middle half of percentiles. */
  band?: [number, number];
  /** Fixed scale; otherwise it fits the data. */
  yTicks?: number[];
  /** Step sizes to choose from when the scale fits the data. */
  ySteps?: number[];
  formatY: (y: number) => string;
  formatX: (x: number) => string;
  xSteps?: number[];
  /** Text for the pointer readout. */
  describe: (point: ChartPoint, index: number) => string;
  height?: number;
  /** Makes the chart pressable, to open a bigger one. */
  onExpand?: () => void;
}

const PAD = { top: 10, right: 14, bottom: 24, left: 40 };

function LineChart({
  label,
  points,
  others = [],
  band,
  yTicks,
  ySteps,
  formatY,
  formatX,
  xSteps = [1, 2, 3, 5, 10, 20],
  describe,
  height = 150,
  onExpand,
}: LineChartProps) {
  const { ref, width } = useElementWidth<HTMLDivElement>(320);
  const [active, setActive] = useState<number | null>(null);
  if (points.length === 0) return null;

  const all = [...points, ...others.flat()];
  const ys = all.map((p) => p.y);
  const xMax = Math.max(...points.map((p) => p.x));
  const xMin = Math.min(...points.map((p) => p.x));
  const yScale = yTicks ?? niceTicks(Math.min(...ys), Math.max(...ys), yTickCount(height), ySteps);
  const [yLow, yHigh] = [yScale[0], yScale[yScale.length - 1]];

  const plotWidth = Math.max(40, width - PAD.left - PAD.right);
  const xSpan = xMax - xMin || 1;
  const X = (x: number) => PAD.left + ((x - xMin) / xSpan) * plotWidth;
  const Y = (y: number) =>
    PAD.top + (1 - (y - yLow) / (yHigh - yLow || 1)) * (height - PAD.top - PAD.bottom);

  const xTicks = niceTicks(xMin, xMax, Math.max(2, Math.floor(plotWidth / 70)), xSteps).filter(
    (t) => t >= xMin - 1e-6 && t <= xMax + 1e-6
  );

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let nearest = 0;
    points.forEach((p, i) => {
      if (Math.abs(X(p.x) - x) < Math.abs(X(points[nearest].x) - x)) nearest = i;
    });
    setActive(nearest);
  };

  const shown = active != null ? points[active] : null;

  return (
    <div
      ref={ref}
      className={`${styles.chart} ${onExpand ? styles.expandable : ''}`}
      style={{ height }}
      {...pressable(onExpand)}
      aria-label={label}
      onPointerMove={onPointerMove}
      onPointerDown={onPointerMove}
      onPointerLeave={(e) => e.pointerType !== 'touch' && setActive(null)}
    >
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
        {others.map((line, i) => (
          <path
            key={i}
            d={linePath(line.filter((p) => p.x <= xMax).map((p) => [X(p.x), Y(p.y)]))}
            className={styles.otherLine}
          />
        ))}
        {shown && (
          <line x1={X(shown.x)} x2={X(shown.x)} y1={PAD.top} y2={height - PAD.bottom} className={styles.cursor} />
        )}
        <path d={linePath(points.map((p) => [X(p.x), Y(p.y)]))} className={styles.line} />
        {points.map((p, i) => (
          <circle
            key={i}
            cx={X(p.x)}
            cy={Y(p.y)}
            r={i === active ? 5 : points.length > 24 ? 2 : 3.5}
            className={styles.dot}
          />
        ))}
      </svg>
      {shown && active != null && (
        <div
          className={styles.tooltip}
          style={{
            left: Math.min(Math.max(X(shown.x), 70), width - 70),
            top: Y(shown.y) > 50 ? Y(shown.y) - 12 : Y(shown.y) + 40,
          }}
        >
          {describe(shown, active)}
        </div>
      )}
    </div>
  );
}

export default LineChart;
