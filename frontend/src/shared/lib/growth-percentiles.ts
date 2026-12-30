/** Where a measurement falls among children of the same age and sex. */

import { GROWTH_TABLES, type GrowthMeasure, type GrowthRow } from './growth-tables';

/** The CDC recommends the WHO charts below this age, and its own from here on. */
const CDC_FROM_MONTHS = 24;
const CDC_TO_MONTHS = 240;

function rowAt(rows: readonly GrowthRow[], months: number): GrowthRow | null {
  const next = rows.findIndex((row) => row[0] >= months);
  if (next === -1) return null;
  if (next === 0 || rows[next][0] === months) return rows[next];
  const [before, after] = [rows[next - 1], rows[next]];
  const part = (months - before[0]) / (after[0] - before[0]);
  const between = (i: 1 | 2 | 3) => before[i] + (after[i] - before[i]) * part;
  return [months, between(1), between(2), between(3)];
}

/** Share of a normal distribution below z, from 0 to 1. Abramowitz and Stegun 26.2.17. */
function normalBelow(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const series =
    t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const tail = 0.3989422804 * Math.exp((-z * z) / 2) * series;
  return z > 0 ? 1 - tail : tail;
}

/**
 * Percentile from 0 to 100, or null when the charts don't cover it: over 20, or
 * past 2 for head size, or under 2 for BMI. `value` is in kg, cm or kg/m².
 */
export function growthPercentile(
  measure: GrowthMeasure,
  sex: 'male' | 'female',
  months: number,
  value: number
): number | null {
  if (!(value > 0) || months < 0 || months > CDC_TO_MONTHS) return null;
  const table = GROWTH_TABLES[measure][sex];
  const row = rowAt(months < CDC_FROM_MONTHS ? table.who : table.cdc, months);
  if (!row) return null;
  const [, l, m, s] = row;
  // The LMS method. It becomes a logarithm where L reaches zero.
  const z = Math.abs(l) < 1e-6 ? Math.log(value / m) / s : ((value / m) ** l - 1) / (l * s);
  return Math.round(normalBelow(z) * 1000) / 10;
}
