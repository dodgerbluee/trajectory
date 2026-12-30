/**
 * Every editable column of a visit, with how to check it. Creating and updating a
 * visit both work from this list, so a new column needs one line here.
 */

import type { Visit } from '../../../types/database.js';
import { VISIT_TYPES } from '../../../types/database.js';
import { ValidationError } from '../../../middleware/error-handler.js';
import {
  validateDate,
  validateEnum,
  validateOptionalBoolean,
  validateOptionalDate,
  validateOptionalInteger,
  validateOptionalNumber,
  validateOptionalString,
} from '../../../middleware/validation.js';

type Parse = (value: unknown, field: string) => unknown;

const text: Parse = validateOptionalString;
const flag: Parse = validateOptionalBoolean;
const day: Parse = validateOptionalDate;
const amount: Parse = (value, field) => validateOptionalNumber(value, field, 0);
const percentile: Parse = (value, field) => validateOptionalNumber(value, field, 0, 100);
const count: Parse = (value, field) => validateOptionalInteger(value, field, 0);

const time: Parse = (value, field) => {
  const input = validateOptionalString(value);
  if (input === null) return null;
  const match = /^(\d{1,2}):(\d{2})(:\d{2})?$/.exec(input);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59) {
    throw new ValidationError(`${field} must be a time such as 14:30`, field);
  }
  return `${match[1].padStart(2, '0')}:${match[2]}`;
};

function list(value: unknown, field: string): unknown[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw new ValidationError(`${field} must be a list`, field);
  return value;
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ValidationError(`${field} must be an object`, field);
  }
  return value as Record<string, unknown>;
}

function orNull<T>(items: T[]): T[] | null {
  return items.length > 0 ? items : null;
}

const strings: Parse = (value, field) =>
  orNull(list(value, field).map(validateOptionalString).filter((item) => item !== null));

const prescriptions: Parse = (value, field) =>
  orNull(
    list(value, field).map((item) => {
      const { medication, dosage, duration, notes } = record(item, field);
      const required = [medication, dosage, duration].map(validateOptionalString);
      if (required.includes(null)) {
        throw new ValidationError('Each prescription needs a medication, dosage and duration', field);
      }
      const note = validateOptionalString(notes);
      return {
        medication: required[0],
        dosage: required[1],
        duration: required[2],
        ...(note ? { notes: note } : {}),
      };
    })
  );

const dentalProcedures: Parse = (value, field) =>
  orNull(
    list(value, field).map((item) => {
      const { procedure, tooth_number, location, notes } = record(item, field);
      const name = validateOptionalString(procedure);
      if (!name) throw new ValidationError('Each dental procedure needs a name', field);
      return {
        procedure: name,
        tooth_number: tooth_number == null ? null : String(tooth_number),
        location: validateOptionalString(location),
        notes: validateOptionalString(notes),
      };
    })
  );

const refraction: Parse = (value, field) => {
  if (value === undefined || value === null || value === '') return null;
  const { od, os, notes } = record(value, field);
  const eye = (input: unknown) => {
    const { sphere, cylinder, axis } = input == null ? ({} as Record<string, unknown>) : record(input, field);
    return {
      sphere: validateOptionalNumber(sphere, field),
      cylinder: validateOptionalNumber(cylinder, field),
      axis: validateOptionalNumber(axis, field),
    };
  };
  return { od: eye(od), os: eye(os), notes: validateOptionalString(notes) };
};

const FIELDS = {
  visit_date: validateDate,
  visit_time: time,
  visit_type: (value, field) => validateEnum(value, field, VISIT_TYPES),
  location: text,
  doctor_name: text,
  title: text,

  weight_value: amount,
  weight_ounces: (value, field) => validateOptionalInteger(value, field, 0, 15),
  weight_percentile: percentile,
  height_value: amount,
  height_percentile: percentile,
  head_circumference_value: amount,
  head_circumference_percentile: percentile,
  bmi_value: amount,
  bmi_percentile: percentile,
  blood_pressure: text,
  heart_rate: (value, field) => validateOptionalInteger(value, field, 40, 250),

  symptoms: text,
  temperature: (value, field) => validateOptionalNumber(value, field, 95, 110),
  illness_start_date: day,
  end_date: day,

  injury_type: text,
  injury_location: text,
  treatment: text,

  vision_prescription: text,
  vision_refraction: refraction,
  ordered_glasses: flag,
  ordered_contacts: flag,

  dental_procedure_type: text,
  dental_notes: text,
  cleaning_type: text,
  cavities_found: count,
  cavities_filled: count,
  xrays_taken: flag,
  fluoride_treatment: flag,
  sealants_applied: flag,
  dental_procedures: dentalProcedures,

  vaccines_administered: strings,
  prescriptions,
  tags: strings,
  notes: text,
} satisfies Partial<Record<keyof Visit, Parse>>;

export type VisitFields = Pick<Visit, keyof typeof FIELDS>;

const REQUIRED: (keyof VisitFields)[] = ['visit_date', 'visit_type'];

/** Check the fields present in `body`. A field that was not sent is left out, so an update leaves it alone. */
export function parseVisitFields(body: Record<string, unknown>, { creating }: { creating: boolean }): Partial<VisitFields> {
  const names = (Object.keys(FIELDS) as (keyof VisitFields)[]).filter(
    (name) => body[name] !== undefined || (creating && REQUIRED.includes(name))
  );
  return Object.fromEntries(names.map((name) => [name, FIELDS[name](body[name], name)]));
}

/** Lists and objects are kept as JSON. */
export function toColumn(value: unknown): unknown {
  return typeof value === 'object' && value !== null ? JSON.stringify(value) : value;
}

/** Rules that involve more than one field. Pass the whole visit as it will be saved. */
export function checkVisit(visit: Partial<VisitFields>): void {
  const { visit_date, illness_start_date, end_date, cavities_found, cavities_filled } = visit;
  if (illness_start_date && illness_start_date > visit_date!) {
    throw new ValidationError('The illness cannot start after the visit', 'illness_start_date');
  }
  if (end_date && end_date < (illness_start_date ?? visit_date!)) {
    throw new ValidationError('The end date cannot be before the start date', 'end_date');
  }
  if (cavities_filled != null && cavities_found != null && cavities_filled > cavities_found) {
    throw new ValidationError('More cavities filled than found', 'cavities_filled');
  }
}
