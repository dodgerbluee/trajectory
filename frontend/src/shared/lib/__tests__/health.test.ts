import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Illness, Person, Visit } from '@shared/types/api';
import {
  daysBetween,
  familyHeadline,
  formatAgeLong,
  formatDay,
  formatHeight,
  formatPercentile,
  formatRelativeDay,
  formatWeight,
  growthPoints,
  illnessDays,
  illnessSpan,
  illnessTitle,
  illnessStats,
  isUpcoming,
  needsResults,
  ordinal,
  severityDays,
  sickDays,
  visitExtras,
  visitTitle,
  isAdult,
} from '../health';

const illness = (over: Partial<Illness>) =>
  ({ id: 1, person_id: 1, illness_types: ['flu'], start_date: '2026-06-10', end_date: null, ...over }) as Illness;
const visit = (over: Partial<Visit>) =>
  ({ id: 1, person_id: 1, visit_type: 'wellness', visit_date: '2026-06-01', ...over }) as Visit;
const person = (over: Partial<Person>) =>
  ({ id: 1, name: 'Ella', gender: 'female', date_of_birth: '2017-02-02', ...over }) as Person;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 5, 15, 12));
});
afterEach(() => vi.useRealTimers());

describe('dates', () => {
  it('names nearby days and adds the year to far ones', () => {
    expect(formatRelativeDay('2026-06-15')).toBe('Today');
    expect(formatRelativeDay('2026-06-14')).toBe('Yesterday');
    expect(formatDay('2026-01-05')).toBe('Jan 5');
    expect(formatDay('2025-01-05')).toBe('Jan 5, 2025');
  });

  it('counts days across a clock change', () => {
    expect(daysBetween('2026-03-01', '2026-03-31')).toBe(30);
    expect(daysBetween('2026-10-20', '2026-11-20')).toBe(31);
  });

  it('gives ages in months until two', () => {
    expect(formatAgeLong('2025-06-16')).toBe('11 months');
    expect(formatAgeLong('2017-02-02')).toBe('9 years');
  });
});

describe('measurements', () => {
  it('formats height to the quarter inch and rolls over to feet', () => {
    expect(formatHeight(53)).toBe('4′5″');
    expect(formatHeight(35.25)).toBe('2′11¼″');
    expect(formatHeight(59.95)).toBe('5′0″');
    expect(formatHeight(9.5)).toBe('9½″');
  });

  it('formats weight and ordinals', () => {
    expect(formatWeight(42, 8)).toBe('42 lb 8 oz');
    expect(formatWeight(63.62)).toBe('63.6 lb');
    expect([1, 2, 3, 11, 12, 21, 92].map(ordinal)).toEqual(['1st', '2nd', '3rd', '11th', '12th', '21st', '92nd']);
  });

  it('charts birth first, adds ounces, and ignores other people', () => {
    const points = growthPoints(person({ birth_weight: 7, birth_weight_ounces: 8 } as Partial<Person>), [
      visit({ id: 3, visit_date: '2026-02-01', weight_value: 60, weight_ounces: 4 }),
      visit({ id: 2, visit_date: '2025-02-01', weight_value: 50 }),
      visit({ id: 4, person_id: 9, weight_value: 99 }),
    ]);
    expect(points.map((p) => p.weight)).toEqual([7.5, 50, 60.25]);
  });

  it('calculates BMI and percentiles, unless they were typed in', () => {
    const child = person({ date_of_birth: '2020-06-15' });
    const [point] = growthPoints(child, [
      visit({ id: 3, visit_date: '2025-06-15', height_value: 42.5, weight_value: 39.7, weight_percentile: 12 }),
    ]);
    expect(point.bmi).toBe(15.5);
    expect(point.heightPercentile).toBeCloseTo(52.4, 1);
    expect(point.weightPercentile).toBe(12);
    expect(point.headPercentile).toBeNull();
  });

  it('never rounds a percentile to 0th or 100th', () => {
    expect([0.2, 50.4, 99.7].map(formatPercentile)).toEqual(['<1st', '50th', '>99th']);
  });
});

describe('illness', () => {
  it('counts the first day and spans months', () => {
    expect(illnessDays(illness({}))).toBe(6);
    expect(illnessSpan(illness({}))).toBe('Sick now');
    expect(illnessSpan(illness({ end_date: '2026-06-12' }))).toBe('Jun 10 to 12');
    expect(illnessSpan(illness({ start_date: '2026-05-30', end_date: '2026-06-02' }))).toBe('May 30 to Jun 2');
    expect(illnessTitle(['ear_infection', 'cold', 'covid'])).toBe('Ear infection and cold and COVID');
  });

  it('marks sick days up to today only, inside the range asked for', () => {
    const days = sickDays([illness({}), illness({ person_id: 2, start_date: '2026-06-14' })], '2026-06-13', '2026-06-30');
    expect([...days].map(([day, who]) => [day, who.size])).toEqual([
      ['2026-06-13', 1],
      ['2026-06-14', 2],
      ['2026-06-15', 2],
    ]);
  });

  it('sums up the family', () => {
    const people = [person({}), person({ id: 2, name: 'Noah' })];
    expect(familyHeadline([], [])).toBe('Welcome to Trajectory');
    expect(familyHeadline(people, [])).toBe('Everyone is healthy');
    expect(familyHeadline(people, [illness({}), illness({ person_id: 2 })])).toBe('Ella and Noah are sick');
    expect(familyHeadline(people, [illness({ end_date: '2026-06-12' })])).toBe('Everyone is healthy');
  });
});

describe('visits', () => {
  it('titles a visit by what happened', () => {
    expect(visitTitle(visit({ title: ' 9 year checkup ' }))).toBe('9 year checkup');
    expect(visitTitle(visit({ visit_type: 'sick', illnesses: ['strep'] }))).toBe('Strep throat');
    expect(visitTitle(visit({ visit_type: 'injury', injury_type: 'broken arm' }))).toBe('Broken arm');
    expect(visitTitle(visit({ visit_type: 'vision' }))).toBe('Eye exam');
  });

  it('treats today as upcoming until something is recorded', () => {
    expect(isUpcoming(visit({ visit_date: '2026-06-16' }))).toBe(true);
    expect(isUpcoming(visit({ visit_date: '2026-06-15' }))).toBe(true);
    expect(isUpcoming(visit({ visit_date: '2026-06-15', height_value: 50 }))).toBe(false);
    expect(isUpcoming(visit({ visit_date: '2026-06-14' }))).toBe(false);
  });
});

describe('visits with nothing recorded', () => {
  const booked = { location: 'Main St', doctor_name: 'Dr. Lee', updated_at: '2026-06-01T12:00:00Z' };

  it('flags a past visit that is blank or was booked and never updated', () => {
    expect(needsResults(visit({ visit_date: '2026-06-10' }))).toBe(true);
    expect(needsResults(visit({ visit_date: '2026-06-10', ...booked }))).toBe(true);
    expect(isUpcoming(visit({ visit_date: '2026-06-15', ...booked }))).toBe(true);
  });

  it('leaves alone visits with results, files or a later edit, and ones still ahead', () => {
    const past = { visit_date: '2026-06-10', ...booked };
    expect(needsResults(visit({ ...past, height_value: 50 }))).toBe(false);
    expect(needsResults(visit({ ...past, has_attachments: true }))).toBe(false);
    expect(needsResults(visit({ ...past, updated_at: '2026-06-12T12:00:00Z' }))).toBe(false);
    expect(needsResults(visit({ visit_date: '2026-06-16' }))).toBe(false);
  });
});

it('lists the extras of a visit', () => {
  expect(visitExtras(visit({}))).toEqual([]);
  expect(
    visitExtras(
      visit({
        vaccines_administered: ['MMR', 'IPV'],
        vision_refraction: {
          od: { sphere: -1.25, cylinder: null, axis: null },
          os: { sphere: 0.5, cylinder: null, axis: null },
        },
        tags: ['Follow-up'],
      })
    )
  ).toEqual(['2 vaccines', 'Right −1.25, left +0.50', 'Follow-up']);
});

it('keeps the worst severity of each day', () => {
  const days = severityDays(
    [
      illness({ start_date: '2026-06-01', end_date: '2026-06-02', severity: 7 }),
      illness({ start_date: '2026-06-02', end_date: '2026-06-03', severity: 3 }),
      illness({ start_date: '2026-06-05', end_date: '2026-06-05', severity: null }),
    ],
    '2026-01-01',
    '2026-12-31'
  );
  expect([...days]).toEqual([
    ['2026-06-01', 7],
    ['2026-06-02', 7],
    ['2026-06-03', 3],
    ['2026-06-05', null],
  ]);
});

it('sums up a year of illness', () => {
  const list = [
    illness({ person_id: 1, start_date: '2026-06-01', end_date: '2026-06-03', severity: 4 }),
    illness({ person_id: 2, start_date: '2026-06-03', end_date: '2026-06-04', severity: 8 }),
    illness({ person_id: 1, start_date: '2025-06-01', end_date: '2025-06-03', severity: 10 }),
  ];
  const year = ['2026-01-01', '2026-12-31'] as const;
  expect(illnessStats(list, ...year, false)).toEqual({
    illnesses: 2,
    sickDays: 5,
    mostAtOnce: 2,
    worstSeverity: 8,
    worstDay: '2026-06-03',
  });
  const one = illnessStats([list[0]], ...year, true);
  expect([one.worstSeverity, one.worstDay]).toEqual([4, '2026-06-01']);
  // One person sick at a time has no worst day for the family
  expect(illnessStats([list[0]], ...year, false).worstDay).toBeNull();
  expect(illnessStats([], ...year, true)).toMatchObject({ illnesses: 0, sickDays: 0, worstSeverity: null, worstDay: null });
});

describe('isAdult', () => {
  it('starts on the 18th birthday', () => {
    expect(isAdult('2008-06-15', '2026-06-14')).toBe(false);
    expect(isAdult('2008-06-15', '2026-06-15')).toBe(true);
  });
});
