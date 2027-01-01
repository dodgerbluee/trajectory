/**
 * Proof that the person asking is the owner of the account, and not someone who got hold of an
 * access token. That is the current password or, without one, a new sign-in at the SSO provider.
 */

import type { Request, Response } from 'express';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { getUserById, type OAuthUserRow } from '../../../db/oauth.js';
import type { AuthRequest } from '../../../middleware/auth.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../../middleware/error-handler.js';
import { validateRequired } from '../../../middleware/validation.js';
import { checkPassword } from './account-lock.js';
import { accessSecret } from './auth.js';
import { readCookie } from './cookies.js';
import { getUserByIdentity, type SsoIdentity } from './sso-connections.js';

const COOKIE = 'trajectory_confirmed';
const COOKIE_PATH = '/api';
const AUDIENCE = 'trajectory-confirmed';
const MINUTES = 5;

/** Tells the rate limit that this request was a guess, not just a form with a mistake. */
export const WRONG_PASSWORD = 'wrongPassword';

async function ownAccount(req: AuthRequest): Promise<OAuthUserRow> {
  const user = await getUserById(req.userId!);
  if (!user) throw new NotFoundError('User');
  return user;
}

/**
 * Returns the hash it was checked against. Wrong ones count towards the account's lock, but the lock
 * does not apply: they are signed in already, and have a limit of their own.
 */
export async function requireCurrentPassword(req: AuthRequest): Promise<string> {
  const password = validateRequired(req.body.currentPassword, 'currentPassword');
  const hash = await checkPassword(await ownAccount(req), password, { ignoreLock: true });
  if (hash !== null) return hash;
  req.res!.locals[WRONG_PASSWORD] = true;
  throw new ValidationError('Current password is incorrect', 'currentPassword');
}

/**
 * For an administrator about to give someone lasting access: a stolen session must not be enough.
 * One without a password has nothing to confirm with and is refused.
 */
export async function requireAdminPassword(req: AuthRequest): Promise<void> {
  if ((await ownAccount(req)).password_hash === null) {
    throw new ForbiddenError(
      'You have no password to confirm this with. Another administrator can set one for you, or run the reset-password command on the server.'
    );
  }
  await requireCurrentPassword(req);
}

/** The current password, or a sign-in at the provider in the last few minutes for an account without one. */
export async function requireOwner(req: AuthRequest): Promise<void> {
  const user = await ownAccount(req);
  if (user.password_hash !== null) await requireCurrentPassword(req);
  else if (!(await hasConfirmed(req, user.id))) {
    throw new ValidationError('Sign in again with single sign-on first.', 'confirmation');
  }
}

interface Confirmation extends SsoIdentity {
  userId: number;
  sessionId: number;
}

/** Remember, in this browser only, that the owner has just signed in again. */
export function rememberConfirmation(req: Request, res: Response, confirmation: Confirmation): void {
  res.cookie(COOKIE, jwt.sign(confirmation, accessSecret(), { expiresIn: `${MINUTES}m`, audience: AUDIENCE }), {
    httpOnly: true,
    secure: req.secure,
    sameSite: 'strict',
    path: COOKIE_PATH,
    maxAge: MINUTES * 60 * 1000,
  });
}

/** Only for the session that asked, and only while the account is still connected to that login. */
async function hasConfirmed(req: AuthRequest, userId: number): Promise<boolean> {
  let found: Confirmation;
  try {
    found = jwt.verify(readCookie(req, COOKIE) ?? '', accessSecret(), { audience: AUDIENCE }) as Confirmation & JwtPayload;
  } catch {
    return false;
  }
  if (found.userId !== userId || found.sessionId !== req.sessionId) return false;
  return (await getUserByIdentity(found))?.id === userId;
}

export const forgetConfirmation = (res: Response): void => {
  res.clearCookie(COOKIE, { path: COOKIE_PATH });
};
