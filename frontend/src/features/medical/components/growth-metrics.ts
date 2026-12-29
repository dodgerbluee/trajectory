import { formatHeight, formatWeight, ordinal } from '@lib/health';
import type { GrowthMetric } from '@lib/health';

export interface GrowthPanel {
  title: string;
  metric: GrowthMetric;
  format: (value: number) => string;
  formatTick?: (value: number) => string;
  ySteps?: number[];
  percentile?: boolean;
}

const feet = (inches: number) => (inches % 12 ? `${inches}″` : `${inches / 12} ft`);
const plain = (n: number) => String(n);

export const GROWTH_PANELS: GrowthPanel[] = [
  { title: 'Height', metric: 'height', format: formatHeight, formatTick: feet, ySteps: [2, 6, 12, 24] },
  { title: 'Weight', metric: 'weight', format: (v) => formatWeight(v), formatTick: plain },
  { title: 'Height percentile', metric: 'heightPercentile', format: ordinal, percentile: true },
  { title: 'Weight percentile', metric: 'weightPercentile', format: ordinal, percentile: true },
  { title: 'BMI', metric: 'bmi', format: (v) => v.toFixed(1), formatTick: plain },
  { title: 'BMI percentile', metric: 'bmiPercentile', format: ordinal, percentile: true },
  { title: 'Head size', metric: 'head', format: (v) => `${v}″`, formatTick: (v) => `${v}″` },
  { title: 'Head size percentile', metric: 'headPercentile', format: ordinal, percentile: true },
];

export function ageTick(age: number): string {
  if (age === 0) return 'Birth';
  return Number.isInteger(age) ? `${age} yr${age === 1 ? '' : 's'}` : `${Math.round(age * 12)} mo`;
}

/** Scale settings every growth chart shares. */
export function growthScale(panel: GrowthPanel) {
  return {
    band: panel.percentile ? ([25, 75] as [number, number]) : undefined,
    yTicks: panel.percentile ? [0, 25, 50, 75, 100] : undefined,
    ySteps: panel.ySteps,
    xSteps: [0.25, 0.5, 1, 2, 3, 5, 10, 20],
    formatY: panel.percentile ? plain : (panel.formatTick ?? panel.format),
    formatX: ageTick,
  };
}
