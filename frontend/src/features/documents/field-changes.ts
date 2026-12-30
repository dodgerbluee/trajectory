/** Wording for what changed in a change history entry. */

import { formatDate } from '@lib/date-utils';
import { formatHeight, formatWeight, ILLNESS_LABELS, totalPounds } from '@lib/health';
import { formatShortLength, formatTemperature, getUnits } from '@lib/units';

export type FieldChanges = Record<string, { before: unknown; after: unknown }>;

const LABELS: Record<string, string> = {
  _legacy: 'Note',
  bmi_value: 'BMI',
  bmi_percentile: 'BMI percentile',
  weight_value: 'Weight',
  height_value: 'Height',
  head_circumference_value: 'Head size',
  head_circumference_percentile: 'Head size percentile',
  doctor_name: 'Doctor',
  illness_types: 'Illness',
  visit_id: 'Linked visit',
  vaccines_administered: 'Vaccines',
  vision_refraction: 'Glasses prescription',
  xrays_taken: 'X-rays taken',
};

/** "temperature" → "Temperature", "visit_date" → "Visit date" */
export function fieldLabel(name: string): string {
  const text = LABELS[name] ?? name.replace(/_/g, ' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function isEmpty(value: unknown): boolean {
  if (value == null) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (typeof value === 'object') return Object.values(value).every(isEmpty);
  return false;
}

/** Leaves out entries that only swapped one kind of blank for another. */
export function realChanges(changes: FieldChanges): [string, { before: unknown; after: unknown }][] {
  return Object.entries(getUnits() === 'metric' ? withoutOunces(changes) : changes).filter(
    ([, c]) => !isEmpty(c.before) || !isEmpty(c.after)
  );
}

/** In kilograms, pounds and ounces are one weight. */
function withoutOunces({ weight_ounces: ounces, ...changes }: FieldChanges): FieldChanges {
  const { weight_value: pounds } = changes;
  if (!ounces) return changes;
  if (!pounds) return { ...changes, weight_ounces: ounces };
  const total = (side: 'before' | 'after') =>
    totalPounds(pounds[side] as number | null, ounces[side] as number | null);
  return { ...changes, weight_value: { before: total('before'), after: total('after') } };
}

const WITH_UNIT: Record<string, (value: number) => string> = {
  weight_value: (v) => formatWeight(v),
  weight_ounces: (v) => `${v} oz`,
  height_value: formatHeight,
  head_circumference_value: formatShortLength,
  temperature: formatTemperature,
};

/** Empty string when there is nothing to show. */
export function formatChangeValue(value: unknown, field = ''): string {
  if (isEmpty(value)) return '';
  if (field in WITH_UNIT) return WITH_UNIT[field](Number(value));
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}(T|$)/.test(value)) {
      const formatted = formatDate(value);
      return formatted === 'Invalid Date' ? value : formatted;
    }
    return (ILLNESS_LABELS as Record<string, string>)[value] ?? value;
  }
  if (Array.isArray(value)) return value.map((v) => formatChangeValue(v)).filter(Boolean).join(', ');
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => !isEmpty(v))
      .map(([key, v]) => `${key.length <= 2 ? key.toUpperCase() : fieldLabel(key)}: ${formatChangeValue(v)}`)
      .join(', ');
  }
  return String(value);
}
