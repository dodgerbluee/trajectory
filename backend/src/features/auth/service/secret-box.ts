/**
 * Encrypts secrets that are kept in the database, so that a copy of it does not give them away.
 * The key comes from JWT_SECRET. After changing that, SSO client secrets have to be entered again.
 */

import crypto from 'crypto';
import { loadSecrets } from './secrets.js';

const PREFIX = 'enc:v1:';

const key = () => Buffer.from(crypto.hkdfSync('sha256', loadSecrets(process.env).access, '', 'trajectory:stored-secrets', 32));

export const isSealed = (stored: string): boolean => stored.startsWith(PREFIX);

export function seal(secret: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const sealed = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return PREFIX + Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString('base64');
}

/** Null when it was sealed with another key. One saved before encryption comes back as it is. */
export function unseal(stored: string): string | null {
  if (!isSealed(stored)) return stored;
  try {
    const bytes = Buffer.from(stored.slice(PREFIX.length), 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
