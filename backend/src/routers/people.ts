/**
 * People routes
 * All endpoints require auth; data is scoped to the user's family (people they can access).
 */

import express from 'express';
import type { Response, NextFunction } from 'express';
import { pool, query, transaction } from '../db/connection.js';
import { deleteAuditHistory, getAuditHistory, recordAuditEvent } from '../features/shared/service/audit.js';
import { validateBirthDate } from '../features/shared/service/records.js';
import { attachmentFilesOf, deleteFiles } from '../features/files/service/files.js';
import type { PersonRow, CreatePersonInput, Gender } from '../types/database.js';
import { NotFoundError, ValidationError, ForbiddenError } from '../middleware/error-handler.js';
import {
  validateRequired,
  validateOptionalString,
  validateDate,
  validateOptionalNumber,
  validateWeightOunces,
  validatePositiveInteger,
} from '../middleware/validation.js';
import { parsePaginationParams } from '../middleware/query-parser.js';
import { createResponse, createPaginatedResponse } from '../types/api.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import {
  getFamilyIdsForUser,
  getOrCreateDefaultFamilyForUser,
  requirePersonAccess,
  canEditFamily,
  getFamilyRole,
  canEditPersonIdentity,
  canDeletePerson,
} from '../features/families/service/family-access.js';

export const peopleRouter = express.Router();

peopleRouter.use(authenticate);

/**
 * GET /api/people
 * Get people the user can access (their family's people), with pagination.
 */
peopleRouter.get('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const userId = req.userId!;
    const familyIds = await getFamilyIdsForUser(userId);
    const pagination = parsePaginationParams(req.query);

    if (familyIds.length === 0) {
      return res.json(createPaginatedResponse([], 0, pagination));
    }

    const countResult = await query<{ count: string }>(
      'SELECT COUNT(*) as count FROM people WHERE family_id = ANY($1::int[])',
      [familyIds]
    );
    const total = parseInt(countResult.rows[0].count);

    const result = await query<PersonRow>(
      'SELECT * FROM people WHERE family_id = ANY($1::int[]) ORDER BY name ASC LIMIT $2 OFFSET $3',
      [familyIds, pagination.limit, pagination.offset]
    );

    const people = result.rows.map(formatPersonForResponse);
    return res.json(createPaginatedResponse(people, total, pagination));
  } catch (error) {
    return next(error);
  }
});

/**
 * GET /api/people/:id
 * Get a single person by ID (only if user can access).
 */
peopleRouter.get('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const id = validatePositiveInteger(req.params.id, 'id');
    await requirePersonAccess(req.userId!, id, 'Person');

    const result = await query<PersonRow>(
      'SELECT * FROM people WHERE id = $1',
      [id]
    );

    if (result.rows.length === 0) {
      throw new NotFoundError('Person');
    }

    res.json(createResponse(formatPersonForResponse(result.rows[0])));
  } catch (error) {
    next(error);
  }
});

/** GET /api/people/:id/history?page&limit: moves between families. */
peopleRouter.get('/:id/history', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const id = validatePositiveInteger(req.params.id, 'id');
    await requirePersonAccess(req.userId!, id, 'Person');
    res.json(await getAuditHistory('person', id, req.query));
  } catch (error) {
    next(error);
  }
});

/**
 * POST /api/people
 * Create a new person. Optional body.family_id: create in that family (user must be owner/parent).
 * If omitted, uses default (first owner) family.
 */
peopleRouter.post('/', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const gender = validateRequired(req.body.gender, 'gender') as Gender;
    if (!['male', 'female'].includes(gender)) {
      throw new ValidationError('gender must be male or female');
    }

    let familyId: number;
    if (req.body.family_id !== undefined && req.body.family_id !== null) {
      const requestedFamilyId = validatePositiveInteger(req.body.family_id, 'family_id');
      if (!(await canEditFamily(req.userId!, requestedFamilyId))) {
        throw new ForbiddenError('You do not have permission to add people to this family.');
      }
      familyId = requestedFamilyId;
    } else {
      familyId = await getOrCreateDefaultFamilyForUser(req.userId!);
      if (!(await canEditFamily(req.userId!, familyId))) {
        throw new ForbiddenError('You do not have permission to add people to this family.');
      }
    }

    const input: CreatePersonInput = {
      name: validateRequired(req.body.name, 'name'),
      date_of_birth: validateBirthDate(req.body.date_of_birth),
      gender: gender,
      notes: validateOptionalString(req.body.notes),
      due_date: req.body.due_date ? validateDate(req.body.due_date, 'due_date') : null,
      birth_weight: validateOptionalNumber(req.body.birth_weight, 'birth_weight', 0),
      birth_weight_ounces: validateWeightOunces(req.body.birth_weight_ounces),
      birth_height: validateOptionalNumber(req.body.birth_height, 'birth_height', 0),
    };

    const result = await query<PersonRow>(
      `INSERT INTO people (family_id, name, date_of_birth, gender, notes, due_date, birth_weight, birth_weight_ounces, birth_height)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [familyId, input.name, input.date_of_birth, input.gender, input.notes, input.due_date, input.birth_weight, input.birth_weight_ounces, input.birth_height]
    );

    res.status(201).json(createResponse(formatPersonForResponse(result.rows[0])));
  } catch (error) {
    next(error);
  }
});

/**
 * PUT /api/people/:id
 * Update a person (only if user can access).
 */
peopleRouter.put('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const id = validatePositiveInteger(req.params.id, 'id');
    await requirePersonAccess(req.userId!, id, 'Person');
    if (!(await canEditPersonIdentity(req.userId!, id))) {
      throw new ForbiddenError('You do not have permission to edit this person.');
    }

    // Build dynamic update query based on provided fields
    const updates: string[] = [];
    const values: unknown[] = [];
    let paramCount = 1;

    // Move the person to another family. This can take someone's access away, so only
    // the owner of the family they leave may do it. Their records go with them.
    let move: { from: number; to: number } | null = null;
    if (req.body.family_id !== undefined && req.body.family_id !== null) {
      const destFamilyId = validatePositiveInteger(req.body.family_id, 'family_id');
      if (!(await canEditFamily(req.userId!, destFamilyId))) {
        throw new ForbiddenError('You do not have permission to move people into this family.');
      }
      // A self-record (people.user_id set) draws its access from its owner's
      // family_members membership, which does not travel with the person row —
      // moving it would strand the owner from their own data. Disallow for now;
      // moving one's own self-record between one's families is a follow-up.
      const current = await query<{ user_id: number | null; family_id: number }>(
        'SELECT user_id, family_id FROM people WHERE id = $1',
        [id]
      );
      if (current.rows.length === 0) throw new NotFoundError('Person');
      const { user_id: selfOf, family_id: from } = current.rows[0];
      if (selfOf != null) {
        throw new ValidationError('A personal (self) record cannot be moved to another family.');
      }
      if (from !== destFamilyId) {
        if ((await getFamilyRole(req.userId!, from)) !== 'owner') {
          throw new ForbiddenError('Only the owner of a family can move people out of it.');
        }
        move = { from, to: destFamilyId };
      }
      updates.push(`family_id = $${paramCount++}`);
      values.push(destFamilyId);
    }

    if (req.body.name !== undefined) {
      updates.push(`name = $${paramCount++}`);
      values.push(validateRequired(req.body.name, 'name'));
    }

    if (req.body.date_of_birth !== undefined) {
      updates.push(`date_of_birth = $${paramCount++}`);
      const born = validateBirthDate(req.body.date_of_birth);
      // Only a later birthday can leave records dated before it.
      const stranded = await query(
        `SELECT 1 FROM people p WHERE p.id = $1 AND p.date_of_birth < $2::date AND (
           EXISTS (SELECT 1 FROM visits WHERE person_id = p.id AND visit_date < $2::date)
           OR EXISTS (SELECT 1 FROM illnesses WHERE person_id = p.id AND start_date < $2::date))`,
        [id, born]
      );
      if (stranded.rows.length > 0) {
        throw new ValidationError('They have a visit or illness from before that birth date', 'date_of_birth');
      }
      values.push(born);
    }

    if (req.body.gender !== undefined) {
      const gender = validateRequired(req.body.gender, 'gender') as Gender;
      if (!['male', 'female'].includes(gender)) {
        throw new ValidationError('gender must be male or female');
      }
      updates.push(`gender = $${paramCount++}`);
      values.push(gender);
    }

    if (req.body.notes !== undefined) {
      updates.push(`notes = $${paramCount++}`);
      values.push(validateOptionalString(req.body.notes));
    }

    if (req.body.due_date !== undefined) {
      updates.push(`due_date = $${paramCount++}`);
      values.push(req.body.due_date ? validateDate(req.body.due_date, 'due_date') : null);
    }

    if (req.body.birth_weight !== undefined) {
      updates.push(`birth_weight = $${paramCount++}`);
      values.push(validateOptionalNumber(req.body.birth_weight, 'birth_weight', 0));
    }

    if (req.body.birth_weight_ounces !== undefined) {
      updates.push(`birth_weight_ounces = $${paramCount++}`);
      values.push(validateWeightOunces(req.body.birth_weight_ounces));
    }

    if (req.body.birth_height !== undefined) {
      updates.push(`birth_height = $${paramCount++}`);
      values.push(validateOptionalNumber(req.body.birth_height, 'birth_height', 0));
    }

    if (updates.length === 0) {
      throw new ValidationError('No fields to update');
    }

    values.push(id);

    const result = await transaction(async (db) => {
      const updated = await db.query<PersonRow>(
        `UPDATE people
         SET ${updates.join(', ')}
         WHERE id = $${paramCount}
         RETURNING *`,
        values
      );
      if (updated.rows.length === 0) {
        throw new NotFoundError('Person');
      }
      if (move) {
        const { rows } = await db.query<{ id: number; name: string }>('SELECT id, name FROM families WHERE id = ANY($1::int[])', [
          [move.from, move.to],
        ]);
        const nameOf = (familyId: number) => rows.find((family) => family.id === familyId)?.name ?? null;
        await recordAuditEvent(
          {
            entityType: 'person',
            entityId: id,
            userId: req.userId!,
            action: 'moved',
            changes: { family: { before: nameOf(move.from), after: nameOf(move.to) } },
          },
          db
        );
      }
      return updated;
    });

    res.json(createResponse(formatPersonForResponse(result.rows[0])));
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /api/people/:id
 * Delete a person and all their records. For the family's owner, or for your own record.
 */
peopleRouter.delete('/:id', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const id = validatePositiveInteger(req.params.id, 'id');
    await requirePersonAccess(req.userId!, id, 'Person');
    if (!(await canDeletePerson(req.userId!, id))) {
      throw new ForbiddenError('Only the owner of the family can delete someone. An adult deletes their own record.');
    }

    const files = await attachmentFilesOf(pool, { personId: id });
    const result = await transaction(async (db) => {
      const visits = await db.query<{ id: number }>('SELECT id FROM visits WHERE person_id = $1', [id]);
      const illnesses = await db.query<{ id: number }>('SELECT id FROM illnesses WHERE person_id = $1', [id]);
      await deleteAuditHistory(db, 'person', [id]);
      await deleteAuditHistory(db, 'visit', visits.rows.map((row) => row.id));
      await deleteAuditHistory(db, 'illness', illnesses.rows.map((row) => row.id));
      return db.query<{ avatar: string | null }>('DELETE FROM people WHERE id = $1 RETURNING avatar', [id]);
    });
    if (result.rows.length === 0) {
      throw new NotFoundError('Person');
    }
    const { avatar } = result.rows[0];
    await Promise.all([deleteFiles('attachment', files), deleteFiles('avatar', avatar ? [avatar] : [])]);

    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

/**
 * Format person row for API response
 * Converts dates to ISO strings
 */
function formatPersonForResponse(row: PersonRow) {
  const parseDecimal = (val: string | null): number | null => {
    if (val === null || val === undefined) return null;
    const parsed = typeof val === 'string' ? parseFloat(val) : val;
    return isNaN(parsed) ? null : parsed;
  };

  return {
    id: row.id,
    family_id: row.family_id,
    user_id: row.user_id,
    name: row.name,
    date_of_birth: row.date_of_birth,
    gender: row.gender,
    avatar: row.avatar,
    notes: row.notes,
    due_date: row.due_date,
    birth_weight: parseDecimal(row.birth_weight),
    birth_weight_ounces: row.birth_weight_ounces,
    birth_height: parseDecimal(row.birth_height),
    created_at: row.created_at.toISOString(),
    updated_at: row.updated_at.toISOString(),
  };
}
