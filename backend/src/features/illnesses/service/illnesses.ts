/**
 * Illnesses: reading and writing the row together with its list of types.
 */

import { pool, type Queryable } from '../../../db/connection.js';
import { NotFoundError, ValidationError } from '../../../middleware/error-handler.js';
import {
  validateDate,
  validateDateRange,
  validateIllnessTypes,
  validateOptionalDate,
  validateOptionalInteger,
  validateOptionalNumber,
  validateOptionalString,
  validatePositiveInteger,
} from '../../../middleware/validation.js';
import { requireBorn } from '../../shared/service/records.js';
import { illnessRowToIllness, type Illness, type IllnessRow, type IllnessType } from '../../../types/database.js';

type IllnessFields = Omit<Illness, 'id' | 'person_id' | 'created_at' | 'updated_at'>;

const PARSERS: { [K in keyof IllnessFields]: (value: unknown, field: string) => IllnessFields[K] } = {
  start_date: validateDate,
  end_date: validateOptionalDate,
  symptoms: validateOptionalString,
  temperature: (value, field) => validateOptionalNumber(value, field, 95, 110),
  severity: (value, field) => validateOptionalInteger(value, field, 1, 10),
  visit_id: (value, field) => (value ? validatePositiveInteger(value, field) : null),
  notes: validateOptionalString,
  illness_types: (value, field) => {
    const types = validateIllnessTypes(value, field);
    if (types.length === 0) throw new ValidationError('Choose at least one illness', field);
    return types;
  },
};

const REQUIRED: (keyof IllnessFields)[] = ['start_date', 'illness_types'];

/** Check the fields present in `body`. A field that was not sent is left out, so an update leaves it alone. */
export function parseIllnessFields(body: Record<string, unknown>, { creating }: { creating: boolean }): Partial<IllnessFields> {
  const names = (Object.keys(PARSERS) as (keyof IllnessFields)[]).filter(
    (name) => body[name] !== undefined || (creating && REQUIRED.includes(name))
  );
  return Object.fromEntries(names.map((name) => [name, PARSERS[name](body[name], name)]));
}

const SELECT = `
  SELECT i.*, ARRAY(
    SELECT t.illness_type::text FROM illness_illness_types t WHERE t.illness_id = i.id ORDER BY t.illness_type
  ) AS illness_types
  FROM illnesses i`;

type FullRow = IllnessRow & { illness_types: IllnessType[] };

export async function findIllnesses(
  personIds: number[],
  filters: { illnessType?: string; startDate?: string; endDate?: string; limit: number; offset: number }
): Promise<Illness[]> {
  const result = await pool.query<FullRow>(
    `${SELECT}
     WHERE i.person_id = ANY($1::int[])
       AND ($2::text IS NULL OR EXISTS (
         SELECT 1 FROM illness_illness_types t WHERE t.illness_id = i.id AND t.illness_type = $2))
       AND ($3::date IS NULL OR i.start_date >= $3)
       AND ($4::date IS NULL OR i.end_date IS NULL OR i.end_date <= $4)
     ORDER BY i.start_date DESC, i.id DESC
     LIMIT $5 OFFSET $6`,
    [
      personIds,
      filters.illnessType ?? null,
      filters.startDate ?? null,
      filters.endDate ?? null,
      filters.limit,
      filters.offset,
    ]
  );
  return result.rows.map((row) => illnessRowToIllness(row, row.illness_types));
}

export async function getIllness(id: number, db: Queryable = pool): Promise<Illness> {
  const result = await db.query<FullRow>(`${SELECT} WHERE i.id = $1`, [id]);
  if (result.rows.length === 0) throw new NotFoundError('Illness');
  return illnessRowToIllness(result.rows[0], result.rows[0].illness_types);
}

/** Lock the row until the transaction ends, so that two edits cannot overwrite each other. */
export async function lockIllness(db: Queryable, id: number): Promise<{ updated_at: Date }> {
  const result = await db.query<{ updated_at: Date }>('SELECT updated_at FROM illnesses WHERE id = $1 FOR UPDATE', [id]);
  if (result.rows.length === 0) throw new NotFoundError('Illness');
  return result.rows[0];
}

/** Insert an illness, or update the one with `id`. */
export async function saveIllness(
  db: Queryable,
  personId: number,
  fields: Partial<IllnessFields>,
  existing?: Illness
): Promise<Illness> {
  const { illness_types: types, ...columns } = fields;
  const merged = { ...existing, ...fields };
  validateDateRange(merged.start_date!, merged.end_date);
  await requireBorn(db, personId, fields.start_date, 'start_date');
  if (columns.visit_id) {
    const visit = await db.query('SELECT 1 FROM visits WHERE id = $1 AND person_id = $2', [columns.visit_id, personId]);
    if (visit.rows.length === 0) throw new NotFoundError('Visit');
  }

  const names = Object.keys(columns);
  const values = Object.values(columns);
  let id: number;
  if (existing) {
    id = existing.id;
    const assignments = [...names.map((name, i) => `${name} = $${i + 2}`), 'updated_at = NOW()'];
    await db.query(`UPDATE illnesses SET ${assignments.join(', ')} WHERE id = $1`, [id, ...values]);
  } else {
    const created = await db.query<{ id: number }>(
      `INSERT INTO illnesses (person_id, ${names.join(', ')})
       VALUES ($1, ${names.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING id`,
      [personId, ...values]
    );
    id = created.rows[0].id;
  }

  if (types) {
    await db.query('DELETE FROM illness_illness_types WHERE illness_id = $1', [id]);
    await db.query(
      'INSERT INTO illness_illness_types (illness_id, illness_type) SELECT $1, unnest($2::text[])',
      [id, types]
    );
  }
  return getIllness(id, db);
}
