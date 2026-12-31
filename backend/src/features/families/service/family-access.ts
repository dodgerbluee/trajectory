/**
 * Family-based access. People belong to a family, and only that family's members
 * can see them. Owners and parents can edit; read-only members can only look.
 *
 * Every route that touches a person's data goes through this file.
 */

import { query } from '../../../db/connection.js';
import { ForbiddenError, NotFoundError } from '../../../middleware/error-handler.js';

/**
 * Return family IDs the user is a member of (for filtering people).
 */
export async function getFamilyIdsForUser(userId: number): Promise<number[]> {
  const result = await query<{ family_id: number }>(
    'SELECT family_id FROM family_members WHERE user_id = $1',
    [userId]
  );
  return result.rows.map((r) => r.family_id);
}

/**
 * Return person IDs the user can access (for filtering visits, illnesses, etc.).
 */
export async function getAccessiblePersonIds(userId: number): Promise<number[]> {
  const familyIds = await getFamilyIdsForUser(userId);
  if (familyIds.length === 0) return [];
  const result = await query<{ id: number }>(
    'SELECT id FROM people WHERE family_id = ANY($1::int[])',
    [familyIds]
  );
  return result.rows.map((r) => r.id);
}

/**
 * Where a new person goes when no family was named: one the user owns, else one where
 * they are a parent, so someone who joined by invite adds to the family they share.
 * Only a user with neither gets a new family of their own.
 */
export async function getOrCreateDefaultFamilyForUser(userId: number): Promise<number> {
  const existing = await query<{ family_id: number }>(
    `SELECT family_id FROM family_members WHERE user_id = $1 AND role IN ('owner', 'parent')
     ORDER BY role = 'owner' DESC, family_id LIMIT 1`,
    [userId]
  );
  if (existing.rows.length > 0) {
    return existing.rows[0].family_id;
  }
  const insert = await query<{ id: number }>(
    `INSERT INTO families (name) VALUES ('My Family') RETURNING id`
  );
  const familyId = insert.rows[0].id;
  await query(
    'INSERT INTO family_members (family_id, user_id, role) VALUES ($1, $2, $3)',
    [familyId, userId, 'owner']
  );
  return familyId;
}

/**
 * True if the user can access the person (is in the person's family).
 */
export async function canAccessPerson(userId: number, personId: number): Promise<boolean> {
  const result = await query<{ family_id: number }>(
    `SELECT p.family_id FROM people p
     INNER JOIN family_members fm ON fm.family_id = p.family_id
     WHERE p.id = $1 AND fm.user_id = $2`,
    [personId, userId]
  );
  return result.rows.length > 0;
}

export type FamilyRole = 'owner' | 'parent' | 'read_only';

/**
 * User's role in the family, or null if not a member.
 */
export async function getFamilyRole(userId: number, familyId: number): Promise<FamilyRole | null> {
  const result = await query<{ role: string }>(
    'SELECT role FROM family_members WHERE user_id = $1 AND family_id = $2',
    [userId, familyId]
  );
  const row = result.rows[0];
  if (!row || !['owner', 'parent', 'read_only'].includes(row.role)) return null;
  return row.role as FamilyRole;
}

/**
 * True if the user can edit the family (owner or parent; read_only cannot edit).
 */
export async function canEditFamily(userId: number, familyId: number): Promise<boolean> {
  const role = await getFamilyRole(userId, familyId);
  return role === 'owner' || role === 'parent';
}

/**
 * Family ID for a person, or null if person does not exist.
 */
export async function getFamilyIdForPerson(personId: number): Promise<number | null> {
  const result = await query<{ family_id: number }>(
    'SELECT family_id FROM people WHERE id = $1',
    [personId]
  );
  return result.rows[0]?.family_id ?? null;
}

/**
 * Lookup helper: family + self-owner for a person row.
 */
async function getPersonAccessRow(
  personId: number
): Promise<{ family_id: number; user_id: number | null } | null> {
  const result = await query<{ family_id: number; user_id: number | null }>(
    'SELECT family_id, user_id FROM people WHERE id = $1',
    [personId]
  );
  return result.rows[0] ?? null;
}

/**
 * True if the user can edit medical data on the person (visits, illnesses,
 * measurements, attachments, etc.).
 *
 * Policy: any owner/parent in the family can write medical data — including
 * for self-rows belonging to other adult family members. (See
 * canEditPersonIdentity / canDeletePerson for the stricter checks that apply
 * to identity fields and deletion of self-rows.)
 */
export async function canEditPerson(userId: number, personId: number): Promise<boolean> {
  const familyId = await getFamilyIdForPerson(personId);
  if (familyId == null) return false;
  return canEditFamily(userId, familyId);
}

/**
 * True if the user can edit identity fields on the person (name, date_of_birth,
 * gender, avatar, notes).
 *
 * Policy: for a self-row (people.user_id IS NOT NULL) only the owning user
 * may edit identity. For a non-self person (user_id IS NULL) any family
 * owner/parent may edit identity, matching the legacy behavior.
 */
export async function canEditPersonIdentity(userId: number, personId: number): Promise<boolean> {
  const row = await getPersonAccessRow(personId);
  if (row == null) return false;
  if (row.user_id != null) {
    return row.user_id === userId;
  }
  return canEditFamily(userId, row.family_id);
}

/**
 * True if the user can delete the person row.
 *
 * Policy: a self-row (people.user_id IS NOT NULL) may only be deleted by
 * the owning user — deleting it cascades all of that user's medical history.
 * A non-self person row (user_id IS NULL) may only be deleted by the owner
 * of the family, since it takes every record along.
 */
export async function canDeletePerson(userId: number, personId: number): Promise<boolean> {
  const row = await getPersonAccessRow(personId);
  if (row == null) return false;
  if (row.user_id != null) {
    return row.user_id === userId;
  }
  return (await getFamilyRole(userId, row.family_id)) === 'owner';
}

/**
 * Throws 404 unless the user can see the person. `resource` names what they asked
 * for, so the answer never reveals whether someone else's record exists.
 */
export async function requirePersonAccess(userId: number, personId: number | undefined, resource: string): Promise<void> {
  if (personId === undefined || !(await canAccessPerson(userId, personId))) {
    throw new NotFoundError(resource);
  }
}

/** Like requirePersonAccess, and throws 403 if the user can see the person but not edit. */
export async function requirePersonEdit(userId: number, personId: number | undefined, resource: string): Promise<void> {
  await requirePersonAccess(userId, personId, resource);
  if (!(await canEditPerson(userId, personId!))) {
    throw new ForbiddenError('You have read-only access to this family.');
  }
}

/** People whose records the user may export: their own, and those in families where they are an owner or parent. */
export async function getExportablePersonIds(userId: number): Promise<number[]> {
  const result = await query<{ id: number }>(
    `SELECT p.id FROM people p
     WHERE p.user_id = $1 OR EXISTS (SELECT 1 FROM family_members fm
       WHERE fm.family_id = p.family_id AND fm.user_id = $1 AND fm.role IN ('owner', 'parent'))`,
    [userId]
  );
  return result.rows.map((row) => row.id);
}

/**
 * Create a self-record row for a user: a people row with user_id pointing
 * back to the user. Returns the new person id, or null if the user already
 * has a self-row (race-safe via ON CONFLICT against the people_user_id_unique
 * constraint). Callers should treat null as "already exists" and respond 409.
 *
 * Goes in `familyId`, which the caller has checked, or else in the default family.
 *
 * Called by the "do you want a profile for yourself?" prompt and by the
 * Family-page "Add yourself" entry.
 */
export async function createSelfRecordForUser(
  userId: number,
  fields: {
    name: string;
    date_of_birth: string; // YYYY-MM-DD
    gender: 'male' | 'female';
    notes?: string | null;
  },
  familyId?: number
): Promise<number | null> {
  const inserted = await query<{ id: number }>(
    `INSERT INTO people (family_id, user_id, name, date_of_birth, gender, notes)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_id) DO NOTHING
     RETURNING id`,
    [familyId ?? (await getOrCreateDefaultFamilyForUser(userId)), userId, fields.name, fields.date_of_birth, fields.gender, fields.notes ?? null]
  );
  return inserted.rows[0]?.id ?? null;
}
