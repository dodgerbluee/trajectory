import { formatHeight, formatPercentile, formatWeight } from '@lib/health';
import type { GrowthMetric } from '@lib/health';
import { formatShortLength, getUnits, gridSteps, round, toShown, unitOf } from '@lib/units';

export interface GrowthPanel {
  title: string;
  metric: GrowthMetric;
  format: (value: number) => string;
  formatTick?: (value: number) => string;
  /** Grid lines land on round numbers of its unit. */
  measure?: 'length' | 'weight';
  /** Grid steps in US units, where the automatic ones don't suit. */
  ySteps?: number[];
  percentile?: boolean;
}

const plain = (n: number) => String(n);
/** Without the unit, which doesn't fit beside the grid. The card's heading has it. */
const centimeters = (inches: number) => plain(round(toShown('length', inches), 0));

/** Grid steps for a height chart, in inches. */
export const HEIGHT_STEPS = [2, 6, 12, 24];

export function heightTick(inches: number): string {
  if (getUnits() === 'metric') return centimeters(inches);
  return inches % 12 ? `${inches}″` : `${inches / 12} ft`;
}

export const GROWTH_PANELS: GrowthPanel[] = [
  { title: 'Height', metric: 'height', format: formatHeight, formatTick: heightTick, measure: 'length', ySteps: HEIGHT_STEPS },
  { title: 'Weight', metric: 'weight', format: (v) => formatWeight(v), formatTick: (v) => plain(round(toShown('weight', v), 1)), measure: 'weight' },
  { title: 'Height percentile', metric: 'heightPercentile', format: formatPercentile, percentile: true },
  { title: 'Weight percentile', metric: 'weightPercentile', format: formatPercentile, percentile: true },
  { title: 'BMI', metric: 'bmi', format: (v) => v.toFixed(1), formatTick: plain },
  { title: 'BMI percentile', metric: 'bmiPercentile', format: formatPercentile, percentile: true },
  { title: 'Head size', metric: 'head', format: formatShortLength, formatTick: (v) => (getUnits() === 'metric' ? centimeters(v) : formatShortLength(v)), measure: 'length' },
  { title: 'Head size percentile', metric: 'headPercentile', format: formatPercentile, percentile: true },
];

/** The unit of the grid lines, where they don't show it themselves. */
export function gridUnit({ measure }: GrowthPanel): string | undefined {
  return measure === 'weight' || (measure && getUnits() === 'metric') ? unitOf(measure) : undefined;
}

function ageTick(age: number): string {
  if (age === 0) return 'Birth';
  return Number.isInteger(age) ? `${age} yr${age === 1 ? '' : 's'}` : `${Math.round(age * 12)} mo`;
}

/** Scale settings every growth chart shares. */
export function growthScale(panel: GrowthPanel) {
  return {
    band: panel.percentile ? ([25, 75] as [number, number]) : undefined,
    yTicks: panel.percentile ? [0, 25, 50, 75, 100] : undefined,
    ySteps: panel.measure && gridSteps(panel.measure, panel.ySteps),
    xSteps: [0.25, 0.5, 1, 2, 3, 5, 10, 20],
    formatY: panel.percentile ? plain : (panel.formatTick ?? panel.format),
    formatX: ageTick,
  };
}
