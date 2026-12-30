/**
 * Invite accept route
 * Authenticated user accepts a family invite by token.
 */

import { Router, Response, NextFunction } from 'express';
import { transaction } from '../db/connection.js';
import { authenticate, type AuthRequest } from '../middleware/auth.js';
import { joinWithInvite } from '../features/families/service/membership.js';
import { BadRequestError, ConflictError } from '../middleware/error-handler.js';
import { createResponse } from '../types/api.js';

export const invitesRouter = Router();

invitesRouter.use(authenticate);

/**
 * POST /api/invites/accept
 * Accept a family invite with the given token. Adds the authenticated user to the family.
 */
invitesRouter.post(
  '/accept',
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      const token = typeof req.body.token === 'string' ? req.body.token.trim() : '';
      if (!token) {
        throw new BadRequestError('Token is required');
      }

      const joined = await transaction(async (db) => {
        const family = await joinWithInvite(db, req.userId!, token);
        if (!family) {
          throw new BadRequestError('This invite has expired or was already used. Ask for a new one.');
        }
        if (family.already_member) throw new ConflictError('You are already a member of this family');
        return family;
      });

      res.json(
        createResponse({
          success: true,
          family_id: joined.family_id,
          family_name: joined.family_name,
          role: joined.role,
        })
      );
    } catch (error) {
      next(error);
    }
  }
);
