/**
 * /api/me/* — endpoints scoped to the authenticated user's own profile state.
 *
 * Currently used for the "self-record" prompt that fires on first login when
 * the user has no people row with user_id = users.id. Either accepts the
 * profile (creating the self-row) or dismisses it (sets
 * users.self_record_prompt_dismissed = TRUE so we don't re-prompt).
 */

import express from 'express';
import type { Response } from 'express';
import { query } from '../db/connection.js';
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
