/**
 * Sign-in sessions. A session is one refresh token, stored hashed, that is
 * replaced each time it is used.
 */

import type { Request } from 'express';
import { query, type Queryable } from '../../../db/connection.js';
import { generateAccessToken, generateRefreshToken, hashToken } from './auth.js';

const LIFETIME = "INTERVAL '7 days'";

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}

function issueTokens(userId: number, email: string | null): Tokens {
  return {
    accessToken: generateAccessToken(userId, email ?? ''),
    refreshToken: generateRefreshToken(userId, email ?? ''),
  };
}

export async function createSession(
  user: { id: number; email: string | null },
  req: Request
): Promise<Tokens> {
  const tokens = issueTokens(user.id, user.email);
  await query('DELETE FROM user_sessions WHERE user_id = $1 AND expires_at <= NOW()', [user.id]);
  await query(
    `INSERT INTO user_sessions (user_id, token_hash, expires_at, user_agent, ip_address)
     VALUES ($1, $2, NOW() + ${LIFETIME}, $3, $4)`,
    [user.id, hashToken(tokens.refreshToken), req.get('user-agent') ?? null, req.ip]
  );
  return tokens;
}

/** Swap a refresh token for new tokens, or return null if it is unknown, expired or already used. */
export async function rotateSession(refreshToken: string): Promise<Tokens | null> {
  const session = await query<{ id: number; user_id: number; email: string | null }>(
    `SELECT s.id, s.user_id, u.email
     FROM user_sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1 AND s.expires_at > NOW()`,
    [hashToken(refreshToken)]
  );
  const row = session.rows[0];
  if (!row) return null;

  const tokens = issueTokens(row.user_id, row.email);
  const updated = await query(
    `UPDATE user_sessions
     SET token_hash = $1, expires_at = NOW() + ${LIFETIME}, last_used_at = NOW()
     WHERE id = $2 AND token_hash = $3`,
    [hashToken(tokens.refreshToken), row.id, hashToken(refreshToken)]
  );
  return updated.rowCount ? tokens : null;
}

export async function endSession(refreshToken: string): Promise<void> {
  await query('DELETE FROM user_sessions WHERE token_hash = $1', [hashToken(refreshToken)]);
}

/** End a user's sessions, optionally keeping the one that `exceptRefreshToken` belongs to. */
export async function endUserSessions(
  db: Queryable,
  userId: number,
  exceptRefreshToken?: string
): Promise<void> {
  await db.query('DELETE FROM user_sessions WHERE user_id = $1 AND token_hash <> $2', [
    userId,
    exceptRefreshToken ? hashToken(exceptRefreshToken) : '',
  ]);
}
