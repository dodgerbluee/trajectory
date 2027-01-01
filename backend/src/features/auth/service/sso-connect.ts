/**
 * Connecting single sign-on to an account that was here first. Someone signs in at the provider, an account
 * has their username or email, and its password shows that it is theirs.
 *
 * What waits for the password is kept here and not in a link: a link could be sent to the account's owner,
 * whose password would then connect the sender's login. Only the browser that signed in can use it, once.
 */

import crypto from 'crypto';
import type { Request, Response } from 'express';
import { linkOAuthToUser, getUserByOAuthId, type OAuthIdentity, type OAuthUserRow } from '../../../db/oauth.js';
import { query, transaction, type Queryable } from '../../../db/connection.js';
import { BadRequestError, ForbiddenError } from '../../../middleware/error-handler.js';
import { hashToken } from './auth.js';
import { readCookie } from './cookies.js';
import { issuerOf } from './oauth/addresses.js';
import { getProvider, isIssuerSetUp } from './oauth/index.js';

const COOKIE = 'trajectory_connect';
const COOKIE_PATH = '/api/auth/oauth';
const MINUTES = 10;

const expired = () => new BadRequestError('This has expired or was already used. Sign in with single sign-on again.');

const TURNED_OFF = 'This account is turned off. Ask your administrator to turn it on.';
const HAS_ANOTHER =
  'This account already uses another single sign-on login. To use this one, sign in with the password and disconnect the old one in Settings, under Account, or ask your administrator to disconnect it. Then sign in with single sign-on again.';
const NO_PASSWORD =
  'An account with this email or username already uses another sign-in. Ask your administrator to set a password for it, then try again.';

/**
 * Refuses an account whose password would not be enough. A login at a server that is no longer set up here
 * does not count: nobody can sign in with it, so there is nothing to replace.
 */
export async function requireConnectable(user: OAuthUserRow): Promise<void> {
  if (user.disabled) throw new ForbiddenError(TURNED_OFF);
  if (!user.password_hash) throw new ForbiddenError(NO_PASSWORD);
  if (user.oauth_provider_id === null) return;
  const inUse =
    user.oauth_issuer === null ? getProvider(user.oauth_provider ?? '') !== null : await isIssuerSetUp(user.oauth_issuer);
  if (inUse) throw new ForbiddenError(HAS_ANOTHER);
}

/** Remember the login in this browser until the account's password is entered. */
export async function offerConnection(req: Request, res: Response, userId: number, identity: OAuthIdentity): Promise<void> {
  const token = crypto.randomBytes(32).toString('base64url');
  // The newest sign-in replaces an earlier one, so these cannot pile up
  await query('DELETE FROM oauth_pending_connections WHERE expires_at <= NOW() OR (issuer = $1 AND subject = $2)', [
    identity.issuer,
    identity.subject,
  ]);
  await query(
    `INSERT INTO oauth_pending_connections (token_hash, user_id, provider_name, issuer, subject, expires_at)
     VALUES ($1, $2, $3, $4, $5, NOW() + INTERVAL '${MINUTES} minutes')`,
    [hashToken(token), userId, identity.provider, identity.issuer, identity.subject]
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
  identity: OAuthIdentity;
  user: OAuthUserRow;
  providerName: string;
}

interface PendingRow extends OAuthUserRow {
  pending_provider: string;
  pending_issuer: string;
  pending_subject: string;
}

async function find(req: Request, db?: Queryable): Promise<Pending | null> {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const run = db ? db.query.bind(db) : query;
  const { rows } = await run<PendingRow>(
    `SELECT u.*, c.provider_name AS pending_provider, c.issuer AS pending_issuer, c.subject AS pending_subject
     FROM oauth_pending_connections c JOIN users u ON u.id = c.user_id
     WHERE c.token_hash = $1 AND c.expires_at > NOW() ${db ? 'FOR UPDATE' : ''}`,
    [hashToken(token)]
  );
  if (rows.length === 0) return null;
  const { pending_provider, pending_issuer, pending_subject, ...user } = rows[0];
  // The provider may have been removed, turned off or moved meanwhile
  const provider = getProvider(pending_provider);
  if (!provider || issuerOf(provider.issuerUrl) !== pending_issuer) return null;
  return {
    identity: { provider: pending_provider, issuer: pending_issuer, subject: pending_subject },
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
  await transaction(async (db) => {
    // Looks at everything again: it may have changed while the password was checked. The row lock makes it work once.
    const pending = await find(req, db);
    if (!pending) throw expired();
    const { user, identity } = pending;
    await requireConnectable(user);
    await db.query('DELETE FROM oauth_pending_connections WHERE user_id = $1 OR (issuer = $2 AND subject = $3)', [
      user.id,
      identity.issuer,
      identity.subject,
    ]);
    if (await getUserByOAuthId(identity, db)) throw new ForbiddenError('That single sign-on login already belongs to another account here.');
    if (!(await linkOAuthToUser(db, user.id, identity, passwordHash))) throw expired();
  });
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
