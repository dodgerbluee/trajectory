/**
 * Authentication utilities
 * Password hashing, JWT token generation and verification
 */

import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { JwtPayload } from 'jsonwebtoken';
import crypto from 'crypto';
import { loadSecrets } from './secrets.js';

let secrets: { access: string; refresh: string } | null = null;

function getSecrets() {
  return (secrets ??= loadSecrets(process.env));
}

const BCRYPT_ROUNDS = 12;

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

// Compared against when there is no password to check, so that an unknown username
// takes as long to reject as a wrong password.
const NO_PASSWORD_HASH = bcrypt.hashSync(crypto.randomUUID(), BCRYPT_ROUNDS);

export async function verifyPassword(password: string, hash: string | null | undefined): Promise<boolean> {
  const matches = await bcrypt.compare(password, hash ?? NO_PASSWORD_HASH);
  return matches && hash != null;
}

/** `sessionId` ties the token to its session, so that it stops working when the session ends. */
export function generateAccessToken(userId: number, email: string, sessionId?: number): string {
  return jwt.sign(
    { userId, email, type: 'access', sid: sessionId },
    getSecrets().access,
    { expiresIn: '15m' }
  );
}

export function generateRefreshToken(userId: number, email: string): string {
  return jwt.sign(
    { userId, email, type: 'refresh' },
    getSecrets().refresh,
    // The id keeps two tokens made in the same second apart.
    { expiresIn: '7d', jwtid: crypto.randomUUID() }
  );
}

export interface VerifiedToken {
  userId: number;
  email: string;
  type: string;
  /** Missing on refresh tokens, and on access tokens from before 0.3.0. */
  sessionId?: number;
}

export function verifyToken(token: string, isRefresh = false): VerifiedToken {
  const secret = isRefresh ? getSecrets().refresh : getSecrets().access;
  const decoded = jwt.verify(token, secret);
  if (typeof decoded === 'string') {
    throw new Error('Invalid token payload');
  }
  const payload = decoded as JwtPayload & Partial<{ userId: unknown; email: unknown; type: unknown; sid: unknown }>;
  if (typeof payload.userId !== 'number' || typeof payload.email !== 'string' || typeof payload.type !== 'string') {
    throw new Error('Invalid token payload');
  }
  return {
    userId: payload.userId,
    email: payload.email,
    type: payload.type,
    sessionId: typeof payload.sid === 'number' ? payload.sid : undefined,
  };
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function validatePasswordStrength(password: string): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (password.length < 8) {
    errors.push('Password must be at least 8 characters long');
  }

  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter');
  }

  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter');
  }

  if (!/[0-9]/.test(password)) {
    errors.push('Password must contain at least one number');
  }

  if (!/[^a-zA-Z0-9]/.test(password)) {
    errors.push('Password must contain at least one special character');
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/** No real address is longer, and the pattern below gets very slow on huge input. */
const MAX_EMAIL_LENGTH = 254;

export function validateEmail(email: string): boolean {
  if (email.length > MAX_EMAIL_LENGTH) return false;
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

/** Signed proof that someone finished SSO as `oauthId` and may link it to `targetUserId` with that account's password. */
export interface LinkToken {
  providerName: string;
  oauthId: string;
  targetUserId: number;
}

const LINK_AUDIENCE = 'trajectory-oauth-link';

export function signLinkToken(payload: LinkToken): string {
  return jwt.sign(payload, getSecrets().access, { expiresIn: '5m', audience: LINK_AUDIENCE });
}

export function verifyLinkToken(token: string): LinkToken {
  return jwt.verify(token, getSecrets().access, { audience: LINK_AUDIENCE }) as LinkToken & JwtPayload;
}
