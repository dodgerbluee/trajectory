/** Before and after for each changed field in a change history entry. */

import { formatDate } from '@lib/date-utils';
import { ILLNESS_LABELS } from '@lib/health';
import ui from '@shared/styles/ui.module.css';
import styles from './AuditDiffView.module.css';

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
  return Object.entries(changes).filter(([, c]) => !isEmpty(c.before) || !isEmpty(c.after));
}

/** Empty string when there is nothing to show. */
export function formatChangeValue(value: unknown): string {
  if (isEmpty(value)) return '';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string') {
    if (/^\d{4}-\d{2}-\d{2}(T|$)/.test(value)) {
      const formatted = formatDate(value);
      return formatted === 'Invalid Date' ? value : formatted;
    }
    return (ILLNESS_LABELS as Record<string, string>)[value] ?? value;
  }
  if (Array.isArray(value)) return value.map(formatChangeValue).filter(Boolean).join(', ');
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => !isEmpty(v))
      .map(([key, v]) => `${key.length <= 2 ? key.toUpperCase() : fieldLabel(key)}: ${formatChangeValue(v)}`)
      .join(', ');
  }
  return String(value);
}

function AuditDiffView({ changes }: { changes: FieldChanges }) {
  const shown = realChanges(changes);
  if (shown.length === 0) return <p className={ui.empty}>No details were recorded.</p>;

  return (
    <dl className={styles.list} data-audit-diff>
      {shown.map(([name, { before, after }]) => (
        <div key={name} className={styles.change}>
          <dt>{fieldLabel(name)}</dt>
          <dd>
            <span className={ui.srOnly}>Before: </span>
            <span className={styles.before}>{formatChangeValue(before) || 'Empty'}</span>
          </dd>
          <dd>
            <span className={ui.srOnly}>After: </span>
            {formatChangeValue(after) || 'Empty'}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export default AuditDiffView;
