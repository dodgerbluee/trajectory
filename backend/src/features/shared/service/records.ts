/**
 * Helpers shared by the records people edit: visits and illnesses.
 */

import type { ParsedQs } from 'qs';
import type { Queryable } from '../../../db/connection.js';
import { ConflictError, ValidationError } from '../../../middleware/error-handler.js';
import { validateDate, validateOptionalNumber, validatePositiveInteger } from '../../../middleware/validation.js';

/** One request may ask for everything a family has; this only stops a runaway one. */
const MAX_ROWS = 5000;

/** Today where the server is (TZ), as 'YYYY-MM-DD'. toISOString() would give the day in UTC. */
export function today(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** A birth date can't be in the future. One day of slack covers families in a time zone ahead of the server. */
export function validateBirthDate(value: unknown): string {
  const date = validateDate(value, 'date_of_birth');
  if (date > today(new Date(Date.now() + 24 * 60 * 60 * 1000))) {
    throw new ValidationError('The birth date is in the future', 'date_of_birth');
  }
  return date;
}

/** Refuse a record dated before the person was born. */
export async function requireBorn(db: Queryable, personId: number, date: string | null | undefined, field: string): Promise<void> {
  if (!date) return;
  const early = await db.query('SELECT 1 FROM people WHERE id = $1 AND date_of_birth > $2::date', [personId, date]);
  if (early.rows.length > 0) throw new ValidationError('That date is before they were born', field);
}

export function parseWindow(query: ParsedQs): { limit: number; offset: number } {
  const limit = validateOptionalNumber(query.limit, 'limit', 1) ?? MAX_ROWS;
  const offset = validateOptionalNumber(query.offset, 'offset', 0) ?? 0;
  return { limit: Math.min(MAX_ROWS, Math.trunc(limit)), offset: Math.trunc(offset) };
}

export function parsePersonFilter(query: ParsedQs): number | null {
  return query.person_id === undefined ? null : validatePositiveInteger(query.person_id, 'person_id');
}

/**
 * Refuse an edit made from an outdated copy. `sent` is the `updated_at` the client
 * loaded; without it the edit goes through. Call this with the row locked.
 */
export function requireCurrentVersion(updatedAt: Date, sent: unknown, label: string): void {
  if (sent === undefined || sent === null || sent === '') return;
  if (new Date(String(sent)).getTime() !== updatedAt.getTime()) {
    throw new ConflictError(`${label} was changed by someone else. Reload to see the latest version.`, {
      currentVersion: updatedAt.toISOString(),
      yourVersion: sent,
    });
  }
}
