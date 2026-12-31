/**
 * Profile photos, and the default picture for people without one.
 */

import { Router } from 'express';
import type { NextFunction, Request, Response } from 'express';
import path from 'path';
import { query } from '../db/connection.js';
import { deleteFiles, existingPath, receiveFile } from '../features/files/service/files.js';
import { canEditPersonIdentity, requirePersonAccess } from '../features/families/service/family-access.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { asyncHandler, ForbiddenError, NotFoundError } from '../middleware/error-handler.js';
import { validatePositiveInteger } from '../middleware/validation.js';
import { createResponse } from '../types/api.js';

const DEFAULT_COLORS: Record<string, string> = {
  'default-boy.svg': '#4A90E2',
  'default-girl.svg': '#E91E63',
};

function defaultAvatar(color: string): string {
  return `<svg width="200" height="200" viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
  <circle cx="100" cy="100" r="100" fill="${color}"/>
  <circle cx="100" cy="80" r="35" fill="#FFFFFF"/>
  <ellipse cx="100" cy="140" rx="50" ry="40" fill="#FFFFFF"/>
</svg>`;
}

/** Mounted at /api/avatars */
export const avatarFilesRouter = Router();

avatarFilesRouter.get('/:filename', (req: Request, res: Response, next: NextFunction) => {
  const color = DEFAULT_COLORS[req.params.filename];
  if (!color) return next();
  res.setHeader('Cache-Control', 'public, max-age=86400');
  return res.type('image/svg+xml').send(defaultAvatar(color));
});

avatarFilesRouter.get(
  '/:filename',
  authenticate,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { filename } = req.params;
    if (!(await isVisibleAccountPhoto(req.userId!, filename))) {
      const person = await query<{ id: number }>('SELECT id FROM people WHERE avatar = $1', [filename]);
      await requirePersonAccess(req.userId!, person.rows[0]?.id, 'Avatar');
    }
    const file = await existingPath('avatar', filename);
    if (!file) throw new NotFoundError('Avatar');

    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.type(path.extname(filename));
    res.sendFile(file, { cacheControl: false });
  })
);

/** An account's own photo is for its owner, the people in their families, and instance admins. */
async function isVisibleAccountPhoto(viewerId: number, filename: string): Promise<boolean> {
  const visible = await query(
    `SELECT 1 FROM users u JOIN users viewer ON viewer.id = $1
     WHERE u.avatar = $2 AND (u.id = viewer.id OR viewer.is_instance_admin OR EXISTS (
       SELECT 1 FROM family_members mine JOIN family_members theirs ON theirs.family_id = mine.family_id
       WHERE mine.user_id = viewer.id AND theirs.user_id = u.id))`,
    [viewerId, filename]
  );
  return visible.rows.length > 0;
}

/** Mounted at /api/people */
export const personAvatarRouter = Router();

const authorizeAvatarChange = asyncHandler(async (req: AuthRequest, _res: Response, next: NextFunction) => {
  const personId = validatePositiveInteger(req.params.personId, 'personId');
  await requirePersonAccess(req.userId!, personId, 'Person');
  if (!(await canEditPersonIdentity(req.userId!, personId))) {
    throw new ForbiddenError("You do not have permission to change this person's photo.");
  }
  next();
});

/** Point the person at a new photo, or none, and delete the file it replaces. */
async function replaceAvatar(personId: number, filename: string | null): Promise<void> {
  const previous = await query<{ avatar: string | null }>(
    `UPDATE people p SET avatar = $1 FROM (SELECT id, avatar FROM people WHERE id = $2 FOR UPDATE) old
     WHERE p.id = old.id RETURNING old.avatar`,
    [filename, personId]
  );
  const old = previous.rows[0]?.avatar;
  if (old) await deleteFiles('avatar', [old]);
}

/** POST /api/people/:personId/avatar: form field `avatar`. */
personAvatarRouter.post(
  '/:personId/avatar',
  authenticate,
  authorizeAvatarChange,
  receiveFile('avatar', 'avatar'),
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { filename } = req.file!;
    try {
      await replaceAvatar(Number(req.params.personId), filename);
    } catch (error) {
      await deleteFiles('avatar', [filename]);
      throw error;
    }
    res.json(createResponse({ avatar: filename }));
  })
);

/** DELETE /api/people/:personId/avatar */
personAvatarRouter.delete(
  '/:personId/avatar',
  authenticate,
  authorizeAvatarChange,
  asyncHandler(async (req: AuthRequest, res: Response) => {
    await replaceAvatar(Number(req.params.personId), null);
    res.status(204).send();
  })
);
