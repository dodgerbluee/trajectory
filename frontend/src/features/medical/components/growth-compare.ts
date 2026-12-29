import { growthPoints } from '@lib/health';
import type { GrowthPoint } from '@lib/health';
import type { Person, Visit } from '@shared/types/api';

const GROWN = 20;
const COLORS = 8;

export interface ComparedPerson {
  person: Person;
  color: string;
  points: GrowthPoint[];
}

/**
 * People who can share a chart by age, each with a color that stays theirs.
 * With two or more kids the charts stop at 20, so an adult's visits don't
 * squeeze the growing years into a corner.
 */
export function comparePeople(people: Person[], visits: Visit[]): ComparedPerson[] {
  // Birth on its own says nothing about growth.
  const measured = (points: GrowthPoint[]) => points.some((p) => p.visitId != null);
  const everyone = people
    .map((person) => ({ person, points: growthPoints(person, visits) }))
    .filter((e) => measured(e.points));
  const growing = everyone
    .map((e) => ({ ...e, points: e.points.filter((p) => p.age < GROWN) }))
    .filter((e) => measured(e.points));
  return (growing.length > 1 ? growing : everyone).map((e, i) => ({
    ...e,
    color: i < COLORS ? `var(--series-${i + 1})` : 'var(--color-text-secondary)',
  }));
}
