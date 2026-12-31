/** Joining and leaving a family. Pass the transaction, because each of these is several writes. */

import type { Queryable } from '../../../db/connection.js';
import { hashToken } from '../../auth/service/auth.js';

export interface JoinedFamily {
  family_id: number;
  family_name: string;
  role: string;
  /** They were a member before, so the invite changed nothing. */
  already_member: boolean;
}

/**
 * For an invite `i`. It stops working once whoever made it could no longer make one, so that nobody
 * gets back in with an invite they kept.
 */
export const INVITE_WORKS = `i.used_at IS NULL AND i.expires_at > NOW() AND (i.created_by IS NULL OR EXISTS (
  SELECT 1 FROM family_members maker JOIN users u ON u.id = maker.user_id
  WHERE maker.family_id = i.family_id AND maker.user_id = i.created_by
    AND maker.role IN ('owner', 'parent') AND NOT u.disabled))`;

/** Use an invite up and add the user. Null if it is unknown, used or expired. */
export async function joinWithInvite(db: Queryable, userId: number, token: string): Promise<JoinedFamily | null> {
  // Claiming and checking in one statement lets only one person use an invite.
  const claimed = await db.query<{ family_id: number; role: string; family_name: string | null }>(
    `UPDATE family_invites i SET used_at = NOW()
     FROM families f
     WHERE f.id = i.family_id AND i.token_hash = $1 AND ${INVITE_WORKS}
     RETURNING i.family_id, i.role, f.name AS family_name`,
    [hashToken(token.trim())]
  );
  const invite = claimed.rows[0];
  if (!invite) return null;

  const added = await db.query(
    `INSERT INTO family_members (family_id, user_id, role) VALUES ($1, $2, $3)
     ON CONFLICT (family_id, user_id) DO NOTHING`,
    [invite.family_id, userId, invite.role]
  );
  await db.query('UPDATE users SET onboarding_completed = true WHERE id = $1', [userId]);
  return { ...invite, family_name: invite.family_name ?? 'Family', already_member: added.rowCount === 0 };
}

/** Delete the invites someone made but nobody used, for one family or all, so they cannot let themselves back in. */
export async function revokeInvitesBy(db: Queryable, userId: number, familyId?: number): Promise<void> {
  await db.query('DELETE FROM family_invites WHERE created_by = $1 AND used_at IS NULL AND ($2::int IS NULL OR family_id = $2)', [
    userId,
    familyId ?? null,
  ]);
}

/** Remove a member. False if they were not one. Their own record leaves with them. */
export async function removeMember(db: Queryable, familyId: number, userId: number): Promise<boolean> {
  const removed = await db.query('DELETE FROM family_members WHERE family_id = $1 AND user_id = $2', [familyId, userId]);
  if (removed.rowCount === 0) return false;
  await revokeInvitesBy(db, userId, familyId);

  const own = await db.query<{ id: number }>('SELECT id FROM people WHERE family_id = $1 AND user_id = $2', [
    familyId,
    userId,
  ]);
  if (own.rows.length > 0) {
    // Only they can change or delete this record, so it must stay in a family they can open.
    const home = await db.query<{ family_id: number }>(
      "SELECT family_id FROM family_members WHERE user_id = $1 AND role = 'owner' ORDER BY family_id LIMIT 1",
      [userId]
    );
    let homeId = home.rows[0]?.family_id;
    if (homeId === undefined) {
      const created = await db.query<{ id: number }>("INSERT INTO families (name) VALUES ('My Family') RETURNING id");
      homeId = created.rows[0].id;
      await db.query("INSERT INTO family_members (family_id, user_id, role) VALUES ($1, $2, 'owner')", [homeId, userId]);
    }
    await db.query('UPDATE people SET family_id = $1 WHERE id = $2', [homeId, own.rows[0].id]);
  }
  return true;
}
