/**
 * Authentication middleware
 * Verifies JWT tokens and attaches user info to request
 */

import type { Request, Response, NextFunction } from 'express';
import { verifyToken, type VerifiedToken } from '../features/auth/service/auth.js';
import { activeUser } from '../features/auth/service/sessions.js';
import { UnauthorizedError, ForbiddenError } from './error-handler.js';
import { getIsInstanceAdmin } from '../features/admin/service/instance-admin.js';

export interface AuthRequest extends Request {
  userId?: number;
  userEmail?: string;
  /** For the log. */
  username?: string;
  sessionId?: number;
}

export async function authenticate(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const rejected = new UnauthorizedError('Invalid or expired token');
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) return next(rejected);
  let token: VerifiedToken;
  try {
    token = verifyToken(authHeader.substring(7), false);
  } catch {
    return next(rejected);
  }
  try {
    // A failing database must not look like a sign-out, so only a clear "no" is a 401.
    const username = await activeUser(token.userId, token.sessionId);
    if (username === null) return next(rejected);
    req.username = username;
  } catch (error) {
    return next(error);
  }
  req.userId = token.userId;
  req.userEmail = token.email;
  req.sessionId = token.sessionId;
  next();
}

export async function requireInstanceAdmin(
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = req.userId;
    if (userId == null) {
      next(new UnauthorizedError('Authentication required'));
      return;
    }
    if (!(await getIsInstanceAdmin(userId))) {
      next(new ForbiddenError('Instance admin access required'));
      return;
    }
    next();
  } catch (error) {
    next(error);
  }
}
