/**
 * Proof that the person asking is the owner of the account, and not someone who got hold of an
 * access token. That is the current password or, without one, a new sign-in at the SSO provider.
 */

import type { Request, Response } from 'express';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { getUserById, type OAuthUserRow } from '../../../db/oauth.js';
import type { AuthRequest } from '../../../middleware/auth.js';
import { NotFoundError, ValidationError } from '../../../middleware/error-handler.js';
import { validateRequired } from '../../../middleware/validation.js';
import { checkPassword } from './account-lock.js';
import { accessSecret } from './auth.js';

const COOKIE = 'trajectory_confirmed';
const COOKIE_PATH = '/api';
const AUDIENCE = 'trajectory-confirmed';
const MINUTES = 5;

/** Tells the rate limit that this request was a guess, not just a form with a mistake. */
export const WRONG_PASSWORD = 'wrongPassword';

export function readCookie(req: Request, name: string): string | null {
  const pair = (req.headers.cookie ?? '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return pair ? pair.slice(name.length + 1) : null;
}

async function ownAccount(req: AuthRequest): Promise<OAuthUserRow> {
  const user = await getUserById(req.userId!);
  if (!user) throw new NotFoundError('User');
  return user;
}

/** Returns the hash it was checked against. Wrong ones count towards the account's lock. */
export async function requireCurrentPassword(req: AuthRequest): Promise<string> {
  const password = validateRequired(req.body.currentPassword, 'currentPassword');
  const { hash, locked } = await checkPassword(await ownAccount(req), password);
  if (hash !== null) return hash;
  req.res!.locals[WRONG_PASSWORD] = true;
  throw new ValidationError(
    locked ? 'Too many wrong passwords. Try again in 15 minutes.' : 'Current password is incorrect',
    'currentPassword'
  );
}

/** The current password, or a sign-in at the provider in the last few minutes for an account without one. */
export async function requireOwner(req: AuthRequest): Promise<void> {
  const user = await ownAccount(req);
  if (user.password_hash !== null) await requireCurrentPassword(req);
  else if (!hasConfirmed(req, user)) {
    throw new ValidationError('Sign in again with single sign-on first.', 'confirmation');
  }
}

interface Confirmation {
  userId: number;
  sessionId: number;
  issuer: string;
  subject: string;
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

/** Only for the session that asked, and only while the account still belongs to that login. */
function hasConfirmed(req: AuthRequest, user: OAuthUserRow): boolean {
  let found: Confirmation;
  try {
    found = jwt.verify(readCookie(req, COOKIE) ?? '', accessSecret(), { audience: AUDIENCE }) as Confirmation & JwtPayload;
  } catch {
    return false;
  }
  return (
    found.userId === user.id &&
    found.sessionId === req.sessionId &&
    found.issuer === user.oauth_issuer &&
    found.subject === user.oauth_provider_id
  );
}

export const forgetConfirmation = (res: Response): void => {
  res.clearCookie(COOKIE, { path: COOKIE_PATH });
};
