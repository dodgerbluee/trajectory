/**
 * What a visit form holds, apart from how it looks: which sections a visit can
 * have, which fields belong to each, and what gets sent when it is saved.
 */

import { toShown, type Measure } from '@lib/units';
import type { CreateVisitInput, IllnessType, UpdateVisitInput, Visit, VisitType } from '@shared/types/api';

export type SectionId =
  | 'measurements'
  | 'illness'
  | 'injury'
  | 'vision'
  | 'dental'
  | 'vaccines'
  | 'prescriptions';

export const SECTION_LABELS: Record<SectionId, string> = {
  illness: 'Illness',
  injury: 'Injury',
  vision: 'Vision',
  dental: 'Dental',
  measurements: 'Measurements',
  vaccines: 'Vaccines',
  prescriptions: 'Prescriptions',
};

/** In the order they appear, after the visit's own section. */
export const SECTION_IDS = Object.keys(SECTION_LABELS) as SectionId[];

/** The section each kind of visit is about. It can't be turned off. */
export const MAIN_SECTION: Record<VisitType, SectionId> = {
  wellness: 'measurements',
  sick: 'illness',
  injury: 'injury',
  vision: 'vision',
  dental: 'dental',
};

export type VisitDraft = Omit<
  CreateVisitInput,
  'person_id' | 'illnesses' | 'create_illness' | 'illness_severity' | 'needs_glasses'
> & { illnesses: IllnessType[] };

const SECTION_FIELDS: Record<SectionId, (keyof VisitDraft)[]> = {
  measurements: [
    'weight_value',
    'weight_ounces',
    'weight_percentile',
    'height_value',
    'height_percentile',
    'head_circumference_value',
    'head_circumference_percentile',
    'bmi_value',
    'bmi_percentile',
    'blood_pressure',
    'heart_rate',
  ],
  illness: ['illnesses', 'symptoms', 'temperature', 'illness_start_date', 'end_date'],
  injury: ['injury_type', 'injury_location', 'treatment'],
  vision: ['vision_prescription', 'vision_refraction', 'ordered_glasses', 'ordered_contacts'],
  dental: [
    'dental_procedure_type',
    'dental_notes',
    'cleaning_type',
    'cavities_found',
    'cavities_filled',
    'xrays_taken',
    'fluoride_treatment',
    'sealants_applied',
    'next_appointment_date',
    'dental_procedures',
  ],
  vaccines: ['vaccines_administered'],
  prescriptions: ['prescriptions'],
};

const LIST_FIELDS = new Set<keyof VisitDraft>(['illnesses', 'vaccines_administered', 'prescriptions']);

/** An unticked box counts as blank, a zero doesn't. */
function isBlank(value: unknown): boolean {
  if (value == null || value === false) return true;
  if (typeof value === 'string') return value.trim() === '';
  if (typeof value === 'object') return Object.values(value).every(isBlank);
  return false;
}

function hasData(draft: VisitDraft, section: SectionId): boolean {
  return SECTION_FIELDS[section].some((field) => !isBlank(draft[field]));
}

/** True once anything beyond the appointment itself is filled in. */
export function hasResults(draft: VisitDraft): boolean {
  return SECTION_IDS.some((id) => hasData(draft, id));
}

/** The main section first, then any that already hold something. */
export function openSections(type: VisitType, draft: VisitDraft): SectionId[] {
  const main = MAIN_SECTION[type];
  return [main, ...SECTION_IDS.filter((id) => id !== main && hasData(draft, id))];
}

function blankFields(section: SectionId): Partial<VisitDraft> {
  return Object.fromEntries(SECTION_FIELDS[section].map((f) => [f, LIST_FIELDS.has(f) ? [] : null]));
}

export function emptyDraft(type: VisitType, date: string): VisitDraft {
  const draft = {
    visit_type: type,
    visit_date: date,
    visit_time: null,
    location: null,
    doctor_name: null,
    title: null,
    tags: [],
    notes: null,
  } as unknown as VisitDraft;
  for (const id of SECTION_IDS) Object.assign(draft, blankFields(id));
  return draft;
}

export function draftFromVisit(visit: Visit): VisitDraft {
  const date = visit.visit_date.split('T')[0];
  const draft = emptyDraft(visit.visit_type, date);
  const source = visit as unknown as Record<string, unknown>;
  for (const key of Object.keys(draft)) {
    if (source[key] != null) (draft as unknown as Record<string, unknown>)[key] = source[key];
  }
  draft.visit_date = date;
  // Visits saved before glasses and contacts were tracked apart
  draft.ordered_glasses = visit.ordered_glasses ?? visit.needs_glasses ?? null;
  return draft;
}

type NumberField = {
  [K in keyof VisitDraft]-?: NonNullable<VisitDraft[K]> extends number ? K : never;
}[keyof VisitDraft];

/** Lowest and highest value that makes sense. The server refuses most of the rest. */
const LIMITS: Partial<Record<SectionId, [NumberField, string, number, number, Measure?][]>> = {
  measurements: [
    ['height_value', 'Height', 0, 120, 'length'],
    ['height_percentile', 'Height percentile', 0, 100],
    ['weight_value', 'Weight', 0, 1500, 'weight'],
    ['weight_ounces', 'Ounces', 0, 15],
    ['weight_percentile', 'Weight percentile', 0, 100],
    ['bmi_value', 'BMI', 0, 150],
    ['bmi_percentile', 'BMI percentile', 0, 100],
    ['head_circumference_value', 'Head size', 0, 40, 'length'],
    ['head_circumference_percentile', 'Head size percentile', 0, 100],
    ['heart_rate', 'Heart rate', 40, 250],
  ],
  dental: [
    ['cavities_found', 'Cavities found', 0, 32],
    ['cavities_filled', 'Cavities filled', 0, 32],
  ],
};

function outOfRange(
  value: number | null | undefined,
  label: string,
  min: number,
  max: number,
  measure?: Measure
): string | null {
  if (value == null || (value >= min && value <= max)) return null;
  const shown = (limit: number) => (measure && limit ? toShown(measure, limit) : limit);
  return `${label} should be from ${shown(min)} to ${shown(max)}.`;
}

export const temperatureProblem = (value: number | null | undefined) => outOfRange(value, 'Temperature', 95, 110, 'temperature');

function refractionProblem(draft: VisitDraft): string | null {
  for (const [side, name] of [['od', 'Right eye'], ['os', 'Left eye']] as const) {
    const eye = draft.vision_refraction?.[side];
    const found =
      outOfRange(eye?.sphere, `${name} sphere`, -30, 30) ??
      outOfRange(eye?.cylinder, `${name} cylinder`, -15, 15) ??
      outOfRange(eye?.axis, `${name} axis`, 0, 180);
    if (found) return found;
  }
  return null;
}

/** Numbers and dates that can't be right, in the sections being saved. */
function findBadValue(draft: VisitDraft, sections: SectionId[]): string | null {
  for (const id of sections) {
    for (const [field, label, min, max, measure] of LIMITS[id] ?? []) {
      const found = outOfRange(draft[field], label, min, max, measure);
      if (found) return found;
    }
  }
  if (sections.includes('illness')) {
    const { temperature, illness_start_date: start, end_date: end } = draft;
    const found = temperatureProblem(temperature);
    if (found) return found;
    if (start && start.split('T')[0] > draft.visit_date) return 'The illness can’t start after the visit.';
    if (start && end && end.split('T')[0] < start.split('T')[0]) return 'The illness can’t end before it started.';
  }
  if (sections.includes('vision')) {
    const found = refractionProblem(draft);
    if (found) return found;
  }
  if (
    sections.includes('dental') &&
    draft.cavities_found != null &&
    draft.cavities_filled != null &&
    draft.cavities_filled > draft.cavities_found
  ) {
    return 'More cavities were filled than found.';
  }
  return null;
}

/** The first thing to fix before saving, or null. */
export function findProblem(draft: VisitDraft, sections: SectionId[], upcoming: boolean): string | null {
  if (!draft.visit_date) return 'Pick a date for the visit.';
  if (upcoming) return null;
  if (draft.visit_type === 'sick' && draft.illnesses.length === 0) return 'Pick at least one illness.';
  if (draft.visit_type === 'injury' && !draft.injury_type?.trim()) return 'Say what the injury was.';
  if (
    sections.includes('prescriptions') &&
    draft.prescriptions?.some((rx) => !isBlank(rx) && [rx.medication, rx.dosage, rx.duration].some(isBlank))
  ) {
    return 'Each prescription needs a name, a dose and how long to take it.';
  }
  return findBadValue(draft, sections);
}

/**
 * What to save. An upcoming visit sends only the appointment. Otherwise
 * sections that were turned off are cleared, so they stop showing.
 */
export function toPayload(
  draft: VisitDraft,
  sections: SectionId[],
  upcoming: boolean
): UpdateVisitInput & Pick<CreateVisitInput, 'visit_date' | 'visit_type'> {
  if (upcoming) {
    const { visit_type, visit_date, visit_time, location, doctor_name, title, tags, notes } = draft;
    return { visit_type, visit_date, visit_time, location, doctor_name, title, tags, notes };
  }
  const payload = { ...draft };
  for (const id of SECTION_IDS) {
    if (!sections.includes(id)) Object.assign(payload, blankFields(id));
  }
  payload.prescriptions = payload.prescriptions?.filter((rx) => !isBlank(rx));
  return payload;
}
