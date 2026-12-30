/**
 * Illnesses, tracked on their own or linked to a visit.
 */

import { Router } from 'express';
import type { Response } from 'express';
import { transaction } from '../db/connection.js';
import { getAccessiblePersonIds, requirePersonAccess, requirePersonEdit } from '../features/families/service/family-access.js';
import {
  findIllnesses,
  getIllness,
  lockIllness,
  parseIllnessFields,
  saveIllness,
} from '../features/illnesses/service/illnesses.js';
import { deleteAuditHistory, getAuditHistory, recordAuditEvent } from '../features/shared/service/audit.js';
import { buildFieldDiff } from '../features/shared/service/field-diff.js';
import { parsePersonFilter, parseWindow, requireCurrentVersion } from '../features/shared/service/records.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { asyncHandler, ValidationError } from '../middleware/error-handler.js';
import { parseDateRange } from '../middleware/query-parser.js';
import { validateEnum, validatePositiveInteger } from '../middleware/validation.js';
import { createResponse } from '../types/api.js';
import { ILLNESS_TYPES, type Illness } from '../types/database.js';

const router = Router();
router.use(authenticate);

async function loadIllness(req: AuthRequest, check: typeof requirePersonAccess): Promise<Illness> {
  const illness = await getIllness(validatePositiveInteger(req.params.id, 'id'));
  await check(req.userId!, illness.person_id, 'Illness');
  return illness;
}

/** GET /api/illnesses?person_id&illness_type&start_date&end_date&limit&offset */
router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const personId = parsePersonFilter(req.query);
    const accessible = await getAccessiblePersonIds(req.userId!);
    const range = parseDateRange(req.query);
    const illnesses = await findIllnesses(personId ? accessible.filter((id) => id === personId) : accessible, {
      illnessType: req.query.illness_type
        ? validateEnum(req.query.illness_type, 'illness_type', ILLNESS_TYPES)
        : undefined,
      startDate: range.start_date,
      endDate: range.end_date,
      ...parseWindow(req.query),
    });
    res.json(createResponse(illnesses));
  })
);

/** GET /api/illnesses/:id */
router.get(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    res.json(createResponse(await loadIllness(req, requirePersonAccess)));
  })
);

/** GET /api/illnesses/:id/history?page&limit */
router.get(
  '/:id/history',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const illness = await loadIllness(req, requirePersonAccess);
    res.json(await getAuditHistory('illness', illness.id, req.query));
  })
);

/** POST /api/illnesses */
router.post(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const personId = validatePositiveInteger(req.body.person_id, 'person_id');
    await requirePersonEdit(req.userId!, personId, 'Person');
    const fields = parseIllnessFields(req.body, { creating: true });
    const illness = await transaction((db) => saveIllness(db, personId, fields));
    res.status(201).json(createResponse(illness));
  })
);

/**
 * PUT /api/illnesses/:id
 * Only the fields that are sent change. Send the `updated_at` you loaded to get a
 * 409 instead of overwriting someone else's edit.
 */
router.put(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { id, person_id: personId } = await loadIllness(req, requirePersonEdit);
    const fields = parseIllnessFields(req.body, { creating: false });
    if (Object.keys(fields).length === 0) throw new ValidationError('No fields to update');

    const illness = await transaction(async (db) => {
      const { updated_at } = await lockIllness(db, id);
      requireCurrentVersion(updated_at, req.body.updated_at, 'This illness');
      const before = await getIllness(id, db);
      const saved = await saveIllness(db, personId, fields, before);
      const changes = buildFieldDiff({ ...before }, fields);
      if (Object.keys(changes).length > 0) {
        await recordAuditEvent(
          { entityType: 'illness', entityId: id, userId: req.userId!, action: 'updated', changes },
          db
        );
      }
      return saved;
    });
    res.json(createResponse(illness));
  })
);

/** DELETE /api/illnesses/:id: also removes its history. */
router.delete(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { id } = await loadIllness(req, requirePersonEdit);
    await transaction(async (db) => {
      await db.query('DELETE FROM illnesses WHERE id = $1', [id]);
      await deleteAuditHistory(db, 'illness', [id]);
    });
    res.status(204).send();
  })
);

export default router;
