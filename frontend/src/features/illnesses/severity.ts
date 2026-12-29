const LABELS = [
  'Barely noticeable',
  'Mild',
  'Slightly uncomfortable',
  'Uncomfortable',
  'Moderate',
  'Noticeable pain',
  'Significant pain',
  'Severe',
  'Very severe',
  'Extreme',
];

/** What a severity from 1 to 10 means. */
export function severityLabel(severity: number): string {
  return LABELS[severity - 1] ?? '';
}
