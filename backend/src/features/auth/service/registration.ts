/**
 * Who may create an account.
 *
 * The first account needs a one-time code that is only printed in the server
 * log, so that whoever reaches a new install first cannot claim it. After that,
 * registration is closed: people join with a family invite, unless an admin
 * opens registration.
 */

import crypto from 'crypto';
import { pool, query, type Queryable } from '../../../db/connection.js';
import { INVITE_WORKS } from '../../families/service/membership.js';
import { getInstanceSetting, setInstanceSetting } from '../../shared/service/instance-settings.js';
import { hashToken } from './auth.js';

const OPEN_SETTING = 'registration_open';

// Leaves out characters that are easy to misread: 0 O 1 I L
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

let setupCode: string | null = null;

/** Print the setup code, creating it if there is none. Calling this again never replaces a code. */
export function announceSetupCode(): void {
  if (!setupCode) {
    const group = () => Array.from({ length: 4 }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('');
    setupCode = `${group()}-${group()}-${group()}`;
  }
  console.log(`\nNo accounts yet. Open the app and create the first one with this setup code:\n\n    ${setupCode}\n`);
}

export function isSetupCode(input: unknown): boolean {
  if (!setupCode || typeof input !== 'string') return false;
  const normalize = (code: string) => code.replace(/[\s-]/g, '').toUpperCase();
  const given = Buffer.from(hashToken(normalize(input)));
  return crypto.timingSafeEqual(given, Buffer.from(hashToken(normalize(setupCode))));
}

export function clearSetupCode(): void {
  setupCode = null;
}

export async function hasAnyUsers(db: Queryable = pool): Promise<boolean> {
  const result = await db.query<{ exists: boolean }>('SELECT EXISTS (SELECT 1 FROM users) AS exists');
  return result.rows[0].exists;
}

/** Hold until the transaction ends, so two requests cannot both create the first account. */
export async function lockFirstUser(db: Queryable): Promise<void> {
  await db.query("SELECT pg_advisory_xact_lock(hashtext('trajectory:first-user'))");
}

export async function isRegistrationOpen(): Promise<boolean> {
  return (await getInstanceSetting(OPEN_SETTING)) === 'true';
}

export async function setRegistrationOpen(open: boolean): Promise<void> {
  await setInstanceSetting(OPEN_SETTING, String(open));
}

export async function isUsableInvite(token: unknown): Promise<boolean> {
  if (typeof token !== 'string' || !token.trim()) return false;
  const result = await query(
    `SELECT 1 FROM family_invites i WHERE i.token_hash = $1 AND ${INVITE_WORKS}`,
    [hashToken(token.trim())]
  );
  return result.rows.length > 0;
}
