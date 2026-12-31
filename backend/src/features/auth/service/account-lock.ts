/** Checks an account's password and locks the account after too many failures in a row. */

import { query } from '../../../db/connection.js';
import { hashPassword, isCertainMatch, isOldHash, verifyPassword } from './auth.js';

const MAX_FAILED_LOGINS = 10;
const LOCK_MINUTES = 15;

interface PasswordCheck {
  /** The hash the account has now, or null when the password is not accepted. */
  hash: string | null;
  locked: boolean;
}

/** Takes as long for an unknown account as for a wrong password. A locked account accepts nothing. */
export async function checkPassword(
  user: { id: number; password_hash: string | null } | null | undefined,
  password: string
): Promise<PasswordCheck> {
  const correct = await verifyPassword(password, user?.password_hash);
  if (!user) return { hash: null, locked: false };
  const { rows } = await query<{ locked: boolean }>(
    'SELECT COALESCE(locked_until > NOW(), FALSE) AS locked FROM users WHERE id = $1',
    [user.id]
  );
  if (rows[0]?.locked !== false) return { hash: null, locked: true };
  if (!correct) {
    await countFailure(user.id);
    return { hash: null, locked: false };
  }
  await query('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = $1 AND failed_login_attempts > 0', [
    user.id,
  ]);
  const hash = user.password_hash!;
  return { hash: isOldHash(hash) && isCertainMatch(password) ? await replaceHash(user.id, hash, password) : hash, locked: false };
}

/** Leaves it alone if the password was changed meanwhile, or while the server is too busy. */
async function replaceHash(userId: number, old: string, password: string): Promise<string> {
  let hash: string;
  try {
    hash = await hashPassword(password);
  } catch {
    return old;
  }
  const replaced = await query('UPDATE users SET password_hash = $1 WHERE id = $2 AND password_hash = $3', [hash, userId, old]);
  if (replaced.rowCount) return hash;
  // Another sign-in at the same moment may have replaced it with a hash of the same password
  const { rows } = await query<{ password_hash: string | null }>('SELECT password_hash FROM users WHERE id = $1', [userId]);
  const current = rows[0]?.password_hash;
  return current && (await verifyPassword(password, current)) ? current : old;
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
