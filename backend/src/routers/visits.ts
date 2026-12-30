/**
 * Visits: wellness, sick, injury, vision and dental.
 */

import { Router } from 'express';
import type { Response } from 'express';
import { pool, transaction } from '../db/connection.js';
import { getAccessiblePersonIds, requirePersonAccess, requirePersonEdit } from '../features/families/service/family-access.js';
import { attachmentFilesOf, deleteFiles } from '../features/files/service/files.js';
import { saveIllness } from '../features/illnesses/service/illnesses.js';
import { deleteAuditHistory, getAuditHistory, recordAuditEvent } from '../features/shared/service/audit.js';
import { buildFieldDiff } from '../features/shared/service/field-diff.js';
import { parsePersonFilter, parseWindow, requireCurrentVersion, today } from '../features/shared/service/records.js';
import { parseVisitFields } from '../features/visits/service/visit-fields.js';
import { findVisits, getVisit, lockVisit, saveVisit } from '../features/visits/service/visits.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { asyncHandler, ValidationError } from '../middleware/error-handler.js';
import {
  validateEnum,
  validateIllnessTypes,
  validateOptionalInteger,
  validatePositiveInteger,
} from '../middleware/validation.js';
import { createResponse } from '../types/api.js';
import { VISIT_TYPES, type Visit } from '../types/database.js';

const router = Router();
router.use(authenticate);

async function loadVisit(req: AuthRequest, check: typeof requirePersonAccess): Promise<Visit> {
  const visit = await getVisit(validatePositiveInteger(req.params.id, 'id'));
  await check(req.userId!, visit.person_id, 'Visit');
  return visit;
}

/** GET /api/visits?person_id&visit_type&future_only&limit&offset */
router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const personId = parsePersonFilter(req.query);
    const accessible = await getAccessiblePersonIds(req.userId!);
    const visits = await findVisits(personId ? accessible.filter((id) => id === personId) : accessible, {
      visitType: req.query.visit_type ? validateEnum(req.query.visit_type, 'visit_type', VISIT_TYPES) : undefined,
      after: req.query.future_only === 'true' ? today() : undefined,
      ...parseWindow(req.query),
    });
    res.json(createResponse(visits));
  })
);

/** GET /api/visits/:id */
router.get(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    res.json(createResponse(await loadVisit(req, requirePersonAccess)));
  })
);

/** GET /api/visits/:id/history?page&limit */
router.get(
  '/:id/history',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const visit = await loadVisit(req, requirePersonAccess);
    res.json(await getAuditHistory('visit', visit.id, req.query));
  })
);

/**
 * POST /api/visits
 * With `create_illness`, a sick visit also adds an illness with the same details.
 */
router.post(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const personId = validatePositiveInteger(req.body.person_id, 'person_id');
    await requirePersonEdit(req.userId!, personId, 'Person');

    const fields = parseVisitFields(req.body, { creating: true });
    const illnesses = validateIllnessTypes(req.body.illnesses, 'illnesses');
    const severity = validateOptionalInteger(req.body.illness_severity, 'illness_severity', 1, 10);

    // An appointment that has not happened yet can be saved without its outcome.
    if (fields.visit_date! <= today()) {
      if (fields.visit_type === 'sick' && illnesses.length === 0) {
        throw new ValidationError('A sick visit needs at least one illness', 'illnesses');
      }
      if (fields.visit_type === 'injury' && !fields.injury_type) {
        throw new ValidationError('An injury visit needs an injury type', 'injury_type');
      }
    }

    const visit = await transaction(async (db) => {
      const created = await saveVisit(db, personId, fields, illnesses);
      await recordAuditEvent(
        { entityType: 'visit', entityId: created.id, userId: req.userId!, action: 'created', changes: {}, summary: 'Visit created' },
        db
      );
      if (req.body.create_illness === true && created.visit_type === 'sick' && illnesses.length > 0) {
        await saveIllness(db, personId, {
          illness_types: illnesses,
          start_date: created.illness_start_date ?? created.visit_date,
          end_date: created.end_date,
          symptoms: created.symptoms,
          temperature: created.temperature,
          severity,
          visit_id: created.id,
          notes: created.notes,
        });
      }
      return created;
    });
    res.status(201).json(createResponse(visit));
  })
);

/**
 * PUT /api/visits/:id
 * Only the fields that are sent change. Send the `updated_at` you loaded to get a
 * 409 instead of overwriting someone else's edit.
 */
router.put(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { id, person_id: personId } = await loadVisit(req, requirePersonEdit);
    const fields = parseVisitFields(req.body, { creating: false });
    const illnesses =
      req.body.illnesses === undefined ? undefined : validateIllnessTypes(req.body.illnesses, 'illnesses');
    if (Object.keys(fields).length === 0 && !illnesses) {
      throw new ValidationError('No fields to update');
    }

    const visit = await transaction(async (db) => {
      const { updated_at } = await lockVisit(db, id);
      requireCurrentVersion(updated_at, req.body.updated_at, 'This visit');
      const before = await getVisit(id, db);
      const saved = await saveVisit(db, personId, fields, illnesses, before);
      const changes = buildFieldDiff({ ...before }, { ...fields, ...(illnesses ? { illnesses } : {}) });
      if (Object.keys(changes).length > 0) {
        await recordAuditEvent(
          { entityType: 'visit', entityId: id, userId: req.userId!, action: 'updated', changes },
          db
        );
      }
      return saved;
    });
    res.json(createResponse(visit));
  })
);

/** DELETE /api/visits/:id: also removes its documents and history. */
router.delete(
  '/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { id } = await loadVisit(req, requirePersonEdit);
    const files = await attachmentFilesOf(pool, { visitId: id });
    await transaction(async (db) => {
      await db.query('DELETE FROM visits WHERE id = $1', [id]);
      await deleteAuditHistory(db, 'visit', [id]);
    });
    await deleteFiles('attachment', files);
    res.status(204).send();
  })
);

export default router;
