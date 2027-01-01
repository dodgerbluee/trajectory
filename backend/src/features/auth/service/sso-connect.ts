/**
 * Connecting single sign-on to an account that was here first. Someone signs in at the provider, an account
 * has their username or email, and its password shows that it is theirs.
 *
 * What waits for the password is kept here and not in a link: a link could be sent to the account's owner,
 * whose password would then connect the sender's login. Only the browser that signed in can use it, once.
 */

import crypto from 'crypto';
import type { Request, Response } from 'express';
import type { OAuthUserRow } from '../../../db/oauth.js';
import { pool, query, transaction, type Queryable } from '../../../db/connection.js';
import { BadRequestError, ForbiddenError } from '../../../middleware/error-handler.js';
import { hashToken } from './auth.js';
import { readCookie } from './cookies.js';
import { issuerOf } from './oauth/addresses.js';
import { getProviderById } from './oauth/index.js';
import { connectionsOf, markUsed, saveConnection, type SsoIdentity } from './sso-connections.js';

const COOKIE = 'trajectory_connect';
const COOKIE_PATH = '/api/auth/oauth';
const MINUTES = 10;

/** Use with parameters $1 to $3 from `loginOf`. */
const SAME_LOGIN = 'provider_id IS NOT DISTINCT FROM $1::int AND issuer = $2 AND subject = $3';
const loginOf = ({ providerId, issuer, subject }: SsoIdentity) => [providerId, issuer, subject];

const expired = () => new BadRequestError('This has expired or was already used. Sign in with single sign-on again.');

const TURNED_OFF = 'This account is turned off. Ask your administrator to turn it on.';
const connectedAlready = (provider: string) =>
  `This account is already connected to someone else at ${provider}. Ask your administrator to disconnect it, then sign in with single sign-on again.`;
const NO_PASSWORD =
  'An account with this email or username already uses another sign-in. Ask your administrator to set a password for it, then try again.';

/**
 * Refuses an account whose password would not be enough. Other providers are no obstacle, but another login
 * at the same one is: only someone signed in can replace that, in Settings.
 */
export async function requireConnectable(user: OAuthUserRow, { providerId }: SsoIdentity, db: Queryable = pool): Promise<void> {
  if (user.disabled) throw new ForbiddenError(TURNED_OFF);
  if (!user.password_hash) throw new ForbiddenError(NO_PASSWORD);
  const taken = (await connectionsOf(user.id, db)).find((connection) => connection.providerId === providerId);
  if (taken) throw new ForbiddenError(connectedAlready(taken.displayName));
}

/** Remember the login in this browser until the account's password is entered. */
export async function offerConnection(req: Request, res: Response, userId: number, identity: SsoIdentity): Promise<void> {
  const token = crypto.randomBytes(32).toString('base64url');
  // The newest sign-in replaces an earlier one, so these cannot pile up
  await query(`DELETE FROM oauth_pending_connections WHERE expires_at <= NOW() OR (${SAME_LOGIN})`, loginOf(identity));
  await query(
    `INSERT INTO oauth_pending_connections (provider_id, issuer, subject, token_hash, user_id, expires_at)
     VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '${MINUTES} minutes')`,
    [...loginOf(identity), hashToken(token), userId]
  );
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure: req.secure,
    sameSite: 'strict',
    path: COOKIE_PATH,
    maxAge: MINUTES * 60 * 1000,
  });
}

interface Pending {
  identity: SsoIdentity;
  user: OAuthUserRow;
  providerName: string;
}

interface PendingRow extends OAuthUserRow {
  pending_provider: number | null;
  pending_issuer: string;
  pending_subject: string;
}

async function find(req: Request, db: Queryable = pool): Promise<Pending | null> {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const { rows } = await db.query<PendingRow>(
    `SELECT u.*, c.provider_id AS pending_provider, c.issuer AS pending_issuer, c.subject AS pending_subject
     FROM oauth_pending_connections c JOIN users u ON u.id = c.user_id
     WHERE c.token_hash = $1 AND c.expires_at > NOW()`,
    [hashToken(token)]
  );
  if (rows.length === 0) return null;
  const { pending_provider, pending_issuer, pending_subject, ...user } = rows[0];
  // The provider may have been turned off or moved meanwhile. When it is removed, this row goes with it.
  const provider = getProviderById(pending_provider);
  if (!provider || issuerOf(provider.issuerUrl) !== pending_issuer) return null;
  return {
    identity: { providerId: pending_provider, issuer: pending_issuer, subject: pending_subject },
    user,
    providerName: provider.displayName,
  };
}

/** What waits in this browser. Throws when that is over. */
export async function pendingConnection(req: Request, res: Response): Promise<Pending> {
  const pending = await find(req);
  if (pending) return pending;
  forgetCookie(res);
  throw expired();
}

/** Connects the two, once. `passwordHash` is what the password was checked against. */
export async function finishConnection(req: Request, res: Response, passwordHash: string): Promise<void> {
  const connected = await transaction(async (db) => {
    const asked = await find(req, db);
    if (!asked) throw expired();
    // Waits for a new password, a disable or a removal of the provider under way, in the order those lock
    await db.query('SELECT 1 FROM users WHERE id = $1 FOR UPDATE', [asked.user.id]);
    await db.query('SELECT 1 FROM oauth_providers WHERE id = $1 FOR KEY SHARE', [asked.identity.providerId]);
    // Looks at everything again: it may have changed while the password was checked, or have been used
    const pending = await find(req, db);
    if (!pending || pending.user.password_hash !== passwordHash) throw expired();
    const { user, identity } = pending;
    await requireConnectable(user, identity, db);
    await saveConnection(db, user.id, identity);
    await db.query(`DELETE FROM oauth_pending_connections WHERE (${SAME_LOGIN}) OR user_id = $4`, [...loginOf(identity), user.id]);
    return identity;
  });
  await markUsed(connected);
  forgetCookie(res);
}

export async function cancelConnection(req: Request, res: Response): Promise<void> {
  const token = readCookie(req, COOKIE);
  if (token) await query('DELETE FROM oauth_pending_connections WHERE token_hash = $1', [hashToken(token)]);
  forgetCookie(res);
}

const forgetCookie = (res: Response): void => {
  res.clearCookie(COOKIE, { path: COOKIE_PATH });
};
