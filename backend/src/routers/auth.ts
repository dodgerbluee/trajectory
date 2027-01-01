/**
 * Accounts and sessions: register, log in, refresh, log out, and change your own
 * username or password.
 */

import express from 'express';
import type { Request, Response } from 'express';
import { pool, query, transaction } from '../db/connection.js';
import {
  hashPassword,
  verifyToken,
} from '../features/auth/service/auth.js';
import {
  announceSetupCode,
  clearSetupCode,
  hasAnyUsers,
  isRegistrationOpen,
  isSetupCode,
  isUsableInvite,
  lockFirstUser,
} from '../features/auth/service/registration.js';
import {
  parseDisplayName,
  parseEmail,
  parseUsername,
  requireStrongPassword,
  requireUnused,
} from '../features/auth/service/accounts.js';
import { checkSignIn, rememberDevice } from '../features/auth/service/known-device.js';
import { requireCurrentPassword } from '../features/auth/service/reauth.js';
import { joinWithInvite } from '../features/families/service/membership.js';
import { createSession, endSession, endUserSessions, rotateSession, sessionExpiry } from '../features/auth/service/sessions.js';
import { getConfiguredProviders, isLocalLoginAllowed } from '../features/auth/service/oauth/index.js';
import {
  asyncHandler,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../middleware/error-handler.js';
import { validateRequired, validateOptionalString } from '../middleware/validation.js';
import { createAuthLimiters, createPasswordLimiter } from '../middleware/rate-limit.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { logAction } from '../middleware/error-logger.js';
import { createResponse } from '../types/api.js';

const BAD_LOGIN = 'Invalid username or password';

interface UserRow {
  id: number;
  email: string | null;
  username: string;
  display_name: string | null;
  avatar: string | null;
  oauth_provider: string | null;
  password_hash: string | null;
  email_verified: boolean;
  is_instance_admin: boolean;
  onboarding_completed: boolean;
  self_record_prompt_dismissed: boolean;
  has_self_record: boolean;
  created_at: Date;
  last_login_at: Date | null;
}

const USER_COLUMNS = `
  u.id, u.email, u.username, u.display_name, u.avatar, u.oauth_provider, u.password_hash, u.email_verified, u.is_instance_admin,
  u.onboarding_completed, u.self_record_prompt_dismissed, u.created_at, u.last_login_at,
  EXISTS (SELECT 1 FROM people p WHERE p.user_id = u.id) AS has_self_record`;

/** What the provider is called on the sign-in page. */
function ssoName(provider: string): string {
  return getConfiguredProviders().find((p) => p.name === provider)?.displayName ?? provider;
}

function formatUser(user: UserRow) {
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    displayName: user.display_name,
    avatar: user.avatar,
    hasPassword: user.password_hash !== null,
    sso: user.oauth_provider && { name: user.oauth_provider, displayName: ssoName(user.oauth_provider) },
    emailVerified: user.email_verified,
    isInstanceAdmin: user.is_instance_admin,
    onboardingCompleted: user.onboarding_completed,
    selfRecordPromptDismissed: user.self_record_prompt_dismissed,
    hasSelfRecord: user.has_self_record,
    createdAt: user.created_at.toISOString(),
    lastLoginAt: user.last_login_at?.toISOString() ?? null,
  };
}

async function getUser(id: number): Promise<UserRow> {
  const result = await query<UserRow>(`SELECT ${USER_COLUMNS} FROM users u WHERE u.id = $1`, [id]);
  if (result.rows.length === 0) throw new NotFoundError('User');
  return result.rows[0];
}

function registrationClosed(): ForbiddenError {
  return new ForbiddenError('Registration is closed. Ask a family member for an invite link.');
}

export function createAuthRouter(): express.Router {
  const router = express.Router();
  const limitAttempts = createAuthLimiters();
  const limitPasswords = createPasswordLimiter();

  /** GET /api/auth/registration-code-required: what the sign-in and sign-up pages should offer. */
  router.get(
    '/registration-code-required',
    asyncHandler(async (_req: Request, res: Response) => {
      const requiresCode = !(await hasAnyUsers());
      const registrationOpen = requiresCode || (isLocalLoginAllowed() && (await isRegistrationOpen()));
      res.json(createResponse({ requiresCode, registrationOpen }));
    })
  );

  /** POST /api/auth/generate-registration-code: print the setup code in the server log again. */
  router.post(
    '/generate-registration-code',
    limitAttempts,
    asyncHandler(async (_req: Request, res: Response) => {
      if (await hasAnyUsers()) {
        throw new BadRequestError('This server is already set up.');
      }
      announceSetupCode();
      res.json(createResponse({ message: 'The setup code is in the server log.' }));
    })
  );

  /** POST /api/auth/verify-registration-code: lets the sign-up page check the code before asking for more. */
  router.post(
    '/verify-registration-code',
    limitAttempts,
    asyncHandler(async (req: Request, res: Response) => {
      if (!isSetupCode(req.body.registrationCode)) {
        throw new UnauthorizedError('That code is not right. Copy it from the server log.');
      }
      res.json(createResponse({ success: true }));
    })
  );

  /**
   * POST /api/auth/register
   * Body: username, password, email?, and `registrationCode` (first account) or `inviteToken`,
   * which also adds them to the family. `family` in the answer is null without a usable invite.
   */
  router.post(
    '/register',
    limitAttempts,
    asyncHandler(async (req: Request, res: Response) => {
      const username = parseUsername(req.body.username);
      const password = validateRequired(req.body.password, 'password');
      const email = parseEmail(req.body.email);
      requireStrongPassword(password, 'password');

      const inviteToken = validateOptionalString(req.body.inviteToken);
      const localLogin = isLocalLoginAllowed();
      const open = localLogin && (await isRegistrationOpen());
      const needsSetupCode = new UnauthorizedError('The first account needs the setup code from the server log.');
      // Hashing takes a lot of memory, so refuse what can be refused before it. The transaction checks again.
      if (!(await hasAnyUsers())) {
        if (!isSetupCode(req.body.registrationCode)) throw needsSetupCode;
      } else if (!localLogin || (!open && !(await isUsableInvite(inviteToken)))) throw registrationClosed();
      const passwordHash = await hashPassword(password);

      const { userId, family } = await transaction(async (db) => {
        await lockFirstUser(db);
        const isFirstUser = !(await hasAnyUsers(db));
        if (isFirstUser && !isSetupCode(req.body.registrationCode)) throw needsSetupCode;
        if (!isFirstUser && !localLogin) throw registrationClosed();

        await requireUnused(db, { username, email });
        const created = await db.query<{ id: number }>(
          `INSERT INTO users (email, password_hash, username, is_instance_admin)
           VALUES ($1, $2, $3, $4) RETURNING id`,
          [email, passwordHash, username, isFirstUser]
        );
        const userId = created.rows[0].id;
        const family = inviteToken ? await joinWithInvite(db, userId, inviteToken) : null;
        // Someone else used the invite in the meantime, so take the new account back.
        if (!isFirstUser && !open && !family) throw registrationClosed();
        return { userId, family };
      });
      clearSetupCode();

      const user = await getUser(userId);
      const tokens = await createSession(user, req, { passwordHash });
      rememberDevice(req, res, user.id, passwordHash);
      logAction(req, user.username, 'created an account');
      res.status(201).json(createResponse({ user: formatUser(user), family, ...tokens }));
    })
  );

  /**
   * POST /api/auth/login
   * Every failure gives the same answer, so it does not reveal which usernames exist.
   * With password sign-in off it still works for administrators, so that a broken SSO provider can be repaired.
   * Anyone else is then treated as unknown, so that the answer does not tell whether a password was right.
   */
  router.post(
    '/login',
    limitAttempts,
    asyncHandler(async (req: Request, res: Response) => {
      const username = validateRequired(req.body.username, 'username').toLowerCase();
      const password = validateRequired(req.body.password, 'password');

      const result = await query<UserRow>(
        `SELECT ${USER_COLUMNS} FROM users u WHERE LOWER(u.username) = $1 AND NOT u.disabled`,
        [username]
      );
      const user = result.rows.find((found) => found.is_instance_admin || isLocalLoginAllowed());
      const hash = await checkSignIn(req, user, password);
      if (!user || hash === null) throw new UnauthorizedError(BAD_LOGIN);

      const tokens = await createSession(user, req, { passwordHash: hash });
      rememberDevice(req, res, user.id, hash);
      logAction(req, user.username, 'signed in');
      await query('UPDATE users SET last_login_at = NOW() WHERE id = $1', [user.id]);
      res.json(createResponse({ user: formatUser(user), ...tokens }));
    })
  );

  /** POST /api/auth/refresh: swap a refresh token for a new pair. Each one works once. */
  router.post(
    '/refresh',
    asyncHandler(async (req: Request, res: Response) => {
      const refreshToken = validateRequired(req.body.refreshToken, 'refreshToken');
      try {
        verifyToken(refreshToken, true);
      } catch {
        throw new UnauthorizedError('Invalid or expired refresh token');
      }
      const tokens = await rotateSession(refreshToken);
      if (!tokens) throw new UnauthorizedError('Invalid or expired refresh token');
      res.json(createResponse({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken }));
    })
  );

  /** POST /api/auth/logout */
  router.post(
    '/logout',
    asyncHandler(async (req: Request, res: Response) => {
      if (typeof req.body.refreshToken === 'string') await endSession(req.body.refreshToken);
      res.status(204).send();
    })
  );

  /** GET /api/auth/me */
  router.get(
    '/me',
    authenticate,
    asyncHandler(async (req: AuthRequest, res: Response) => {
      res.json(createResponse(formatUser(await getUser(req.userId!))));
    })
  );

  /** GET /api/auth/session: when this device is signed out if nobody uses it. */
  router.get(
    '/session',
    authenticate,
    asyncHandler(async (req: AuthRequest, res: Response) => {
      res.json(createResponse({ expiresAt: (await sessionExpiry(req.sessionId))?.toISOString() ?? null }));
    })
  );

  /**
   * PUT /api/auth/profile: { username, displayName, email, currentPassword? }
   * The password is needed to change the username or email, which decide who can get into the account.
   */
  router.put(
    '/profile',
    authenticate,
    limitPasswords,
    asyncHandler(async (req: AuthRequest, res: Response) => {
      const username = parseUsername(req.body.username);
      const displayName = parseDisplayName(req.body.displayName);
      const email = parseEmail(req.body.email);
      const user = await getUser(req.userId!);
      const newSignIn = username !== user.username || email !== user.email;
      if (newSignIn && user.password_hash !== null) await requireCurrentPassword(req);

      await transaction(async (db) => {
        await requireUnused(db, { username, email }, user.id);
        await db.query(
          `UPDATE users SET username = $1, display_name = $2, email = $3::varchar,
             email_verified = email_verified AND email IS NOT DISTINCT FROM $3::varchar
           WHERE id = $4`,
          [username, displayName, email, user.id]
        );
      });
      res.json(createResponse(formatUser(await getUser(user.id))));
    })
  );

  /** PUT /api/auth/update-username */
  router.put(
    '/update-username',
    authenticate,
    limitPasswords,
    asyncHandler(async (req: AuthRequest, res: Response) => {
      const newUsername = parseUsername(req.body.newUsername, 'newUsername');
      await requireCurrentPassword(req);
      await requireUnused(pool, { username: newUsername }, req.userId);
      await query('UPDATE users SET username = $1 WHERE id = $2', [newUsername, req.userId]);
      res.json(createResponse({ message: 'Username updated successfully' }));
    })
  );

  /**
   * PUT /api/auth/update-password
   * Ends the user's other sessions. Send `refreshToken` to keep this one.
   */
  router.put(
    '/update-password',
    authenticate,
    limitPasswords,
    asyncHandler(async (req: AuthRequest, res: Response) => {
      const newPassword = validateRequired(req.body.newPassword, 'newPassword');
      requireStrongPassword(newPassword, 'newPassword');
      const checked = await requireCurrentPassword(req);

      const passwordHash = await hashPassword(newPassword);
      const keep = typeof req.body.refreshToken === 'string' ? req.body.refreshToken : undefined;
      await transaction(async (db) => {
        const changed = await db.query('UPDATE users SET password_hash = $1 WHERE id = $2 AND password_hash = $3', [
          passwordHash,
          req.userId,
          checked,
        ]);
        if (!changed.rowCount) throw new ConflictError('Your password was changed somewhere else meanwhile.');
        await endUserSessions(db, req.userId!, keep);
      });
      rememberDevice(req, res, req.userId!, passwordHash);
      res.json(createResponse({ message: 'Password updated successfully' }));
    })
  );

  return router;
}
