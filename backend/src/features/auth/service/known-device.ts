/**
 * Marks a browser that signed in to an account with its password before. The lock on the account does
 * not apply there, so that someone guessing elsewhere cannot keep its owner out.
 */

import crypto from 'crypto';
import type { Request, Response } from 'express';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { BoundedStore } from '../../../middleware/rate-limit-store.js';
import { checkPassword } from './account-lock.js';
import { accessSecret } from './auth.js';
import { readCookie } from './cookies.js';

const AUDIENCE = 'trajectory-device';
const DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Wrong passwords from one device before the lock applies to it too. */
const MAX_FAILURES = 5;
const failures = new BoundedStore(MAX_FAILURES, 15 * 60 * 1000);

/** One for each account, because a family may share a browser. */
const cookieName = (userId: number): string => `trajectory_device_${userId}`;

interface DeviceMark {
  userId: number;
}

/** Signing with the stored hash as well makes every mark worthless once the password changes. */
const markKey = (passwordHash: string): string => JSON.stringify([accessSecret(), passwordHash]);

export function rememberDevice(req: Request, res: Response, userId: number, passwordHash: string): void {
  const mark: DeviceMark = { userId };
  const token = jwt.sign(mark, markKey(passwordHash), { audience: AUDIENCE, expiresIn: `${DAYS}d`, jwtid: crypto.randomUUID() });
  res.cookie(cookieName(userId), token, {
    httpOnly: true,
    secure: req.secure,
    sameSite: 'strict',
    path: '/api/auth',
    maxAge: DAYS * DAY_MS,
  });
}

/** The id of the mark this browser has for the account, if it still counts. */
function knownDevice(req: Request, user: { id: number; password_hash: string | null }): string | null {
  if (user.password_hash === null) return null;
  try {
    const mark = jwt.verify(readCookie(req, cookieName(user.id)) ?? '', markKey(user.password_hash), {
      audience: AUDIENCE,
    }) as DeviceMark & JwtPayload;
    return mark.userId === user.id ? (mark.jti ?? null) : null;
  } catch {
    return null;
  }
}

/** For signing in. Returns the account's hash, or null when the password is not accepted. */
export async function checkSignIn(
  req: Request,
  user: { id: number; password_hash: string | null } | null | undefined,
  password: string
): Promise<string | null> {
  const device = user ? knownDevice(req, user) : null;
  // Counted before the check, so that many guesses at once do not all get through
  const ignoreLock = device !== null && failures.increment(device).totalHits <= MAX_FAILURES;
  const hash = await checkPassword(user, password, { ignoreLock });
  if (hash !== null && device !== null) failures.resetKey(device);
  return hash;
}
