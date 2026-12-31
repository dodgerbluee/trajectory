import crypto from 'crypto';
import { transaction } from '../../../db/connection.js';
import { hashPassword } from './auth.js';
import { endUserSessions } from './sessions.js';

/** The way back in when nobody can sign in: a random password, for whoever can run commands on the server. */
export async function resetPassword(username: string): Promise<{ password: string; disabled: boolean; admin: boolean }> {
  const password = crypto.randomBytes(12).toString('base64url');
  const passwordHash = await hashPassword(password);
  return transaction(async (db) => {
    const updated = await db.query<{ id: number; disabled: boolean; is_instance_admin: boolean }>(
      `UPDATE users SET password_hash = $1, failed_login_attempts = 0, locked_until = NULL
       WHERE LOWER(username) = LOWER($2) RETURNING id, disabled, is_instance_admin`,
      [passwordHash, username]
    );
    const user = updated.rows[0];
    if (!user) throw new Error(`There is no account called ${username}.`);
    await endUserSessions(db, user.id);
    return { password, disabled: user.disabled, admin: user.is_instance_admin };
  });
}
