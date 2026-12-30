/**
 * US or metric. Measurements are stored and passed around in pounds, inches and
 * °F, and are converted only where they are shown or typed in.
 */

export type Units = 'us' | 'metric';
export type Measure = 'length' | 'weight' | 'temperature';

const CM_PER_INCH = 2.54;
const LB_PER_KG = 2.2046226218;

/** `digits` is what survives being stored with two decimals in US units. */
const METRIC: Record<Measure, { unit: string; digits: number; from: (us: number) => number; to: (metric: number) => number }> = {
  length: { unit: 'cm', digits: 1, from: (inches) => inches * CM_PER_INCH, to: (cm) => cm / CM_PER_INCH },
  weight: { unit: 'kg', digits: 2, from: (lb) => lb / LB_PER_KG, to: (kg) => kg * LB_PER_KG },
  temperature: { unit: '°C', digits: 1, from: (f) => (f - 32) / 1.8, to: (c) => c * 1.8 + 32 },
};
const US_UNIT: Record<Measure, string> = { length: 'in', weight: 'lb', temperature: '°F' };

let current: Units = 'us';

export const getUnits = () => current;

/** Set by PreferencesContext. */
export function setUnits(units: Units): void {
  current = units;
}

/** What people in the browser's region use, until they pick. */
export function regionalUnits(language = navigator.language): Units {
  try {
    return ['US', 'LR', 'MM'].includes(new Intl.Locale(language).maximize().region ?? '') ? 'us' : 'metric';
  } catch {
    return 'us';
  }
}

export function round(value: number, digits: number): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

export const toCm = METRIC.length.from;
export const toKg = METRIC.weight.from;

export const unitOf = (measure: Measure) => (current === 'metric' ? METRIC[measure].unit : US_UNIT[measure]);

/** A stored value in the units on screen. */
export function toShown(measure: Measure, stored: number): number {
  if (current === 'us') return stored;
  const { from, digits } = METRIC[measure];
  return round(from(stored), digits);
}

/** A typed value in the units it is stored in. */
export function toStored(measure: Measure, shown: number): number {
  return current === 'us' ? shown : round(METRIC[measure].to(shown), 2);
}

/** "101.2°F" or "38.4°C" */
export function formatTemperature(fahrenheit: number): string {
  return `${round(toShown('temperature', fahrenheit), 1)}${unitOf('temperature')}`;
}

/** For heads, where feet make no sense: "17.5″" or "44.5 cm" */
export function formatShortLength(inches: number): string {
  return current === 'metric' ? `${toShown('length', inches)} cm` : `${round(inches, 2)}″`;
}

const METRIC_STEPS = {
  length: [1, 2, 5, 10, 20, 50],
  weight: [0.5, 1, 2, 5, 10, 20, 50],
};

/** Gaps between grid lines that land on round numbers in the units on screen. */
export function gridSteps(measure: 'length' | 'weight', us?: number[]): number[] | undefined {
  return current === 'metric' ? METRIC_STEPS[measure].map(METRIC[measure].to) : us;
}
