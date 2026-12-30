/**
 * Database type definitions
 * These match the PostgreSQL schema exactly
 */

// ============================================================================
// People
// ============================================================================

export type Gender = 'male' | 'female';

export interface CreatePersonInput {
  name: string;
  date_of_birth: string; // ISO date string from API
  gender: Gender;
  notes?: string | null;
  due_date?: string | null; // ISO date string from API
  birth_weight?: number | null;
  birth_weight_ounces?: number | null;
  birth_height?: number | null;
}

// ============================================================================
// Measurements
// ============================================================================

export interface CreateMeasurementInput {
  person_id: number;
  measurement_date: string; // ISO date string from API
  label?: string | null;
  weight_value?: number | null;
  weight_ounces?: number | null;
  weight_percentile?: number | null;
  height_value?: number | null;
  height_percentile?: number | null;
  head_circumference_value?: number | null;
  head_circumference_percentile?: number | null;
}

// ============================================================================
// Medical Events
// ============================================================================

export type EventType = 'doctor_visit' | 'illness';

export interface CreateMedicalEventInput {
  person_id: number;
  event_type: EventType;
  start_date: string; // ISO date string from API
  end_date?: string | null; // ISO date string from API
  description: string;
}

// ============================================================================
// Database query result types
// ============================================================================

/**
 * Raw row from PostgreSQL query
 * DATE columns come back as 'YYYY-MM-DD' strings, timestamps as Date objects
 * Numeric/decimal fields come back as strings and need parsing
 */
export interface PersonRow {
  id: number;
  family_id: number;
  user_id: number | null;
  name: string;
  date_of_birth: string;
  gender: Gender;
  avatar: string | null;
  notes: string | null;
  due_date: string | null;
  birth_weight: string | null; // Decimal comes as string
  birth_weight_ounces: number | null;
  birth_height: string | null; // Decimal comes as string
  created_at: Date;
  updated_at: Date;
}

export interface MeasurementRow {
  id: number;
  person_id: number;
  measurement_date: string;
  label: string | null;
  weight_value: string | null; // Decimal comes as string
  weight_ounces: number | null; // Integer comes as number
  weight_percentile: string | null; // Decimal comes as string
  height_value: string | null; // Decimal comes as string
  height_percentile: string | null; // Decimal comes as string
  head_circumference_value: string | null; // Decimal comes as string
  head_circumference_percentile: string | null; // Decimal comes as string
  created_at: Date;
  updated_at: Date;
}

export interface MedicalEventRow {
  id: number;
  person_id: number;
  event_type: EventType;
  start_date: string;
  end_date: string | null;
  description: string;
  created_at: Date;
  updated_at: Date;
}

// ============================================================================
// Visits (Unified wellness and sick visits)
// ============================================================================

export type VisitType = 'wellness' | 'sick' | 'injury' | 'vision' | 'dental';

export const VISIT_TYPES: readonly VisitType[] = ['wellness', 'sick', 'injury', 'vision', 'dental'];

export const ILLNESS_TYPES = [
  'flu',
  'strep',
  'rsv',
  'covid',
  'cold',
  'stomach_bug',
  'ear_infection',
  'hand_foot_mouth',
  'croup',
  'pink_eye',
  'other',
] as const;

export type IllnessType = (typeof ILLNESS_TYPES)[number];

export interface Prescription {
  medication: string;
  dosage: string;
  duration: string;
  notes?: string;
}

export interface Visit {
  id: number;
  person_id: number;
  visit_date: string; // ISO date string
  visit_time: string | null; // "HH:MM" (optional appointment time)
  visit_type: VisitType;
  location: string | null;
  doctor_name: string | null;
  title: string | null;
  
  // Measurements
  weight_value: number | null;
  weight_ounces: number | null;
  weight_percentile: number | null;
  height_value: number | null;
  height_percentile: number | null;
  head_circumference_value: number | null;
  head_circumference_percentile: number | null;
  bmi_value: number | null;
  bmi_percentile: number | null;
  blood_pressure: string | null; // e.g., "120/80"
  heart_rate: number | null;
  
  // Sick visit fields
  // illnesses are stored in `visit_illnesses` join table; no single `illness_type` on visits
  symptoms: string | null;
  temperature: number | null;
  illness_start_date: string | null; // ISO date string
  end_date: string | null; // ISO date string
  
  // Injury visit fields
  injury_type: string | null; // e.g., "sprain", "laceration", "fracture", "bruise", "burn", "other"
  injury_location: string | null; // e.g., "left ankle", "forehead", "right arm"
  treatment: string | null; // e.g., "stitches", "splint", "ice and rest"
  
  // Vision visit fields
  vision_prescription: string | null; // Prescription details
  // Structured refraction data (OD/OS) stored as JSONB
  vision_refraction?: {
    od: { sphere: number | null; cylinder: number | null; axis: number | null };
    os: { sphere: number | null; cylinder: number | null; axis: number | null };
    notes?: string | null;
  } | null;
  // Whether glasses or contacts were ordered during the visit
  ordered_glasses: boolean | null;
  ordered_contacts: boolean | null;
  // Legacy column retained for compatibility
  needs_glasses: boolean | null;
  
  // Dental visit fields
  dental_procedure_type: string | null;
  dental_notes: string | null;
  cleaning_type: string | null;
  cavities_found: number | null;
  cavities_filled: number | null;
  xrays_taken: boolean | null;
  fluoride_treatment: boolean | null;
  sealants_applied: boolean | null;
  dental_procedures?: {
    procedure: string;
    tooth_number?: string | null;
    location?: string | null;
    notes?: string | null;
  }[] | null;
  
  // Medical interventions
  vaccines_administered: string[] | null;
  prescriptions: Prescription[] | null;

  // Joined from visit_illnesses (not stored on visits table)
  illnesses?: IllnessType[] | null;
  
  tags: string[] | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  // Present on list responses; omitted on single-row fetches.
  has_attachments?: boolean;
}

export interface VisitRow {
  id: number;
  person_id: number;
  visit_date: string;
  visit_time: string | null; // pg returns "HH:MM:SS"
  visit_type: VisitType;
  location: string | null;
  doctor_name: string | null;
  title: string | null;
  
  weight_value: string | null; // Decimal comes as string
  weight_ounces: number | null;
  weight_percentile: string | null;
  height_value: string | null;
  height_percentile: string | null;
  head_circumference_value: string | null;
  head_circumference_percentile: string | null;
  bmi_value: string | null;
  bmi_percentile: string | null;
  blood_pressure: string | null;
  heart_rate: number | null;
  
  symptoms: string | null;
  temperature: string | null; // Decimal comes as string
  illness_start_date: string | null;
  end_date: string | null;
  
  // Injury visit fields
  injury_type: string | null;
  injury_location: string | null;
  treatment: string | null;
  
  // Vision visit fields
  vision_prescription?: string | null;
  vision_refraction?: {
    od?: { sphere?: number | null; cylinder?: number | null; axis?: number | null } | null;
    os?: { sphere?: number | null; cylinder?: number | null; axis?: number | null } | null;
    notes?: string | null;
  } | null;
  ordered_glasses?: boolean | null;
  ordered_contacts?: boolean | null;
  needs_glasses?: boolean | null;
  
  // Dental visit fields
  dental_procedure_type?: string | null;
  dental_notes?: string | null;
  cleaning_type?: string | null;
  cavities_found?: number | null;
  cavities_filled?: number | null;
  xrays_taken?: boolean | null;
  fluoride_treatment?: boolean | null;
  sealants_applied?: boolean | null;
  dental_procedures?: unknown; // JSONB field
  
  vaccines_administered: string | null; // TEXT field
  prescriptions: unknown; // JSONB field
  
  tags: string | null; // TEXT field (JSON array)
  notes: string | null;
  created_at: Date;
  updated_at: Date;

  // Computed in list queries (LEFT JOIN / EXISTS); absent in single-row fetches
  has_attachments?: boolean;
}

/** A list kept in a text column: JSON, or comma-separated in rows from older versions. */
function parseTextList(value: string | null): string[] | null {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (Array.isArray(parsed)) return parsed.map(String);
  } catch {
    // Not JSON, so comma-separated.
  }
  return value.split(',').map((item) => item.trim()).filter(Boolean);
}

/**
 * Convert VisitRow from database to Visit for API response
 */
export function visitRowToVisit(row: VisitRow): Visit {
  const parseNum = (x: unknown): number | null => {
    if (x === null || x === undefined || x === '') return null;
    const n = typeof x === 'number' ? x : typeof x === 'string' ? Number(x) : NaN;
    return Number.isFinite(n) ? n : null;
  };

  const parsePrescriptions = (val: unknown): Prescription[] | null => {
    if (val === null || val === undefined) return null;
    if (Array.isArray(val)) return val as Prescription[];
    if (typeof val === 'string') {
      try {
        const parsed = JSON.parse(val) as unknown;
        return Array.isArray(parsed) ? (parsed as Prescription[]) : null;
      } catch {
        return null;
      }
    }
    return null;
  };

  const visitTime = row.visit_time != null && typeof row.visit_time === 'string'
    ? row.visit_time.slice(0, 5)
    : null;

  return {
    id: row.id,
    person_id: row.person_id,
    visit_date: row.visit_date,
    visit_time: visitTime,
    visit_type: row.visit_type,
    location: row.location,
    doctor_name: row.doctor_name,
    title: row.title,
    
    weight_value: row.weight_value ? parseFloat(row.weight_value) : null,
    weight_ounces: row.weight_ounces,
    weight_percentile: row.weight_percentile ? parseFloat(row.weight_percentile) : null,
    height_value: row.height_value ? parseFloat(row.height_value) : null,
    height_percentile: row.height_percentile ? parseFloat(row.height_percentile) : null,
    head_circumference_value: row.head_circumference_value ? parseFloat(row.head_circumference_value) : null,
    head_circumference_percentile: row.head_circumference_percentile ? parseFloat(row.head_circumference_percentile) : null,
    bmi_value: row.bmi_value ? parseFloat(row.bmi_value) : null,
    bmi_percentile: row.bmi_percentile ? parseFloat(row.bmi_percentile) : null,
    blood_pressure: row.blood_pressure,
    heart_rate: row.heart_rate,
    
    // visit-level illness_type removed; illnesses are returned separately from visit_illnesses
    symptoms: row.symptoms,
    temperature: row.temperature ? parseFloat(row.temperature) : null,
    illness_start_date: row.illness_start_date,
    end_date: row.end_date,
    
    // Injury visit fields
    injury_type: row.injury_type,
    injury_location: row.injury_location,
    treatment: row.treatment,
    
    // Vision visit fields
    vision_prescription: row.vision_prescription ?? null,
    vision_refraction: (() => {
      const v = row.vision_refraction;
      if (!v) return null;
      const norm = (eye: unknown) => {
        if (!eye || typeof eye !== 'object') return { sphere: null, cylinder: null, axis: null };
        const e = eye as Record<string, unknown>;
        return {
          sphere: parseNum(e.sphere),
          cylinder: parseNum(e.cylinder),
          axis: parseNum(e.axis),
        };
      };
      return { od: norm(v.od ?? null), os: norm(v.os ?? null), notes: v.notes ?? null };
    })(),
    ordered_glasses: row.ordered_glasses ?? null,
    ordered_contacts: row.ordered_contacts ?? null,
    needs_glasses: row.needs_glasses ?? null,
    
    // Dental visit fields
    dental_procedure_type: row.dental_procedure_type ?? null,
    dental_notes: row.dental_notes ?? null,
    cleaning_type: row.cleaning_type ?? null,
    cavities_found: row.cavities_found ?? null,
    cavities_filled: row.cavities_filled ?? null,
    xrays_taken: row.xrays_taken ?? null,
    fluoride_treatment: row.fluoride_treatment ?? null,
    sealants_applied: row.sealants_applied ?? null,
    dental_procedures: (() => {
      const v = row.dental_procedures;
      if (!v) return null;
      if (Array.isArray(v)) return v as {
        procedure: string;
        tooth_number?: string | null;
        location?: string | null;
        notes?: string | null;
      }[];
      if (typeof v === 'string') {
        try {
          const parsed = JSON.parse(v) as unknown;
          return Array.isArray(parsed) ? (parsed as {
            procedure: string;
            tooth_number?: string | null;
            location?: string | null;
            notes?: string | null;
          }[]) : null;
        } catch {
          return null;
        }
      }
      return null;
    })(),
    
    vaccines_administered: parseTextList(row.vaccines_administered),
    prescriptions: parsePrescriptions(row.prescriptions),
    
    tags: parseTextList(row.tags),
    notes: row.notes,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
    ...(row.has_attachments !== undefined ? { has_attachments: !!row.has_attachments } : {}),
  };
}


// ============================================================================
// Illnesses (Standalone illness tracking)
// ============================================================================

export interface Illness {
  id: number;
  person_id: number;
  illness_types: IllnessType[];
  start_date: string; // ISO date string
  end_date: string | null;
  symptoms: string | null;
  temperature: number | null;
  severity: number | null; // 1-10 scale
  visit_id: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface IllnessRow {
  id: number;
  person_id: number;
  start_date: string;
  end_date: string | null;
  symptoms: string | null;
  temperature: string | null; // Decimal comes as string
  severity: number | null;
  visit_id: number | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

/**
 * Convert IllnessRow + types from database to Illness for API response
 */
export function illnessRowToIllness(row: IllnessRow, illnessTypes: IllnessType[]): Illness {
  return {
    id: row.id,
    person_id: row.person_id,
    illness_types: illnessTypes,
    start_date: row.start_date,
    end_date: row.end_date,
    symptoms: row.symptoms,
    temperature: row.temperature ? parseFloat(row.temperature) : null,
    severity: row.severity,
    visit_id: row.visit_id,
    notes: row.notes,
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}
