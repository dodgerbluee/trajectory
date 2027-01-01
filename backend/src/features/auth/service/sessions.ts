/**
 * Sign-in sessions. A session is one refresh token, stored hashed, that is
 * replaced each time it is used. It ends after 12 hours without use, and 7 days after signing in
 * however much it is used.
 */

import type { Request } from 'express';
import { query, type Queryable } from '../../../db/connection.js';
import { UnauthorizedError } from '../../../middleware/error-handler.js';
import { generateAccessToken, generateRefreshToken, hashToken } from './auth.js';
import type { SsoIdentity } from './sso-connections.js';

const IDLE = "INTERVAL '12 hours'";
/** In hours, because a day can be longer when the clock changes. */
const LONGEST = "INTERVAL '168 hours'";

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

/** What someone signed in with. */
export type SignInProof = { passwordHash: string } | SsoIdentity;

/**
 * Refused when the account was disabled, got another password or lost that SSO connection since `proof`
 * was checked. Locking both makes it wait for such a change, which then ends all sessions or none.
 */
export async function createSession(
  user: { id: number; email: string | null },
  req: Request,
  proof: SignInProof
): Promise<Tokens> {
  const email = user.email ?? '';
  const refreshToken = generateRefreshToken(user.id, email);
  await query('DELETE FROM user_sessions WHERE user_id = $1 AND expires_at <= NOW()', [user.id]);
  const session = await query<{ id: number }>(
    `WITH owner AS (
       SELECT u.id FROM users u ${
         'passwordHash' in proof
           ? 'WHERE u.password_hash = $5'
           : `JOIN sso_connections c ON c.user_id = u.id
              WHERE c.provider_id IS NOT DISTINCT FROM $5::int AND c.issuer = $6 AND c.subject = $7`
       } AND u.id = $1 AND NOT u.disabled
       FOR SHARE
     )
     INSERT INTO user_sessions (user_id, token_hash, expires_at, user_agent, ip_address)
     SELECT id, $2, NOW() + ${IDLE}, $3, $4 FROM owner RETURNING id`,
    [
      user.id,
      hashToken(refreshToken),
      req.get('user-agent') ?? null,
      req.ip,
      ...('passwordHash' in proof ? [proof.passwordHash] : [proof.providerId, proof.issuer, proof.subject]),
    ]
  );
  if (session.rows.length === 0) throw new UnauthorizedError('This account changed while you signed in. Please try again.');
  return { accessToken: generateAccessToken(user.id, email, session.rows[0].id), refreshToken };
}

/** Swap a refresh token for new tokens, or return null if it is unknown, expired or already used. */
export async function rotateSession(refreshToken: string): Promise<(Tokens & { userId: number }) | null> {
  const session = await query<{ id: number; user_id: number; email: string | null }>(
    `SELECT s.id, s.user_id, u.email
     FROM user_sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW() AND NOT u.disabled`,
    [hashToken(refreshToken)]
  );
  const row = session.rows[0];
  if (!row) return null;

  const next = generateRefreshToken(row.user_id, row.email ?? '');
  const updated = await query(
    `UPDATE user_sessions
     SET token_hash = $1, expires_at = LEAST(created_at + ${LONGEST}, NOW() + ${IDLE}), last_used_at = NOW()
     WHERE id = $2 AND token_hash = $3`,
    [hashToken(next), row.id, hashToken(refreshToken)]
  );
  if (!updated.rowCount) return null;
  return { accessToken: generateAccessToken(row.user_id, row.email ?? '', row.id), refreshToken: next, userId: row.user_id };
}

/** The username, or null when the account may no longer be used or the session was ended since the token was made. */
export async function activeUser(userId: number, sessionId: number | undefined): Promise<string | null> {
  const result = await query<{ username: string }>(
    `SELECT u.username FROM users u WHERE u.id = $1 AND NOT u.disabled AND ($2::int IS NULL OR EXISTS (
       SELECT 1 FROM user_sessions s WHERE s.id = $2 AND s.user_id = u.id AND s.expires_at > NOW()))`,
    [userId, sessionId ?? null]
  );
  return result.rows[0]?.username ?? null;
}

/** When the session runs out if it is not used again. */
export async function sessionExpiry(sessionId: number | undefined): Promise<Date | null> {
  if (sessionId === undefined) return null;
  const result = await query<{ expires_at: Date }>('SELECT expires_at FROM user_sessions WHERE id = $1', [sessionId]);
  return result.rows[0]?.expires_at ?? null;
}

export async function endSession(refreshToken: string): Promise<void> {
  await query('DELETE FROM user_sessions WHERE token_hash = $1', [hashToken(refreshToken)]);
}

/** End a user's sessions and any connecting of SSO under way, optionally keeping the session that a refresh token or an id belongs to. */
export async function endUserSessions(db: Queryable, userId: number, except?: string | number): Promise<void> {
  await db.query('DELETE FROM oauth_states WHERE link_user_id = $1', [userId]);
  await db.query('DELETE FROM oauth_pending_connections WHERE user_id = $1', [userId]);
  await db.query('DELETE FROM user_sessions WHERE user_id = $1 AND token_hash <> $2 AND id <> $3', [
    userId,
    typeof except === 'string' ? hashToken(except) : '',
    typeof except === 'number' ? except : 0,
  ]);
}
