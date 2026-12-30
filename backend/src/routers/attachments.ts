/**
 * Files attached to a person, a visit or a measurement.
 *
 * The three kinds have a table each but share one id sequence, so an attachment
 * id is unique across all of them.
 */

import { Router } from 'express';
import type { NextFunction, Response } from 'express';
import { query } from '../db/connection.js';
import { deleteFiles, existingPath, receiveFile } from '../features/files/service/files.js';
import { requirePersonAccess, requirePersonEdit } from '../features/families/service/family-access.js';
import { recordAuditEvent } from '../features/shared/service/audit.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { asyncHandler, NotFoundError } from '../middleware/error-handler.js';
import { validateOptionalString, validatePositiveInteger, validateRequired } from '../middleware/validation.js';
import { createResponse } from '../types/api.js';

interface Owner {
  /** Path segment: /api/<path>/:ownerId/attachments */
  path: 'people' | 'visits' | 'measurements';
  label: string;
  table: string;
  column: string;
  personSql: string;
}

const OWNERS: Owner[] = [
  {
    path: 'people',
    label: 'Person',
    table: 'person_attachments',
    column: 'person_id',
    personSql: 'SELECT id AS person_id FROM people WHERE id = $1',
  },
  {
    path: 'visits',
    label: 'Visit',
    table: 'visit_attachments',
    column: 'visit_id',
    personSql: 'SELECT person_id FROM visits WHERE id = $1',
  },
  {
    path: 'measurements',
    label: 'Measurement',
    table: 'measurement_attachments',
    column: 'measurement_id',
    personSql: 'SELECT person_id FROM measurements WHERE id = $1',
  },
];

interface AttachmentRow {
  id: number;
  original_filename: string;
  stored_filename: string;
  file_type: string;
  file_size: number;
  created_at: Date;
  document_type?: string;
}

type FoundAttachment = AttachmentRow & { source: string; person_id: number };

const FIND_ATTACHMENT = `
  SELECT a.*, p.person_id FROM (
    SELECT id, original_filename, stored_filename, file_type, person_id AS owner_id, 'person_attachments' AS source
      FROM person_attachments WHERE id = $1
    UNION ALL
    SELECT id, original_filename, stored_filename, file_type, visit_id, 'visit_attachments'
      FROM visit_attachments WHERE id = $1
    UNION ALL
    SELECT id, original_filename, stored_filename, file_type, measurement_id, 'measurement_attachments'
      FROM measurement_attachments WHERE id = $1
  ) a
  CROSS JOIN LATERAL (
    SELECT CASE a.source
      WHEN 'person_attachments' THEN a.owner_id
      WHEN 'visit_attachments' THEN (SELECT person_id FROM visits WHERE id = a.owner_id)
      ELSE (SELECT person_id FROM measurements WHERE id = a.owner_id)
    END AS person_id
  ) p`;

async function findAttachment(idParam: string): Promise<FoundAttachment> {
  const id = validatePositiveInteger(idParam, 'id');
  const result = await query<FoundAttachment>(FIND_ATTACHMENT, [id]);
  if (result.rows.length === 0) throw new NotFoundError('Attachment');
  return result.rows[0];
}

export const attachmentsRouter = Router();
attachmentsRouter.use(authenticate);

for (const owner of OWNERS) {
  const format = (row: AttachmentRow, ownerId: number) => ({
    id: row.id,
    [owner.column]: ownerId,
    ...(row.document_type !== undefined ? { document_type: row.document_type } : {}),
    original_filename: row.original_filename,
    file_type: row.file_type,
    file_size: row.file_size,
    created_at: row.created_at.toISOString(),
  });

  const authorize = (check: typeof requirePersonAccess) =>
    asyncHandler(async (req: AuthRequest, _res: Response, next: NextFunction) => {
      const ownerId = validatePositiveInteger(req.params.ownerId, 'id');
      const found = await query<{ person_id: number }>(owner.personSql, [ownerId]);
      await check(req.userId!, found.rows[0]?.person_id, owner.label);
      next();
    });

  /** GET /api/{people,visits,measurements}/:ownerId/attachments */
  attachmentsRouter.get(
    `/${owner.path}/:ownerId/attachments`,
    authorize(requirePersonAccess),
    asyncHandler(async (req: AuthRequest, res: Response) => {
      const ownerId = Number(req.params.ownerId);
      const result = await query<AttachmentRow>(
        `SELECT * FROM ${owner.table} WHERE ${owner.column} = $1 ORDER BY created_at DESC, id DESC`,
        [ownerId]
      );
      res.json(createResponse(result.rows.map((row) => format(row, ownerId))));
    })
  );

  /** POST /api/{people,visits,measurements}/:ownerId/attachments: form field `file`. */
  attachmentsRouter.post(
    `/${owner.path}/:ownerId/attachments`,
    authorize(requirePersonEdit),
    receiveFile('attachment', 'file'),
    asyncHandler(async (req: AuthRequest, res: Response) => {
      const ownerId = Number(req.params.ownerId);
      const file = req.file!;
      try {
        const values: Record<string, unknown> = {
          [owner.column]: ownerId,
          original_filename: file.originalname.slice(0, 255),
          stored_filename: file.filename,
          file_type: file.mimetype,
          file_size: file.size,
        };
        if (owner.path === 'people') {
          values.document_type = validateOptionalString(req.body.document_type) ?? 'vaccine_report';
        }
        const columns = Object.keys(values);
        const result = await query<AttachmentRow>(
          `INSERT INTO ${owner.table} (${columns.join(', ')})
           VALUES (${columns.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING *`,
          Object.values(values)
        );
        if (owner.path === 'visits') {
          await recordAuditEvent({
            entityType: 'visit',
            entityId: ownerId,
            userId: req.userId!,
            action: 'updated',
            changes: {},
            summary: `Document uploaded: ${file.originalname}`,
          });
        }
        res.status(201).json(createResponse(format(result.rows[0], ownerId)));
      } catch (error) {
        await deleteFiles('attachment', [file.filename]);
        throw error;
      }
    })
  );
}

/** GET /api/attachments/:id: the file itself. */
attachmentsRouter.get(
  '/attachments/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const attachment = await findAttachment(req.params.id);
    await requirePersonAccess(req.userId!, attachment.person_id, 'Attachment');
    const file = await existingPath('attachment', attachment.stored_filename);
    if (!file) throw new NotFoundError('File');

    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.setHeader('Content-Type', attachment.file_type);
    res.setHeader(
      'Content-Disposition',
      `inline; filename*=UTF-8''${encodeURIComponent(attachment.original_filename)}`
    );
    res.sendFile(file, { cacheControl: false });
  })
);

/** PUT /api/attachments/:id: rename. Body: { original_filename } */
attachmentsRouter.put(
  '/attachments/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const attachment = await findAttachment(req.params.id);
    await requirePersonEdit(req.userId!, attachment.person_id, 'Attachment');
    const name = validateRequired(req.body.original_filename, 'original_filename');
    await query(`UPDATE ${attachment.source} SET original_filename = $1 WHERE id = $2`, [name, attachment.id]);
    res.json(createResponse({ success: true }));
  })
);

/** DELETE /api/attachments/:id */
attachmentsRouter.delete(
  '/attachments/:id',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const attachment = await findAttachment(req.params.id);
    await requirePersonEdit(req.userId!, attachment.person_id, 'Attachment');
    await query(`DELETE FROM ${attachment.source} WHERE id = $1`, [attachment.id]);
    await deleteFiles('attachment', [attachment.stored_filename]);
    res.status(204).send();
  })
);
