/** Accent colors a person can pick. Each one is a Radix color scale. */
export const ACCENTS = [
  { id: 'indigo', label: 'Indigo' },
  { id: 'blue', label: 'Blue' },
  { id: 'violet', label: 'Violet' },
  { id: 'plum', label: 'Plum' },
  { id: 'crimson', label: 'Crimson' },
  { id: 'orange', label: 'Orange' },
  { id: 'amber', label: 'Amber' },
  { id: 'jade', label: 'Jade' },
] as const;

export type Accent = (typeof ACCENTS)[number]['id'];

export const DEFAULT_ACCENT: Accent = 'indigo';

export function parseAccent(value: string | null): Accent {
  return ACCENTS.find((a) => a.id === value)?.id ?? DEFAULT_ACCENT;
}
