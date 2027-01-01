/**
 * User management routes
 * - GET/PATCH /api/users/me/preferences: current user preferences (authenticated)
 * - POST/DELETE /api/users/me/contributor: the contributor badge (authenticated)
 * - everything else: accounts, for instance admins only
 */

import { Router, Response, NextFunction } from 'express';
import { pool, query, transaction } from '../db/connection.js';
import { authenticate, requireInstanceAdmin, type AuthRequest } from '../middleware/auth.js';
import { requireAdminPassword, requireCurrentPassword, requireOwner } from '../features/auth/service/reauth.js';
import { endUserSessions } from '../features/auth/service/sessions.js';
import { revokeInvitesBy } from '../features/families/service/membership.js';
import { limitAdminPasswords } from '../middleware/rate-limit.js';
import { getIsInstanceAdmin } from '../features/admin/service/instance-admin.js';
import { isLocalLoginAllowed } from '../features/auth/service/oauth/index.js';
import { connectionsByUser, connectionsOf, disconnect, type SsoConnection } from '../features/auth/service/sso-connections.js';
import { logAction } from '../middleware/error-logger.js';
import { hashPassword } from '../features/auth/service/auth.js';
import { isContributorCode } from '../features/shared/service/contributor-code.js';
import {
  deleteAccount,
  deleteStoredFiles,
  parseDisplayName,
  parseEmail,
  parseUsername,
  planDeletion,
  requireOtherAdmin,
  requireStrongPassword,
  requireUnused,
} from '../features/auth/service/accounts.js';
import { asyncHandler, ConflictError, NotFoundError, BadRequestError, ValidationError } from '../middleware/error-handler.js';
import { validatePositiveInteger } from '../middleware/validation.js';
import { createResponse } from '../types/api.js';

interface UserListRow {
  id: number;
  email: string | null;
  username: string;
  display_name: string | null;
  avatar: string | null;
  is_instance_admin: boolean;
  disabled: boolean;
  has_password: boolean;
  created_at: Date;
  last_login_at: Date | null;
}

const USER_LIST_COLUMNS = `id, email, username, display_name, avatar, is_instance_admin, disabled,
  password_hash IS NOT NULL AS has_password, created_at, last_login_at`;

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

/** With the single sign-on providers they connected. */
type UserWithSso = UserListRow & { sso_connections: SsoConnection[] };
const withSso = async (user: UserListRow): Promise<UserWithSso> => ({ ...user, sso_connections: await connectionsOf(user.id) });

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
 * List all users. Instance admin only.
 */
usersRouter.get('/', async (_req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const result = await query<UserListRow>(`SELECT ${USER_LIST_COLUMNS} FROM users ORDER BY id`);
    const connections = await connectionsByUser();
    res.json(createResponse(result.rows.map((user) => ({ ...user, sso_connections: connections.get(user.id) ?? [] }))));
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
    const userResult = await query<UserListRow>(`SELECT ${USER_LIST_COLUMNS} FROM users WHERE id = $1`, [id]);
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
        ...(await withSso(user)),
        total_kids: totalKids,
        total_visits: totalVisits,
        total_illnesses: totalIllnesses,
      })
    );
  } catch (error) {
    next(error);
  }
});

interface UserChanges {
  username?: string;
  displayName?: string | null;
  email?: string | null;
  password?: string;
  admin?: boolean;
  disabled?: boolean;
}

/** Reads what is sent and leaves out what is not. */
function parseUserChanges(body: Record<string, unknown>): UserChanges {
  const flag = (name: string) => {
    const value = body[name];
    if (value !== undefined && typeof value !== 'boolean') throw new ValidationError(`${name} must be a boolean`, name);
    return value;
  };
  const password = typeof body.password === 'string' ? body.password.trim() : '';
  if (password) requireStrongPassword(password, 'password');
  return {
    username: body.username === undefined ? undefined : parseUsername(body.username),
    displayName: body.display_name === undefined ? undefined : parseDisplayName(body.display_name),
    email: body.email === undefined ? undefined : parseEmail(body.email),
    password: password || undefined,
    admin: flag('is_instance_admin'),
    disabled: flag('disabled'),
  };
}

/** Your own username, email and password ask for the same proof here as in Settings. */
async function requireOwnerFor(req: AuthRequest, { username, email, password }: UserChanges): Promise<void> {
  if (password) return requireOwner(req);
  const { rows } = await query<{ username: string; email: string | null; has_password: boolean }>(
    'SELECT username, email, password_hash IS NOT NULL AS has_password FROM users WHERE id = $1',
    [req.userId]
  );
  const me = rows[0];
  const newSignIn = (username !== undefined && username !== me?.username) || (email !== undefined && email !== me?.email);
  if (newSignIn && me?.has_password) await requireCurrentPassword(req);
}

/**
 * Change an account. Someone else's password, or making them an administrator, takes the password of
 * whoever is asking. A new password, a disable or a change of rights signs its owner
 * out, except from the session making the change.
 */
async function changeUser(req: AuthRequest, id: number, changes: UserChanges): Promise<UserListRow> {
  const self = id === req.userId;
  if (self && changes.disabled) throw new BadRequestError('You cannot disable your own account.');
  if (self) await requireOwnerFor(req, changes);
  const confirmed = !self && (!!changes.password || (changes.admin === true && !(await getIsInstanceAdmin(id))));
  if (confirmed) await requireAdminPassword(req);
  const passwordHash = changes.password && (await hashPassword(changes.password));

  return transaction(async (db) => {
    if (changes.admin === false || changes.disabled) {
      await requireOtherAdmin(db, id, 'This is the only administrator. Make someone else an administrator first.');
    }
    const found = await db.query<UserListRow>(`SELECT ${USER_LIST_COLUMNS} FROM users WHERE id = $1 FOR UPDATE`, [id]);
    const before = found.rows[0];
    if (!before) throw new NotFoundError('User');
    if (changes.admin && !before.is_instance_admin && !confirmed) {
      throw new ConflictError('Someone else changed this account meanwhile. Please try again.');
    }
    await requireUnused(db, changes, id);

    const columns: Record<string, unknown> = {
      username: changes.username,
      display_name: changes.displayName,
      email: changes.email,
      is_instance_admin: changes.admin,
      disabled: changes.disabled,
      ...(passwordHash ? { password_hash: passwordHash, failed_login_attempts: 0, locked_until: null } : {}),
    };
    const sent = Object.entries(columns).filter(([, value]) => value !== undefined);
    if (sent.length > 0) {
      await db.query(`UPDATE users SET ${sent.map(([name], i) => `${name} = $${i + 2}`).join(', ')} WHERE id = $1`, [
        id,
        ...sent.map(([, value]) => value),
      ]);
    }
    const after = (await db.query<UserListRow>(`SELECT ${USER_LIST_COLUMNS} FROM users WHERE id = $1`, [id])).rows[0];
    if (passwordHash || after.disabled !== before.disabled || after.is_instance_admin !== before.is_instance_admin) {
      await endUserSessions(db, id, self ? req.sessionId : undefined);
    }
    if (after.disabled) await revokeInvitesBy(db, id);
    return after;
  });
}

/**
 * POST /api/users
 * Body: username, password, display_name?, email?, is_instance_admin?. Instance admin only.
 * Adding an administrator also takes your own currentPassword.
 */
usersRouter.post(
  '/',
  limitAdminPasswords,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { username, displayName, email, password, admin } = parseUserChanges(req.body);
    if (!username) throw new ValidationError('username is required', 'username');
    if (!password) throw new ValidationError('password is required', 'password');
    if (admin) await requireAdminPassword(req);
    const passwordHash = await hashPassword(password);
    const created = await transaction(async (db) => {
      await requireUnused(db, { username, email });
      return db.query<UserListRow>(
        `INSERT INTO users (username, display_name, email, password_hash, is_instance_admin)
         VALUES ($1, $2, $3, $4, $5) RETURNING ${USER_LIST_COLUMNS}`,
        [username, displayName ?? null, email ?? null, passwordHash, admin ?? false]
      );
    });
    res.status(201).json(createResponse(await withSso(created.rows[0])));
  })
);

/**
 * PUT /api/users/:id
 * Body: any of username, display_name, email, password, is_instance_admin, disabled. Instance admin only.
 * Changing your own username, email or password, setting someone else's password and making someone an
 * administrator also take your own currentPassword.
 */
usersRouter.put(
  '/:id',
  limitAdminPasswords,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const id = validatePositiveInteger(req.params.id, 'id');
    res.json(createResponse(await withSso(await changeUser(req, id, parseUserChanges(req.body)))));
  })
);

/** GET /api/users/:id/deletion: what deleting the account would take along. Instance admin only. */
usersRouter.get(
  '/:id/deletion',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    res.json(createResponse(await planDeletion(pool, validatePositiveInteger(req.params.id, 'id'))));
  })
);

/**
 * DELETE /api/users/:id/sso/:connectionId
 * Removes one of someone's single sign-on connections and signs them out everywhere. Instance admin only.
 * Refused when they could not sign in with a password afterwards. Your own goes through
 * DELETE /api/auth/oauth/connections/:id, which asks for the password.
 */
usersRouter.delete(
  '/:id/sso/:connectionId',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const id = validatePositiveInteger(req.params.id, 'id');
    const connectionId = validatePositiveInteger(req.params.connectionId, 'connectionId');
    if (id === req.userId) throw new BadRequestError('Disconnect your own single sign-on in Settings, under Account.');
    const gone = await transaction(async (db) => {
      const found = await db.query<UserListRow>(`SELECT ${USER_LIST_COLUMNS} FROM users WHERE id = $1 FOR UPDATE`, [id]);
      const user = found.rows[0];
      if (!user) throw new NotFoundError('User');
      const connection = (await connectionsOf(id, db)).find((c) => c.id === connectionId);
      if (!connection) throw new NotFoundError('Single sign-on connection');
      if (!user.has_password) throw new BadRequestError('Set a password first, or they can’t get in.');
      if (!user.is_instance_admin && !isLocalLoginAllowed()) {
        throw new BadRequestError('Only administrators can sign in with a password here, so they could not get in any more.');
      }
      await disconnect(db, connectionId);
      await endUserSessions(db, id);
      return { username: user.username, provider: connection.displayName };
    });
    logAction(req, req.username!, `disconnected ${gone.provider} for ${gone.username}`);
    res.status(204).send();
  })
);

/** DELETE /api/users/:id. Instance admin only. Your own account goes through DELETE /api/me, which asks for the password. */
usersRouter.delete(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const id = validatePositiveInteger(req.params.id, 'id');
    if (id === req.userId) throw new BadRequestError('Delete your own account in Settings, under Your data.');
    await deleteStoredFiles(await transaction((db) => deleteAccount(db, id)));
    res.status(204).send();
  })
);

/**
 * POST /api/users/:id/change-password
 * Admin sets a new password for a user, which signs them out everywhere. Takes your own currentPassword. Instance admin only.
 */
usersRouter.post(
  '/:id/change-password',
  limitAdminPasswords,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const id = validatePositiveInteger(req.params.id, 'id');
    const { password } = parseUserChanges({ password: req.body.newPassword });
    if (!password) throw new BadRequestError('newPassword is required');
    await changeUser(req, id, { password });
    res.json(createResponse({ success: true }));
  })
);

/**
 * PUT /api/users/:id/instance-admin
 * Set is_instance_admin for a user. Turning it on takes your own currentPassword. Instance admin only.
 * Prevents revoking the last instance admin.
 */
usersRouter.put(
  '/:id/instance-admin',
  limitAdminPasswords,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const id = validatePositiveInteger(req.params.id, 'id');
    const admin: unknown = req.body.is_instance_admin;
    if (typeof admin !== 'boolean') throw new BadRequestError('is_instance_admin must be a boolean');
    await changeUser(req, id, { admin });
    res.json(createResponse({ success: true, is_instance_admin: admin }));
  })
);
