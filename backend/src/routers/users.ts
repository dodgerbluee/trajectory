/**
 * User management routes
 * - GET/PATCH /api/users/me/preferences: current user preferences (authenticated)
 * - POST/DELETE /api/users/me/contributor: the contributor badge (authenticated)
 * - GET /api/users, PUT /api/users/:id/instance-admin: instance admin only
 */

import { Router, Response, NextFunction } from 'express';
import { query, transaction } from '../db/connection.js';
import { authenticate, requireInstanceAdmin, type AuthRequest } from '../middleware/auth.js';
import { endUserSessions } from '../features/auth/service/sessions.js';
import { hashPassword, validatePasswordStrength } from '../features/auth/service/auth.js';
import { isContributorCode } from '../features/shared/service/contributor-code.js';
import { NotFoundError, BadRequestError } from '../middleware/error-handler.js';
import { validatePositiveInteger } from '../middleware/validation.js';
import { createResponse } from '../types/api.js';

interface UserListRow {
  id: number;
  email: string;
  username: string;
  is_instance_admin: boolean;
  created_at: Date;
  last_login_at: Date | null;
}

interface PreferencesRow {
  theme: string | null;
  date_format: string | null;
  accent: string | null;
  contributor: boolean;
  units: string | null;
}

const THEME_VALUES = ['light', 'dark', 'system'];
const DATE_FORMAT_VALUES = ['MM/DD/YYYY', 'DD/MM/YYYY', 'YYYY-MM-DD'];
const UNIT_VALUES = ['us', 'metric'];
/** Keep in step with frontend/src/shared/lib/accents.ts. */
const ACCENT_VALUES = ['indigo', 'blue', 'violet', 'plum', 'crimson', 'orange', 'amber', 'jade'];

function toPreferences(row: PreferencesRow) {
  return {
    theme: row.theme ?? 'system',
    date_format: row.date_format ?? 'MM/DD/YYYY',
    accent: row.accent,
    contributor: row.contributor,
    units: row.units,
  };
}

export const usersRouter = Router();

usersRouter.use(authenticate);

/**
 * GET /api/users/me/preferences
 * Current user's theme, date_format, accent and units (the last two null if never picked), and whether they have the contributor badge. Authenticated only.
 */
usersRouter.get('/me/preferences', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId!;
    const result = await query<PreferencesRow>(
      'SELECT theme, date_format, accent, units, contributor FROM users WHERE id = $1',
      [userId]
    );
    if (result.rows.length === 0) {
      throw new NotFoundError('User');
    }
    const row = result.rows[0];
    res.json(createResponse(toPreferences(row)));
  } catch (error) {
    next(error);
  }
});

/**
 * PATCH /api/users/me/preferences
 * Update current user's theme, date_format, accent and/or units. Authenticated only.
 */
usersRouter.patch('/me/preferences', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId!;
    const { theme, date_format, accent, units } = req.body as {
      theme?: string;
      date_format?: string;
      accent?: string;
      units?: string;
    };

    const updates: string[] = [];
    const values: (string | null)[] = [];
    let paramIndex = 1;

    if (theme !== undefined) {
      const t = typeof theme === 'string' ? theme : null;
      if (t !== null && !THEME_VALUES.includes(t)) {
        throw new BadRequestError(`theme must be one of: ${THEME_VALUES.join(', ')}`);
      }
      updates.push(`theme = $${paramIndex++}`);
      values.push(t ?? 'system');
    }
    if (date_format !== undefined) {
      const df = typeof date_format === 'string' ? date_format : null;
      if (df !== null && !DATE_FORMAT_VALUES.includes(df)) {
        throw new BadRequestError(`date_format must be one of: ${DATE_FORMAT_VALUES.join(', ')}`);
      }
      updates.push(`date_format = $${paramIndex++}`);
      values.push(df ?? 'MM/DD/YYYY');
    }
    if (accent !== undefined) {
      if (!ACCENT_VALUES.includes(accent)) {
        throw new BadRequestError(`accent must be one of: ${ACCENT_VALUES.join(', ')}`);
      }
      updates.push(`accent = $${paramIndex++}`);
      values.push(accent);
    }
    if (units !== undefined) {
      if (!UNIT_VALUES.includes(units)) {
        throw new BadRequestError(`units must be one of: ${UNIT_VALUES.join(', ')}`);
      }
      updates.push(`units = $${paramIndex++}`);
      values.push(units);
    }

    if (updates.length === 0) {
      const result = await query<PreferencesRow>(
        'SELECT theme, date_format, accent, units, contributor FROM users WHERE id = $1',
        [userId]
      );
      if (result.rows.length === 0) throw new NotFoundError('User');
      const row = result.rows[0];
      return res.json(createResponse(toPreferences(row)));
    }

    values.push(String(userId));
    await query(
      `UPDATE users SET ${updates.join(', ')} WHERE id = $${paramIndex}`,
      values
    );

    const result = await query<PreferencesRow>(
      'SELECT theme, date_format, accent, units, contributor FROM users WHERE id = $1',
      [userId]
    );
    const row = result.rows[0];
    return res.json(createResponse(toPreferences(row)));
  } catch (error) {
    return next(error);
  }
});

/**
 * POST /api/users/me/contributor
 * Turns on the contributor badge, given the code from the thank-you message. Everyone gets the same
 * code, so the badge is only a label and must never grant anything.
 */
usersRouter.post('/me/contributor', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { code } = req.body as { code?: unknown };
    if (typeof code !== 'string' || !isContributorCode(code)) throw new BadRequestError('That code is not right');
    await query('UPDATE users SET contributor = TRUE WHERE id = $1', [req.userId]);
    res.json(createResponse({ contributor: true }));
  } catch (error) {
    next(error);
  }
});

/** DELETE /api/users/me/contributor: takes the badge off again. */
usersRouter.delete('/me/contributor', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await query('UPDATE users SET contributor = FALSE WHERE id = $1', [req.userId]);
    res.json(createResponse({ contributor: false }));
  } catch (error) {
    next(error);
  }
});

/**
 * PATCH /api/users/me/onboarding
 * Set onboarding_completed to true. Authenticated only.
 */
usersRouter.patch('/me/onboarding', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId!;
    const onboardingCompleted = req.body?.onboarding_completed;
    if (onboardingCompleted !== true) {
      throw new BadRequestError('onboarding_completed must be true');
    }
    await query('UPDATE users SET onboarding_completed = true WHERE id = $1', [userId]);
    res.json(createResponse({ onboarding_completed: true }));
  } catch (error) {
    next(error);
  }
});

usersRouter.use(requireInstanceAdmin);

/**
 * GET /api/users
 * List all users with created_at, last_login_at. Instance admin only.
 */
usersRouter.get('/', async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const result = await query<UserListRow>(
      'SELECT id, email, username, is_instance_admin, created_at, last_login_at FROM users ORDER BY id'
    );
    const users = result.rows.map((row) => ({
      id: row.id,
      email: row.email,
      username: row.username,
      is_instance_admin: row.is_instance_admin,
      created_at: row.created_at,
      last_login_at: row.last_login_at,
    }));
    res.json(createResponse(users));
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/users/:id
 * User detail with stats (total kids, visits, illnesses). Instance admin only.
 */
usersRouter.get('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const id = validatePositiveInteger(req.params.id, 'id');
    const userResult = await query<{
      id: number;
      email: string;
      username: string;
      is_instance_admin: boolean;
      created_at: Date;
      last_login_at: Date | null;
    }>(
      'SELECT id, email, username, is_instance_admin, created_at, last_login_at FROM users WHERE id = $1',
      [id]
    );
    if (userResult.rows.length === 0) {
      throw new NotFoundError('User');
    }
    const user = userResult.rows[0];

    const familyIdsResult = await query<{ family_id: number }>(
      'SELECT family_id FROM family_members WHERE user_id = $1',
      [id]
    );
    const familyIds = familyIdsResult.rows.map((r) => r.family_id);
    let totalKids = 0;
    let totalVisits = 0;
    let totalIllnesses = 0;
    if (familyIds.length > 0) {
      const kidsResult = await query<{ count: string }>(
        'SELECT COUNT(*)::text as count FROM people WHERE family_id = ANY($1::int[])',
        [familyIds]
      );
      totalKids = parseInt(kidsResult.rows[0]?.count ?? '0', 10);
      const personIdsResult = await query<{ id: number }>(
        'SELECT id FROM people WHERE family_id = ANY($1::int[])',
        [familyIds]
      );
      const personIds = personIdsResult.rows.map((r) => r.id);
      if (personIds.length > 0) {
        const visitsResult = await query<{ count: string }>(
          'SELECT COUNT(*)::text as count FROM visits WHERE person_id = ANY($1::int[])',
          [personIds]
        );
        totalVisits = parseInt(visitsResult.rows[0]?.count ?? '0', 10);
        const illResult = await query<{ count: string }>(
          'SELECT COUNT(*)::text as count FROM illnesses WHERE person_id = ANY($1::int[])',
          [personIds]
        );
        totalIllnesses = parseInt(illResult.rows[0]?.count ?? '0', 10);
      }
    }

    res.json(
      createResponse({
        id: user.id,
        email: user.email,
        username: user.username,
        is_instance_admin: user.is_instance_admin,
        created_at: user.created_at,
        last_login_at: user.last_login_at,
        total_kids: totalKids,
        total_visits: totalVisits,
        total_illnesses: totalIllnesses,
      })
    );
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/users/:id/change-password
 * Admin sets a new password for a user, which signs them out everywhere. Instance admin only.
 */
usersRouter.post(
  '/:id/change-password',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const id = validatePositiveInteger(req.params.id, 'id');
      const { newPassword } = req.body as { newPassword?: string };
      if (typeof newPassword !== 'string' || !newPassword.trim()) {
        throw new BadRequestError('newPassword is required');
      }
      const passwordValidation = validatePasswordStrength(newPassword);
      if (!passwordValidation.valid) {
        throw new BadRequestError(passwordValidation.errors.join(' '));
      }
      const existing = await query<{ id: number }>('SELECT id FROM users WHERE id = $1', [id]);
      if (existing.rows.length === 0) {
        throw new NotFoundError('User');
      }
      const passwordHash = await hashPassword(newPassword.trim());
      await transaction(async (db) => {
        await db.query(
          'UPDATE users SET password_hash = $1, failed_login_attempts = 0, locked_until = NULL WHERE id = $2',
          [passwordHash, id]
        );
        await endUserSessions(db, id);
      });
      res.json(createResponse({ success: true }));
    } catch (error) {
      next(error);
    }
  }
);

/**
 * PUT /api/users/:id/instance-admin
 * Set is_instance_admin for a user. Instance admin only.
 * Prevents revoking the last instance admin.
 */
usersRouter.put(
  '/:id/instance-admin',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const id = validatePositiveInteger(req.params.id, 'id');
      const value = req.body.is_instance_admin;
      if (typeof value !== 'boolean') {
        throw new BadRequestError('is_instance_admin must be a boolean');
      }

      const existing = await query<{ id: number; is_instance_admin: boolean }>(
        'SELECT id, is_instance_admin FROM users WHERE id = $1',
        [id]
      );
      if (existing.rows.length === 0) {
        throw new NotFoundError('User');
      }

      if (value === false && existing.rows[0].is_instance_admin) {
        const adminCount = await query<{ count: string }>(
          'SELECT COUNT(*)::text as count FROM users WHERE is_instance_admin = true',
          []
        );
        const count = parseInt(adminCount.rows[0]?.count ?? '0', 10);
        if (count <= 1) {
          throw new BadRequestError(
            'Cannot revoke the last instance admin. Grant another user first.'
          );
        }
      }

      await query(
        'UPDATE users SET is_instance_admin = $1 WHERE id = $2',
        [value, id]
      );

      res.json(createResponse({ success: true, is_instance_admin: value }));
    } catch (error) {
      next(error);
    }
  }
);
