/**
 * Visits: reading and writing the row together with the illnesses seen at it.
 */

import { pool, type Queryable } from '../../../db/connection.js';
import { NotFoundError } from '../../../middleware/error-handler.js';
import { visitRowToVisit, type IllnessType, type Visit, type VisitRow } from '../../../types/database.js';
import { requireBorn } from '../../shared/service/records.js';
import { checkVisit, toColumn, type VisitFields } from './visit-fields.js';

const SELECT = `
  SELECT v.*,
    ARRAY(SELECT vi.illness_type::text FROM visit_illnesses vi WHERE vi.visit_id = v.id ORDER BY vi.id) AS illnesses,
    EXISTS (SELECT 1 FROM visit_attachments va WHERE va.visit_id = v.id) AS has_attachments
  FROM visits v`;

type FullRow = VisitRow & { illnesses: IllnessType[] };

function toVisit(row: FullRow): Visit {
  return { ...visitRowToVisit(row), illnesses: row.illnesses.length > 0 ? row.illnesses : null };
}

export async function findVisits(
  personIds: number[],
  filters: { visitType?: string; after?: string; limit: number; offset: number }
): Promise<Visit[]> {
  const direction = filters.after ? 'ASC' : 'DESC';
  const result = await pool.query<FullRow>(
    `${SELECT}
     WHERE v.person_id = ANY($1::int[])
       AND ($2::text IS NULL OR v.visit_type = $2)
       AND ($3::date IS NULL OR v.visit_date > $3)
     ORDER BY v.visit_date ${direction}, v.id ${direction}
     LIMIT $4 OFFSET $5`,
    [personIds, filters.visitType ?? null, filters.after ?? null, filters.limit, filters.offset]
  );
  return result.rows.map(toVisit);
}

export async function getVisit(id: number, db: Queryable = pool): Promise<Visit> {
  const result = await db.query<FullRow>(`${SELECT} WHERE v.id = $1`, [id]);
  if (result.rows.length === 0) throw new NotFoundError('Visit');
  return toVisit(result.rows[0]);
}

/** Lock the row until the transaction ends, so that two edits cannot overwrite each other. */
export async function lockVisit(db: Queryable, id: number): Promise<{ updated_at: Date }> {
  const result = await db.query<{ updated_at: Date }>('SELECT updated_at FROM visits WHERE id = $1 FOR UPDATE', [id]);
  if (result.rows.length === 0) throw new NotFoundError('Visit');
  return result.rows[0];
}

/** Insert a visit, or update `existing`. `illnesses` left undefined keeps the current ones. */
export async function saveVisit(
  db: Queryable,
  personId: number,
  fields: Partial<VisitFields>,
  illnesses: IllnessType[] | undefined,
  existing?: Visit
): Promise<Visit> {
  checkVisit({ ...existing, ...fields });
  await requireBorn(db, personId, fields.visit_date, 'visit_date');

  const names = Object.keys(fields);
  const values = Object.values(fields).map(toColumn);
  let id: number;
  if (existing) {
    id = existing.id;
    const assignments = [...names.map((name, i) => `${name} = $${i + 2}`), 'updated_at = NOW()'];
    await db.query(`UPDATE visits SET ${assignments.join(', ')} WHERE id = $1`, [id, ...values]);
  } else {
    const created = await db.query<{ id: number }>(
      `INSERT INTO visits (person_id, ${names.join(', ')})
       VALUES ($1, ${names.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING id`,
      [personId, ...values]
    );
    id = created.rows[0].id;
  }

  if (illnesses) {
    await db.query('DELETE FROM visit_illnesses WHERE visit_id = $1', [id]);
    await db.query('INSERT INTO visit_illnesses (visit_id, illness_type) SELECT $1, unnest($2::text[])', [id, illnesses]);
  }
  return getVisit(id, db);
}
