/**
 * /api/me/* — the signed-in user's own photo, own record, and deleting their account.
 *
 * The "self-record" prompt fires on first login when the user has no people row
 * with user_id = users.id. Either accepts the profile (creating the self-row) or
 * dismisses it (sets users.self_record_prompt_dismissed = TRUE so we don't re-prompt).
 */

import express from 'express';
import type { Response } from 'express';
import { pool, query, transaction } from '../db/connection.js';
import { deleteAccount, deleteStoredFiles, planDeletion } from '../features/auth/service/accounts.js';
import { deleteFiles, receiveFile } from '../features/files/service/files.js';
import { createAuthLimiters } from '../middleware/rate-limit.js';
import { requireCurrentPassword } from './auth.js';
import { ConflictError, ForbiddenError } from '../middleware/error-handler.js';
import {
  validateRequired,
  validateEnum,
  validatePositiveInteger,
} from '../middleware/validation.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/error-handler.js';
import { createResponse } from '../types/api.js';
import { validateBirthDate } from '../features/shared/service/records.js';
import { canEditFamily, createSelfRecordForUser } from '../features/families/service/family-access.js';

export const meRouter = express.Router();

meRouter.use(authenticate);

const GENDER_VALUES = ['male', 'female'] as const;

/**
 * POST /api/me/self-record
 * Body: { name, date_of_birth (YYYY-MM-DD), gender ('male' | 'female'), family_id? }
 * Creates the authenticated user's self-record row. 409 if one already exists.
 *
 * Atomic via people_user_id_unique + ON CONFLICT inside
 * createSelfRecordForUser, so racing requests from the same user always
 * resolve to one inserted row + one 409.
 */
meRouter.post(
  '/self-record',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const userId = req.userId!;

    const name = validateRequired(req.body?.name, 'name');
    const date_of_birth = validateBirthDate(req.body?.date_of_birth);
    const gender = validateEnum(req.body?.gender, 'gender', GENDER_VALUES);

    const familyId = req.body?.family_id == null ? undefined : validatePositiveInteger(req.body.family_id, 'family_id');
    if (familyId !== undefined && !(await canEditFamily(userId, familyId))) {
      throw new ForbiddenError('You do not have permission to add people to this family.');
    }

    const personId = await createSelfRecordForUser(userId, { name, date_of_birth, gender }, familyId);

    if (personId == null) {
      // ON CONFLICT path: the row already existed. Mark the prompt dismissed
      // anyway so the client stops showing it on next /api/auth/me refresh.
      await query(
        'UPDATE users SET self_record_prompt_dismissed = TRUE WHERE id = $1',
        [userId]
      );
      throw new ConflictError('Self-record already exists');
    }

    // Mark the prompt as handled.
    await query(
      'UPDATE users SET self_record_prompt_dismissed = TRUE WHERE id = $1',
      [userId]
    );

    res.status(201).json(createResponse({ personId }));
  })
);

/**
 * POST /api/me/self-record/dismiss
 * Mark the self-record prompt as dismissed for the current user. Idempotent.
 */
meRouter.post(
  '/self-record/dismiss',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    await query(
      'UPDATE users SET self_record_prompt_dismissed = TRUE WHERE id = $1',
      [req.userId!]
    );
    res.json(createResponse({ dismissed: true }));
  })
);

/** Point the user at a new photo, or none, and delete the file it replaces. */
async function replaceAvatar(userId: number, filename: string | null): Promise<void> {
  const previous = await query<{ avatar: string | null }>(
    `UPDATE users u SET avatar = $1 FROM (SELECT id, avatar FROM users WHERE id = $2 FOR UPDATE) old
     WHERE u.id = old.id RETURNING old.avatar`,
    [filename, userId]
  );
  const old = previous.rows[0]?.avatar;
  if (old) await deleteFiles('avatar', [old]);
}

/** POST /api/me/avatar: form field `avatar`. */
meRouter.post(
  '/avatar',
  receiveFile('avatar', 'avatar'),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { filename } = req.file!;
    try {
      await replaceAvatar(req.userId!, filename);
    } catch (error) {
      await deleteFiles('avatar', [filename]);
      throw error;
    }
    res.json(createResponse({ avatar: filename }));
  })
);

/** DELETE /api/me/avatar */
meRouter.delete(
  '/avatar',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    await replaceAvatar(req.userId!, null);
    res.status(204).send();
  })
);

/** GET /api/me/deletion: what deleting the account would take along. */
meRouter.get(
  '/deletion',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    res.json(createResponse(await planDeletion(pool, req.userId!)));
  })
);

/** DELETE /api/me: { currentPassword }, which only accounts without a password leave out. */
meRouter.delete(
  '/',
  createAuthLimiters(),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const user = await query<{ has_password: boolean }>('SELECT password_hash IS NOT NULL AS has_password FROM users WHERE id = $1', [
      req.userId,
    ]);
    if (user.rows[0]?.has_password) await requireCurrentPassword(req);
    await deleteStoredFiles(await transaction((db) => deleteAccount(db, req.userId!)));
    res.status(204).send();
  })
);
