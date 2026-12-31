/** Checks an account's password and locks the account after too many failures in a row. */

import { query } from '../../../db/connection.js';
import { hashPassword, isOldHash, verifyPassword } from './auth.js';

const MAX_FAILED_LOGINS = 10;
const LOCK_MINUTES = 15;

/** Takes as long for an unknown account as for a wrong password. A locked account accepts nothing. */
export async function acceptsPassword(
  user: { id: number; password_hash: string | null } | null | undefined,
  password: string
): Promise<boolean> {
  const correct = await verifyPassword(password, user?.password_hash);
  if (!user) return false;
  const { rows } = await query<{ locked: boolean }>(
    'SELECT COALESCE(locked_until > NOW(), FALSE) AS locked FROM users WHERE id = $1',
    [user.id]
  );
  if (rows[0]?.locked !== false) return false;
  if (!correct) await countFailure(user.id);
  else if (isOldHash(user.password_hash!)) await replaceHash(user.id, user.password_hash!, password);
  return correct;
}

/** Leaves it alone if the password was changed meanwhile. */
async function replaceHash(userId: number, old: string, password: string): Promise<void> {
  await query('UPDATE users SET password_hash = $1 WHERE id = $2 AND password_hash = $3', [
    await hashPassword(password),
    userId,
    old,
  ]);
}

/** A lock that has run out starts the count again. */
async function countFailure(userId: number): Promise<void> {
  await query(
    `UPDATE users SET
       failed_login_attempts = CASE WHEN locked_until IS NULL THEN failed_login_attempts + 1 ELSE 1 END,
       locked_until = CASE
         WHEN locked_until IS NULL AND failed_login_attempts + 1 >= ${MAX_FAILED_LOGINS}
         THEN NOW() + INTERVAL '${LOCK_MINUTES} minutes'
       END
     WHERE id = $1`,
    [userId]
  );
}
