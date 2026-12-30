/**
 * Data export: all data for the authenticated user as a ZIP (JSON + HTML + attachment files).
 */

import { Router } from 'express';
import type { Response } from 'express';
import { ZipArchive } from 'archiver';
import { query } from '../db/connection.js';
import { getExportablePersonIds } from '../features/families/service/family-access.js';
import { existingPath, type FileKind } from '../features/files/service/files.js';
import { today } from '../features/shared/service/records.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { asyncHandler, ForbiddenError } from '../middleware/error-handler.js';

const router = Router();
router.use(authenticate);

type ExportRow = Record<string, unknown>;

async function rowsFor(sql: string, personIds: number[]): Promise<ExportRow[]> {
  return (await query<ExportRow>(sql, [personIds])).rows;
}

/** GET /api/export: a ZIP with data.json, export.html, attachments/ and avatars/. */
router.get(
  '/',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const personIds = await getExportablePersonIds(req.userId!);
    if (personIds.length === 0) {
      throw new ForbiddenError('There is nobody you can export. Only owners and parents can export a family.');
    }

    const [people, visits, illnesses, measurements, medicalEvents, attachments] = await Promise.all([
      rowsFor('SELECT * FROM people WHERE id = ANY($1::int[]) ORDER BY name', personIds),
      rowsFor(
        `SELECT v.*, ARRAY(SELECT vi.illness_type::text FROM visit_illnesses vi WHERE vi.visit_id = v.id) AS illnesses
         FROM visits v WHERE v.person_id = ANY($1::int[]) ORDER BY v.visit_date DESC`,
        personIds
      ),
      rowsFor(
        `SELECT i.*, ARRAY(SELECT t.illness_type::text FROM illness_illness_types t WHERE t.illness_id = i.id) AS illness_types
         FROM illnesses i WHERE i.person_id = ANY($1::int[]) ORDER BY i.start_date DESC`,
        personIds
      ),
      rowsFor('SELECT * FROM measurements WHERE person_id = ANY($1::int[]) ORDER BY measurement_date DESC', personIds),
      rowsFor('SELECT * FROM medical_events WHERE person_id = ANY($1::int[]) ORDER BY start_date DESC', personIds),
      rowsFor(
        `SELECT 'person' AS belongs_to, person_id AS owner_id, id, original_filename, stored_filename, file_type, file_size, created_at
           FROM person_attachments WHERE person_id = ANY($1::int[])
         UNION ALL
         SELECT 'visit', visit_id, a.id, original_filename, stored_filename, file_type, file_size, a.created_at
           FROM visit_attachments a JOIN visits v ON v.id = a.visit_id WHERE v.person_id = ANY($1::int[])
         UNION ALL
         SELECT 'measurement', measurement_id, a.id, original_filename, stored_filename, file_type, file_size, a.created_at
           FROM measurement_attachments a JOIN measurements m ON m.id = a.measurement_id WHERE m.person_id = ANY($1::int[])`,
        personIds
      ),
    ]);
    const data = {
      exported_at: new Date().toISOString(),
      people,
      visits,
      illnesses,
      measurements,
      medical_events: medicalEvents,
      attachments,
    };

    const zip = new ZipArchive({ zlib: { level: 6 } });
    // The download has started by then, so cut it off rather than leave a ZIP that looks complete.
    zip.on('error', (error: Error) => res.destroy(error));
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="trajectory-export-${today()}.zip"`);
    zip.pipe(res);
    zip.append(JSON.stringify(data, null, 2), { name: 'data.json' });
    zip.append(buildExportHtml(data), { name: 'export.html' });

    const addFile = async (kind: FileKind, name: unknown) => {
      const file = typeof name === 'string' ? await existingPath(kind, name) : null;
      if (file) zip.file(file, { name: `${kind}s/${name}` });
    };
    for (const attachment of attachments) await addFile('attachment', attachment.stored_filename);
    for (const person of people) await addFile('avatar', person.avatar);
    await zip.finalize();
  })
);

function buildExportHtml(data: { people: ExportRow[]; visits: ExportRow[]; illnesses: ExportRow[]; exported_at: string }): string {
  const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const rows = (arr: ExportRow[], keys: string[]) =>
    arr.map((r) => '<tr>' + keys.map((k) => `<td>${esc(r[k])}</td>`).join('') + '</tr>').join('');

  let body = `<h1>Trajectory export</h1><p>Exported at ${esc(data.exported_at)}</p>`;
  body += `<h2>People (${data.people.length})</h2><table border="1"><tr><th>id</th><th>name</th><th>date_of_birth</th><th>gender</th></tr>`;
  body += rows(data.people, ['id', 'name', 'date_of_birth', 'gender']);
  body += '</table>';
  body += `<h2>Visits (${data.visits.length})</h2><table border="1"><tr><th>id</th><th>person_id</th><th>visit_date</th><th>visit_type</th><th>notes</th></tr>`;
  body += rows(data.visits, ['id', 'person_id', 'visit_date', 'visit_type', 'notes']);
  body += '</table>';
  body += `<h2>Illnesses (${data.illnesses.length})</h2><table border="1"><tr><th>id</th><th>person_id</th><th>illness_types</th><th>start_date</th><th>notes</th></tr>`;
  body += rows(data.illnesses, ['id', 'person_id', 'illness_types', 'start_date', 'notes']);
  body += '</table>';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Trajectory export</title></head><body>${body}</body></html>`;
}

export default router;
