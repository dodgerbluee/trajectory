/** Checks an account's password and locks the account after too many failures in a short time. */

import { query } from '../../../db/connection.js';
import { hashPassword, isCertainMatch, isOldHash, verifyPassword } from './auth.js';

const MAX_FAILED_LOGINS = 10;
const LOCK_MINUTES = 15;

/**
 * The hash the account has now, or null when the password is not accepted. Takes as long for an unknown
 * account as for a wrong password. A locked account accepts nothing, except with `ignoreLock`.
 */
export async function checkPassword(
  user: { id: number; password_hash: string | null } | null | undefined,
  password: string,
  { ignoreLock }: { ignoreLock: boolean }
): Promise<string | null> {
  const correct = await verifyPassword(password, user?.password_hash);
  if (!user) return null;
  if (!correct) {
    await countFailure(user.id);
    return null;
  }
  // A lock stays for everyone else, or each sign-in would give someone who is guessing ten more tries
  const { rows } = await query<{ locked: boolean }>(
    'SELECT COALESCE(locked_until > NOW(), FALSE) AS locked FROM users WHERE id = $1',
    [user.id]
  );
  if (rows[0]?.locked !== false && !ignoreLock) return null;
  await query(
    `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, login_failures_since = NULL
     WHERE id = $1 AND failed_login_attempts > 0 AND (locked_until IS NULL OR locked_until <= NOW())`,
    [user.id]
  );
  const hash = user.password_hash!;
  return isOldHash(hash) && isCertainMatch(password) ? replaceHash(user.id, hash, password) : hash;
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

/**
 * Failures count for as long as a lock lasts, from the first one. After that, or after a lock, the
 * count starts again. Nothing is counted during a lock, so that it always ends on time.
 */
async function countFailure(userId: number): Promise<void> {
  const counting = `(locked_until IS NULL AND COALESCE(login_failures_since, NOW()) > NOW() - INTERVAL '${LOCK_MINUTES} minutes')`;
  await query(
    `UPDATE users SET
       failed_login_attempts = CASE WHEN ${counting} THEN failed_login_attempts + 1 ELSE 1 END,
       login_failures_since = CASE WHEN ${counting} THEN COALESCE(login_failures_since, NOW()) ELSE NOW() END,
       locked_until = CASE
         WHEN ${counting} AND failed_login_attempts + 1 >= ${MAX_FAILED_LOGINS}
         THEN NOW() + INTERVAL '${LOCK_MINUTES} minutes'
       END
     WHERE id = $1 AND (locked_until IS NULL OR locked_until <= NOW())`,
    [userId]
  );
}
