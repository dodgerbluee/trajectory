/** Wording and arithmetic for visits, illnesses and growth. Pure functions only. */

import type { Illness, IllnessType, Person, Visit, VisitType } from '@shared/types/api';
import { formatTime, getDateFormat, isFutureDate } from './date-utils';
import { growthPercentile } from './growth-percentiles';
import type { GrowthMeasure } from './growth-tables';
import { formatTemperature, getUnits, round, toCm, toKg, toShown } from './units';
import { VISIT_TYPE_LABELS } from './visit-labels';
import { visitHasOutcomeData, visitHasResults } from './visit-utils';

// ---------------------------------------------------------------- Dates

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_MS = 86_400_000;

/** Local midnight for the date part of an API date. */
export function parseDay(value: string): Date {
  const [y, m, d] = value.split('T')[0].split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function toDayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function todayKey(): string {
  return toDayKey(new Date());
}

/** Whole days from a to b. Rounds, so daylight saving changes don't lose a day. */
export function daysBetween(a: string, b: string): number {
  return Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / DAY_MS);
}

/** "Nov 30", with the year when it isn't this one. Follows the date format preference. */
export function formatDay(value: string): string {
  const date = parseDay(value);
  if (Number.isNaN(date.getTime())) return value;
  const format = getDateFormat();
  if (format === 'YYYY-MM-DD') return toDayKey(date);
  const month = MONTHS[date.getMonth()];
  const sameYear = date.getFullYear() === new Date().getFullYear();
  if (format === 'DD/MM/YYYY') {
    return `${date.getDate()} ${month}${sameYear ? '' : ` ${date.getFullYear()}`}`;
  }
  return `${month} ${date.getDate()}${sameYear ? '' : `, ${date.getFullYear()}`}`;
}

/** "Today", "Yesterday", or the short date. */
export function formatRelativeDay(value: string): string {
  const ago = daysBetween(value, todayKey());
  if (ago === 0) return 'Today';
  if (ago === 1) return 'Yesterday';
  if (ago === -1) return 'Tomorrow';
  return formatDay(value);
}

/** "in 9 days" */
export function formatDaysAway(value: string): string {
  const days = daysBetween(todayKey(), value);
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days < 0) return plural(-days, 'day') + ' ago';
  if (days < 60) return `in ${days} days`;
  return `in ${Math.round(days / 30.4)} months`;
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

export function ordinal(n: number): string {
  const whole = Math.round(n);
  const tens = whole % 100;
  if (tens >= 11 && tens <= 13) return `${whole}th`;
  return `${whole}${['th', 'st', 'nd', 'rd'][whole % 10] ?? 'th'}`;
}

/** "Noah, Ella and Miguel" */
export function joinNames(names: string[]): string {
  if (names.length < 2) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

// ---------------------------------------------------------------- Measurements

/** "62nd", without rounding anyone to 0th or 100th. */
export function formatPercentile(percentile: number): string {
  if (percentile < 1) return '<1st';
  if (percentile > 99) return '>99th';
  return ordinal(percentile);
}

/** Inches as 4′10″, to the nearest quarter inch, or as 147.3 cm. `digits` is for centimeters. */
export function formatHeight(inches: number, digits = 1): string {
  if (getUnits() === 'metric') return `${round(toShown('length', inches), digits)} cm`;
  const rounded = Math.round(inches * 4) / 4;
  const feet = Math.floor(rounded / 12);
  const rest = rounded - feet * 12;
  const fraction = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[rest % 1] ?? '';
  const whole = Math.floor(rest);
  const inchText = `${whole || !fraction ? whole : ''}${fraction}″`;
  return feet > 0 ? `${feet}′${inchText}` : inchText;
}

/** Pounds, with ounces when they were recorded, or kilograms, with more detail for babies. */
export function formatWeight(pounds: number, ounces?: number | null): string {
  if (getUnits() === 'metric') {
    const kg = toShown('weight', pounds + (ounces ?? 0) / 16);
    return `${kg < 10 ? kg : round(kg, 1)} kg`;
  }
  const whole = ounces ? Math.floor(pounds) : Math.round(pounds * 10) / 10;
  return ounces ? `${whole} lb ${ounces} oz` : `${whole} lb`;
}

export interface GrowthPoint {
  visitId: number | null;
  date: string;
  /** Age in years at the time, with a fraction. */
  age: number;
  height: number | null;
  weight: number | null;
  bmi: number | null;
  head: number | null;
  heightPercentile: number | null;
  weightPercentile: number | null;
  bmiPercentile: number | null;
  headPercentile: number | null;
}

function ageAt(dateOfBirth: string, date: string): number {
  return Math.max(0, daysBetween(dateOfBirth, date) / 365.25);
}

type Measured = Partial<
  Pick<
    Visit,
    | 'height_value'
    | 'weight_value'
    | 'weight_ounces'
    | 'bmi_value'
    | 'head_circumference_value'
    | 'height_percentile'
    | 'weight_percentile'
    | 'bmi_percentile'
    | 'head_circumference_percentile'
  >
>;

const DAYS_PER_MONTH = 30.4375;
/** BMI isn't used for babies and toddlers. */
const BMI_FROM_AGE = 2;

/** Pounds and ounces as one number. Null when neither was recorded. */
export function totalPounds(pounds: number | null | undefined, ounces: number | null | undefined): number | null {
  return pounds == null && ounces == null ? null : (pounds ?? 0) + (ounces ?? 0) / 16;
}

/** What was measured on one day. BMI and percentiles are calculated unless someone typed them in. */
export function growthAt(person: Person, date: string, m: Measured, visitId: number | null = null): GrowthPoint {
  const age = ageAt(person.date_of_birth, date);
  const months = Math.max(0, daysBetween(person.date_of_birth, date)) / DAYS_PER_MONTH;
  const percentile = (measure: GrowthMeasure, value: number | null) =>
    value === null ? null : growthPercentile(measure, person.gender, months, value);

  const height = m.height_value ?? null;
  const weight = totalPounds(m.weight_value, m.weight_ounces);
  const head = m.head_circumference_value ?? null;
  const bmi = m.bmi_value ?? (height && weight && age >= BMI_FROM_AGE ? toKg(weight) / (toCm(height) / 100) ** 2 : null);
  return {
    visitId,
    date: date.split('T')[0],
    age,
    height,
    weight,
    bmi: bmi === null ? null : round(bmi, 1),
    head,
    heightPercentile: m.height_percentile ?? percentile('height', height && toCm(height)),
    weightPercentile: m.weight_percentile ?? percentile('weight', weight && toKg(weight)),
    bmiPercentile: m.bmi_percentile ?? percentile('bmi', bmi),
    headPercentile: m.head_circumference_percentile ?? percentile('head', head && toCm(head)),
  };
}

/** Everything measured for a person, oldest first, starting with birth when it was recorded. */
export function growthPoints(person: Person, visits: Visit[]): GrowthPoint[] {
  const points = visits
    .filter(
      (v) =>
        v.person_id === person.id &&
        (v.height_value != null ||
          v.weight_value != null ||
          v.bmi_value != null ||
          v.head_circumference_value != null)
    )
    .map((v) => growthAt(person, v.visit_date, v, v.id))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (!person.birth_weight && !person.birth_weight_ounces && !person.birth_height) return points;
  const birth = growthAt(person, person.date_of_birth, {
    height_value: person.birth_height ? Number(person.birth_height) : null,
    weight_value: person.birth_weight ? Number(person.birth_weight) : null,
    weight_ounces: person.birth_weight_ounces ? Number(person.birth_weight_ounces) : null,
  });
  return [birth, ...points];
}

export type GrowthMetric = Exclude<keyof GrowthPoint, 'visitId' | 'date' | 'age'>;

/** Newest point that has this measurement. */
export function latest(points: GrowthPoint[], metric: GrowthMetric): GrowthPoint | undefined {
  return [...points].reverse().find((p) => p[metric] != null);
}

/** "11 y 10 m" */
export function formatAgeShort(age: number): string {
  const months = Math.floor(age * 12 + 0.02);
  if (months < 1) return 'Birth';
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (years === 0) return `${rest} m`;
  return rest ? `${years} y ${rest} m` : `${years} y`;
}

/** "11 years", "7 months" */
export function formatAgeLong(dateOfBirth: string, on = todayKey()): string {
  const birth = parseDay(dateOfBirth);
  const at = parseDay(on);
  let months = (at.getFullYear() - birth.getFullYear()) * 12 + at.getMonth() - birth.getMonth();
  if (at.getDate() < birth.getDate()) months -= 1;
  months = Math.max(0, months);
  return months < 24 ? plural(months, 'month') : `${Math.floor(months / 12)} years`;
}

/** 18 or older on the given day. */
export function isAdult(dateOfBirth: string, on = todayKey()): boolean {
  const birthday = parseDay(dateOfBirth);
  birthday.setFullYear(birthday.getFullYear() + 18);
  return toDayKey(birthday) <= on.split('T')[0];
}

// ---------------------------------------------------------------- Illness

export const ILLNESS_LABELS: Record<IllnessType, string> = {
  strep: 'Strep throat',
  flu: 'Flu',
  cold: 'Cold',
  ear_infection: 'Ear infection',
  stomach_bug: 'Stomach bug',
  covid: 'COVID',
  rsv: 'RSV',
  croup: 'Croup',
  pink_eye: 'Pink eye',
  hand_foot_mouth: 'Hand, foot and mouth',
  other: 'Other illness',
};

/** "101.2°F, cough" */
export function illnessDetail(illness: Illness): string {
  return [illness.temperature ? formatTemperature(illness.temperature) : '', illness.symptoms?.trim()]
    .filter(Boolean)
    .join(', ');
}

/** Lowercases the first letter unless the word is an acronym. */
export function lowerFirst(text: string): string {
  return /^[A-Z]{2}/.test(text) ? text : text.charAt(0).toLowerCase() + text.slice(1);
}

export function illnessTitle(types: IllnessType[] | null | undefined): string {
  if (!types?.length) return 'Illness';
  return types
    .map((t) => ILLNESS_LABELS[t] ?? t.replace(/_/g, ' '))
    .map((label, i) => (i === 0 ? label : lowerFirst(label)))
    .join(' and ');
}

export function isSickNow(illness: Illness): boolean {
  return !illness.end_date && !isFutureDate(illness.start_date);
}

/** Days sick so far, counting the first day as one. */
export function illnessDays(illness: Illness): number {
  const end = illness.end_date ?? todayKey();
  return Math.max(1, daysBetween(illness.start_date, end) + 1);
}

/** "Oct 19 to 27", "Oct 30 to Nov 2" */
export function illnessSpan(illness: Illness): string {
  if (!illness.end_date) return isSickNow(illness) ? 'Sick now' : formatDay(illness.start_date);
  const start = parseDay(illness.start_date);
  const end = parseDay(illness.end_date);
  if (start.getTime() === end.getTime()) return formatDay(illness.start_date);
  const sameMonth =
    start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
  if (sameMonth && getDateFormat() === 'MM/DD/YYYY') {
    const year = end.getFullYear() === new Date().getFullYear() ? '' : `, ${end.getFullYear()}`;
    return `${MONTHS[start.getMonth()]} ${start.getDate()} to ${end.getDate()}${year}`;
  }
  return `${formatDay(illness.start_date)} to ${formatDay(illness.end_date)}`;
}

/** Who was sick on each day from `from` to `to`. Ongoing illnesses count through today. */
export function sickDays(illnesses: Illness[], from: string, to: string): Map<string, Set<number>> {
  const days = new Map<string, Set<number>>();
  const today = todayKey();
  for (const illness of illnesses) {
    const start = illness.start_date.split('T')[0];
    const end = (illness.end_date ?? today).split('T')[0];
    const last = [end, to, today].sort()[0];
    const day = parseDay(start > from ? start : from);
    for (let key = toDayKey(day); key <= last; key = toDayKey(day)) {
      const who = days.get(key) ?? new Set<number>();
      who.add(illness.person_id);
      days.set(key, who);
      day.setDate(day.getDate() + 1);
    }
  }
  return days;
}

/** 1 mild, 2 moderate, 3 severe. Unrated counts as mild. */
export function severityLevel(severity: number | null): number {
  return severity == null || severity <= 3 ? 1 : severity <= 6 ? 2 : 3;
}

/** The worst severity on each sick day. Null when it wasn't rated. */
export function severityDays(illnesses: Illness[], from: string, to: string): Map<string, number | null> {
  const worst = new Map<string, number | null>();
  for (const illness of illnesses) {
    for (const day of sickDays([illness], from, to).keys()) {
      const before = worst.get(day);
      worst.set(day, before == null ? illness.severity : Math.max(before, illness.severity ?? 0));
    }
  }
  return worst;
}

export interface IllnessStats {
  illnesses: number;
  /** Everyone's days added together. */
  sickDays: number;
  /** Most people sick on one day. */
  mostAtOnce: number;
  worstSeverity: number | null;
  /** First day with the most people sick or, for one person, the worst severity. */
  worstDay: string | null;
}

export function illnessStats(illnesses: Illness[], from: string, to: string, onePerson: boolean): IllnessStats {
  const days = sickDays(illnesses, from, to);
  const counts = [...days.values()].map((who) => who.size);
  const mostAtOnce = Math.max(0, ...counts);
  const severity = severityDays(illnesses, from, to);
  const worstSeverity = Math.max(0, ...[...severity.values()].map((s) => s ?? 0)) || null;
  const worst = onePerson
    ? [...severity].filter(([, s]) => s != null && s === worstSeverity).map(([day]) => day)
    : [...days].filter(([, who]) => who.size > 1 && who.size === mostAtOnce).map(([day]) => day);
  return {
    illnesses: illnesses.filter((i) => sickDays([i], from, to).size > 0).length,
    sickDays: counts.reduce((sum, n) => sum + n, 0),
    mostAtOnce,
    worstSeverity,
    worstDay: worst.sort()[0] ?? null,
  };
}

// ---------------------------------------------------------------- Visits

const DENTAL_LABELS: Record<string, string> = {
  checkup: 'Dental checkup',
  cleaning: 'Cleaning',
  filling: 'Filling',
  extraction: 'Extraction',
  xray: 'Dental X-ray',
  fluoride: 'Fluoride treatment',
  sealant: 'Sealant',
  orthodontic: 'Orthodontist',
  emergency: 'Dental emergency',
};

const FALLBACK_TITLES: Record<VisitType, string> = {
  wellness: 'Checkup',
  sick: 'Sick visit',
  injury: 'Injury visit',
  vision: 'Eye exam',
  dental: 'Dental visit',
};

/** What the visit was, in a few words: its title, or the illness, injury or procedure. */
export function visitTitle(visit: Visit): string {
  if (visit.title?.trim()) return visit.title.trim();
  if (visit.visit_type === 'sick') {
    const types = visit.illnesses?.length
      ? visit.illnesses
      : visit.illness_type
        ? [visit.illness_type]
        : [];
    if (types.length) return illnessTitle(types);
  }
  if (visit.visit_type === 'injury' && visit.injury_type?.trim()) {
    const text = visit.injury_type.trim();
    return text.charAt(0).toUpperCase() + text.slice(1);
  }
  if (visit.visit_type === 'dental' && visit.dental_procedure_type) {
    return DENTAL_LABELS[visit.dental_procedure_type] ?? FALLBACK_TITLES.dental;
  }
  return FALLBACK_TITLES[visit.visit_type] ?? 'Visit';
}

/** The one thing worth seeing in a list: time if it's coming up, otherwise the result. */
export function visitFact(visit: Visit): string {
  if (isUpcoming(visit)) return visit.visit_time ? formatTime(visit.visit_time) : '';
  if (visit.temperature) return formatTemperature(visit.temperature);
  const size = [
    visit.height_value ? formatHeight(visit.height_value) : '',
    visit.weight_value ? formatWeight(visit.weight_value, visit.weight_ounces) : '',
  ].filter(Boolean);
  if (size.length) return size.join(', ');
  if (visit.visit_type === 'dental' && visit.cavities_found != null) {
    return visit.cavities_found === 0
      ? 'No cavities'
      : plural(visit.cavities_found, 'cavity', 'cavities');
  }
  if (visit.visit_type === 'injury' && visit.injury_location) return visit.injury_location;
  if (visit.ordered_glasses) return 'Ordered glasses';
  if (visit.ordered_contacts) return 'Ordered contacts';
  return '';
}

export function visitPlace(visit: Visit): string {
  return [visit.location, visit.doctor_name].filter(Boolean).join(', ');
}

/** Still ahead: a later date, or today or later with nothing recorded yet. */
export function isUpcoming(visit: Visit): boolean {
  if (isFutureDate(visit.visit_date)) return true;
  return visit.visit_date.split('T')[0] === todayKey() && nothingRecorded(visit);
}

/** The day has passed and no one has said how it went. */
export function needsResults(visit: Visit): boolean {
  return visit.visit_date.split('T')[0] < todayKey() && nothingRecorded(visit);
}

/** Blank, or booked ahead with a doctor and place and not touched since. */
function nothingRecorded(visit: Visit): boolean {
  if (!visitHasOutcomeData(visit)) return true;
  if (visitHasResults(visit) || visit.has_attachments || !visit.updated_at) return false;
  return toDayKey(new Date(visit.updated_at)) < visit.visit_date.split('T')[0];
}

/** Lens powers are always written with a sign and two decimals. */
export function formatPower(value: number | null): string {
  if (value == null) return '';
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value).toFixed(2)}`;
}

/** Everything else worth a mention in a list, after the main fact. */
export function visitExtras(visit: Visit): string[] {
  const { od, os } = visit.vision_refraction ?? {};
  const lenses = [
    od?.sphere != null && `right ${formatPower(od.sphere)}`,
    os?.sphere != null && `left ${formatPower(os.sphere)}`,
  ].filter(Boolean);
  const lensText = lenses.join(', ');
  return [
    visit.vaccines_administered?.length && plural(visit.vaccines_administered.length, 'vaccine'),
    visit.prescriptions?.length && plural(visit.prescriptions.length, 'prescription'),
    lensText && lensText.charAt(0).toUpperCase() + lensText.slice(1),
    visit.cavities_filled && `${plural(visit.cavities_filled, 'cavity', 'cavities')} filled`,
    visit.xrays_taken && 'X-rays',
    visit.fluoride_treatment && 'Fluoride',
    visit.sealants_applied && 'Sealants',
    ...(visit.tags ?? []),
  ].filter((text): text is string => !!text);
}

export function byDateDesc(a: Visit, b: Visit): number {
  return (
    b.visit_date.localeCompare(a.visit_date) ||
    (b.visit_time ?? '').localeCompare(a.visit_time ?? '') ||
    b.id - a.id
  );
}

export function visitTypeLabel(type: VisitType): string {
  return VISIT_TYPE_LABELS[type] ?? 'Visit';
}

// ---------------------------------------------------------------- Home

/** One plain sentence about who is sick right now. */
export function familyHeadline(people: Person[], illnesses: Illness[]): string {
  const names = new Map(people.map((p) => [p.id, p.name]));
  const sick = illnesses.filter((i) => isSickNow(i) && names.has(i.person_id));
  const sickIds = [...new Set(sick.map((i) => i.person_id))];
  if (people.length === 0) return 'Welcome to Trajectory';
  if (sickIds.length === 0) {
    return people.length === 1 ? `${people[0].name} is healthy` : 'Everyone is healthy';
  }
  if (sickIds.length > 1) {
    return `${joinNames(sickIds.map((id) => names.get(id) as string))} are sick`;
  }
  const illness = sick[0];
  const known = illness.illness_types?.some((t) => t !== 'other');
  const what = known ? ` of ${lowerFirst(illnessTitle(illness.illness_types))}` : '';
  const first = `${names.get(sickIds[0])} is on day ${illnessDays(illness)}${what || ' of being sick'}`;
  return people.length === 1 ? first : `${first}. No one else is sick.`;
}
