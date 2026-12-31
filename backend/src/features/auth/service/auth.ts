/**
 * Authentication utilities
 * Password hashing, JWT token generation and verification
 */

import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { JwtPayload } from 'jsonwebtoken';
import crypto from 'crypto';
import { promisify } from 'util';
import { inTurn } from './hash-queue.js';
import { loadSecrets } from './secrets.js';

let secrets: { access: string; refresh: string } | null = null;

function getSecrets() {
  return (secrets ??= loadSecrets(process.env));
}

/** For signing short-lived proof other than sessions. Always give those an audience of their own. */
export const accessSecret = (): string => getSecrets().access;

// OWASP's minimum for argon2id: 19 MiB, two passes.
const ARGON2 = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };

const argon2id = (password: string, nonce: Buffer, cost: typeof ARGON2): Promise<Buffer> =>
  promisify(crypto.argon2)('argon2id', { message: password, nonce, ...cost });

/** In the usual `$argon2id$v=19$m=…,t=…,p=…$salt$hash` form. */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = await inTurn(() => argon2id(password, salt, ARGON2));
  const text = (bytes: Buffer) => bytes.toString('base64').replace(/=+$/, '');
  return `$argon2id$v=19$m=${ARGON2.memory},t=${ARGON2.passes},p=${ARGON2.parallelism}$${text(salt)}$${text(hash)}`;
}

/** Made with bcrypt, before argon2id. Replaced when its owner next signs in. */
export const isOldHash = (hash: string): boolean => hash.startsWith('$2');

async function matchesArgon2(password: string, stored: string): Promise<boolean> {
  const parts = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([\w+/]+)\$([\w+/]+)$/.exec(stored);
  if (!parts) return false;
  const [memory, passes, parallelism] = parts.slice(1, 4).map(Number);
  const expected = Buffer.from(parts[5], 'base64');
  const actual = await argon2id(password, Buffer.from(parts[4], 'base64'), {
    memory,
    passes,
    parallelism,
    tagLength: expected.length,
  });
  return crypto.timingSafeEqual(actual, expected);
}

// Compared against when there is nothing to check, so that every answer takes the same time
// and says nothing about whether the account exists or which kind of hash it has.
const NO_BCRYPT_HASH = bcrypt.hashSync(crypto.randomUUID(), 12);
const NO_ARGON2_HASH = hashPassword(crypto.randomUUID());

/** Bcrypt ignores everything after this many bytes. */
const BCRYPT_BYTES = 72;

/**
 * Whether a password that matched an old hash is certain to be the right one. A longer one may have a
 * typo at the end that bcrypt does not see, and hashing that would lock its owner out.
 */
export const isCertainMatch = (password: string): boolean => Buffer.byteLength(password) <= BCRYPT_BYTES;

export async function verifyPassword(password: string, hash: string | null | undefined): Promise<boolean> {
  const old = hash != null && isOldHash(hash);
  const argon2Hash = hash != null && !old ? hash : await NO_ARGON2_HASH;
  const [bcryptMatches, argon2Matches] = await inTurn(() =>
    Promise.all([bcrypt.compare(password, old ? hash : NO_BCRYPT_HASH), matchesArgon2(password, argon2Hash)])
  );
  return hash != null && (old ? bcryptMatches : argon2Matches);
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
  /** Missing on refresh tokens, and on access tokens from before they carried one. */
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

const MIN_PASSWORD_LENGTH = 10;

/** Length is what counts, so there are no rules about which characters to use. */
export function validatePasswordStrength(password: string): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (password.length < MIN_PASSWORD_LENGTH) errors.push(`Use at least ${MIN_PASSWORD_LENGTH} characters`);
  if (password.length > 1024) errors.push('Use at most 1024 characters');
  return { valid: errors.length === 0, errors };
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
  issuer: string;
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
