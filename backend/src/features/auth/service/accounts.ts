/** Creating, changing, turning off and deleting accounts. Pass the transaction, because these are several writes. */

import type { Queryable } from '../../../db/connection.js';
import { BadRequestError, ConflictError, NotFoundError, ValidationError } from '../../../middleware/error-handler.js';
import { attachmentFilesOf, deleteFiles } from '../../files/service/files.js';
import { revokeInvitesBy } from '../../families/service/membership.js';
import { deleteAuditHistory } from '../../shared/service/audit.js';
import { validateEmail, validatePasswordStrength } from './auth.js';

export function requireStrongPassword(password: string, field: string): void {
  const { valid, errors } = validatePasswordStrength(password);
  if (!valid) throw new ValidationError(errors.join('. '), field);
}

/** Null for a blank one, which is allowed. */
export function parseEmail(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new ValidationError('Invalid email format', 'email');
  const email = value.trim().toLowerCase();
  if (email && !validateEmail(email)) throw new ValidationError('Invalid email format', 'email');
  return email || null;
}

export function parseUsername(value: unknown, field = 'username'): string {
  const username = typeof value === 'string' ? value.trim() : '';
  if (username.length < 2) throw new ValidationError('Username must be at least 2 characters', field);
  if (username.length > 255) throw new ValidationError('That username is too long', field);
  // They don't show, so two names could look the same
  if (/\p{Cc}/u.test(username)) throw new ValidationError('That username has a character that can’t be used', field);
  return username;
}

/** Null for a blank one: the username is shown instead. */
export function parseDisplayName(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.trim().length > 255) throw new ValidationError('That name is too long', 'displayName');
  return value.trim() || null;
}

/** Refuse a username or email that someone other than `userId` has. */
export async function requireUnused(
  db: Queryable,
  { username, email }: { username?: string; email?: string | null },
  userId = 0
): Promise<void> {
  const taken = await db.query<{ same_name: boolean }>(
    `SELECT LOWER(username) = LOWER($1) AS same_name FROM users
     WHERE id <> $3 AND (LOWER(username) = LOWER($1) OR email = $2)`,
    [username ?? null, email ?? null, userId]
  );
  if (taken.rows.length === 0) return;
  const sameName = taken.rows.some((row) => row.same_name);
  throw new ConflictError(
    sameName ? 'Username is already taken' : 'User with this email already exists',
    undefined,
    sameName ? 'username' : 'email'
  );
}

/** Without an admin nobody could manage the server, so changes that could remove the last one wait for each other. */
export async function requireOtherAdmin(db: Queryable, userId: number, refusal: string): Promise<void> {
  await db.query("SELECT pg_advisory_xact_lock(hashtext('trajectory:admins'))");
  const admin = await db.query('SELECT 1 FROM users WHERE id = $1 AND is_instance_admin AND NOT disabled', [userId]);
  if (admin.rows.length === 0) return;
  const others = await db.query('SELECT 1 FROM users WHERE id <> $1 AND is_instance_admin AND NOT disabled LIMIT 1', [userId]);
  if (others.rows.length === 0) throw new BadRequestError(refusal);
}

export interface Deletion {
  /** Families nobody else belongs to. They go, with everything in them. */
  families: { id: number; name: string; people: number }[];
  /** Families that stay and get another owner. */
  handedOver: { id: number; name: string; ownerId: number; owner: string }[];
  /** Families that have nobody who could take over, so the account cannot be deleted yet. */
  stuck: { id: number; name: string }[];
  /** Whether a record of their own goes from a family that stays. */
  ownRecord: boolean;
}

/** What deleting the account takes along. */
export async function planDeletion(db: Queryable, userId: number): Promise<Deletion> {
  const families = await db.query<{
    id: number;
    name: string;
    people: number;
    others: number;
    needs_owner: boolean;
    heir_id: number | null;
    heir: string | null;
  }>(
    `SELECT f.id, COALESCE(f.name, 'My Family') AS name,
       (SELECT COUNT(*)::int FROM people p WHERE p.family_id = f.id) AS people,
       (SELECT COUNT(*)::int FROM family_members o WHERE o.family_id = f.id AND o.user_id <> $1) AS others,
       fm.role = 'owner' AND NOT EXISTS (
         SELECT 1 FROM family_members o WHERE o.family_id = f.id AND o.user_id <> $1 AND o.role = 'owner'
       ) AS needs_owner,
       heir.id AS heir_id, heir.username AS heir
     FROM family_members fm
     JOIN families f ON f.id = fm.family_id
     LEFT JOIN LATERAL (
       SELECT u.id, u.username FROM family_members o JOIN users u ON u.id = o.user_id
       WHERE o.family_id = f.id AND o.user_id <> $1 AND o.role = 'parent' AND NOT u.disabled
       ORDER BY o.created_at, u.id LIMIT 1
     ) heir ON TRUE
     WHERE fm.user_id = $1
     ORDER BY f.id`,
    [userId]
  );
  const alone = families.rows.filter((family) => family.others === 0);
  const orphaned = families.rows.filter((family) => family.others > 0 && family.needs_owner);
  const own = await db.query('SELECT 1 FROM people WHERE user_id = $1 AND family_id <> ALL($2::int[])', [
    userId,
    alone.map((family) => family.id),
  ]);
  return {
    families: alone.map(({ id, name, people }) => ({ id, name, people })),
    handedOver: orphaned.flatMap(({ id, name, heir_id, heir }) =>
      heir_id === null ? [] : [{ id, name, ownerId: heir_id, owner: heir! }]
    ),
    stuck: orphaned.filter((family) => family.heir_id === null).map(({ id, name }) => ({ id, name })),
    ownRecord: own.rows.length > 0,
  };
}

export interface StoredFiles {
  attachments: string[];
  avatars: string[];
}

/** Delete the account and what `planDeletion` lists. Delete the files it returns once the transaction is through. */
export async function deleteAccount(db: Queryable, userId: number): Promise<StoredFiles> {
  await requireOtherAdmin(db, userId, 'This is the only administrator. Make someone else an administrator first.');
  // Nobody may join or leave these families between the plan and the delete.
  await db.query(
    'SELECT 1 FROM families WHERE id IN (SELECT family_id FROM family_members WHERE user_id = $1) ORDER BY id FOR UPDATE',
    [userId]
  );
  const user = await db.query<{ avatar: string | null }>('SELECT avatar FROM users WHERE id = $1 FOR UPDATE', [userId]);
  if (user.rows.length === 0) throw new NotFoundError('User');

  const plan = await planDeletion(db, userId);
  if (plan.stuck.length > 0) {
    const names = plan.stuck.map((family) => family.name).join(', ');
    throw new BadRequestError(`${names} would have no owner. Make one of its members a parent, or remove them, first.`);
  }
  for (const { id, ownerId } of plan.handedOver) {
    await db.query("UPDATE family_members SET role = 'owner' WHERE family_id = $1 AND user_id = $2", [id, ownerId]);
  }

  const familyIds = plan.families.map((family) => family.id);
  const people = await db.query<{ id: number; avatar: string | null }>(
    'SELECT id, avatar FROM people WHERE family_id = ANY($1::int[]) OR user_id = $2',
    [familyIds, userId]
  );
  const files: StoredFiles = { attachments: [], avatars: [] };
  for (const person of people.rows) files.attachments.push(...(await attachmentFilesOf(db, { personId: person.id })));
  for (const { avatar } of [...people.rows, ...user.rows]) if (avatar) files.avatars.push(avatar);

  const personIds = people.rows.map((person) => person.id);
  const idsOf = async (table: 'visits' | 'illnesses') =>
    (await db.query<{ id: number }>(`SELECT id FROM ${table} WHERE person_id = ANY($1::int[])`, [personIds])).rows.map((row) => row.id);
  await deleteAuditHistory(db, 'visit', await idsOf('visits'));
  await deleteAuditHistory(db, 'illness', await idsOf('illnesses'));
  await deleteAuditHistory(db, 'person', personIds);

  await db.query('DELETE FROM people WHERE id = ANY($1::int[])', [personIds]);
  await db.query('DELETE FROM families WHERE id = ANY($1::int[])', [familyIds]);
  await revokeInvitesBy(db, userId);
  await db.query('DELETE FROM users WHERE id = $1', [userId]);
  return files;
}

export async function deleteStoredFiles({ attachments, avatars }: StoredFiles): Promise<void> {
  await Promise.all([deleteFiles('attachment', attachments), deleteFiles('avatar', avatars)]);
}
