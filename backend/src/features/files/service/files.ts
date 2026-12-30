/**
 * Uploaded files on disk: attachments and avatars.
 *
 * Every stored name is generated here. Names read back from the database are
 * still checked before they touch the filesystem, so a bad row can never reach
 * outside the upload folders.
 */

import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import multer from 'multer';
import type { RequestHandler } from 'express';
import type { Queryable } from '../../../db/connection.js';
import { AppError, ValidationError } from '../../../middleware/error-handler.js';

export type FileKind = 'attachment' | 'avatar';

const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
};

const KINDS = {
  attachment: {
    dir: () => process.env.UPLOAD_DIR || '/app/uploads',
    maxMegabytes: 10,
    extensions: { ...IMAGE_EXTENSIONS, 'application/pdf': '.pdf' } as Record<string, string>,
    allowed: 'JPEG, PNG, GIF, WebP or PDF',
  },
  avatar: {
    dir: () => process.env.AVATAR_DIR || '/app/avatars',
    maxMegabytes: 5,
    extensions: IMAGE_EXTENSIONS,
    allowed: 'JPEG, PNG, GIF or WebP',
  },
};

/** Absolute path of a stored file, or null if the name is not a plain file name. */
export function storedPath(kind: FileKind, name: string): string | null {
  if (!/^[\w-][\w.-]*$/.test(name)) return null;
  const dir = path.resolve(KINDS[kind].dir());
  const file = path.resolve(dir, name);
  return file.startsWith(dir + path.sep) ? file : null;
}

export async function existingPath(kind: FileKind, name: string): Promise<string | null> {
  const file = storedPath(kind, name);
  if (!file) return null;
  return fs.access(file).then(() => file, () => null);
}

/** Best effort: the database is the record of what exists, so a leftover file is only logged. */
export async function deleteFiles(kind: FileKind, names: string[]): Promise<void> {
  await Promise.all(
    names.map(async (name) => {
      const file = storedPath(kind, name);
      if (!file) return;
      await fs.rm(file, { force: true }).catch((error: Error) => console.error(`Could not delete ${name}: ${error.message}`));
    })
  );
}

/** Accept one file from form field `field`. Authorize the request before this runs. */
export function receiveFile(kind: FileKind, field: string): RequestHandler {
  const { dir, maxMegabytes, extensions, allowed } = KINDS[kind];
  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, done) => {
        fs.mkdir(dir(), { recursive: true }).then(() => done(null, dir()), (error: Error) => done(error, ''));
      },
      filename: (_req, file, done) => {
        const prefix = kind === 'avatar' ? 'avatar-' : '';
        done(null, `${prefix}${randomUUID()}${extensions[file.mimetype]}`);
      },
    }),
    defParamCharset: 'utf8',
    limits: { fileSize: maxMegabytes * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, done) => {
      if (file.mimetype in extensions) done(null, true);
      else done(new ValidationError(`That file type is not supported. Use ${allowed}.`));
    },
  }).single(field);

  return (req, res, next) => {
    upload(req, res, (error: unknown) => {
      if (error instanceof multer.MulterError) {
        next(
          error.code === 'LIMIT_FILE_SIZE'
            ? new AppError(413, `Files can be up to ${maxMegabytes} MB.`)
            : new ValidationError(error.message)
        );
      } else if (error) {
        next(error);
      } else if (!req.file) {
        next(new ValidationError('No file uploaded'));
      } else {
        next();
      }
    });
  };
}

/** Stored names of the attachments that a delete of these records will cascade to. */
export async function attachmentFilesOf(
  db: Queryable,
  owner: { personId: number } | { visitId: number } | { measurementId: number }
): Promise<string[]> {
  const byVisit = 'SELECT stored_filename FROM visit_attachments WHERE visit_id';
  const byMeasurement = 'SELECT stored_filename FROM measurement_attachments WHERE measurement_id';
  let sql: string;
  let id: number;
  if ('visitId' in owner) {
    sql = `${byVisit} = $1`;
    id = owner.visitId;
  } else if ('measurementId' in owner) {
    sql = `${byMeasurement} = $1`;
    id = owner.measurementId;
  } else {
    sql = `SELECT stored_filename FROM person_attachments WHERE person_id = $1
           UNION ALL ${byVisit} IN (SELECT id FROM visits WHERE person_id = $1)
           UNION ALL ${byMeasurement} IN (SELECT id FROM measurements WHERE person_id = $1)`;
    id = owner.personId;
  }
  const result = await db.query<{ stored_filename: string }>(sql, [id]);
  return result.rows.map((row) => row.stored_filename);
}
