/**
 * Admin routes: settings and logs. Instance admin only.
 */

import { Router, Request, Response, NextFunction } from 'express';
import { authenticate, requireInstanceAdmin, type AuthRequest } from '../middleware/auth.js';
import { getAdminConfig, updateAdminConfig } from '../features/admin/service/admin-config.js';
import { isRegistrationOpen, setRegistrationOpen } from '../features/auth/service/registration.js';
import { callbackUrl } from '../features/auth/service/oauth/addresses.js';
import { setInstanceSetting } from '../features/shared/service/instance-settings.js';
import { getLogBuffer, LogLevel } from '../middleware/error-logger.js';
import { createResponse } from '../types/api.js';
import { asyncHandler, BadRequestError } from '../middleware/error-handler.js';

export const adminRouter = Router();

adminRouter.use(authenticate);
adminRouter.use(requireInstanceAdmin);

async function currentConfig(req: Request) {
  return { ...getAdminConfig(), registration_open: await isRegistrationOpen(), sso_callback_url: callbackUrl(req) };
}

/** GET /api/admin/config */
adminRouter.get(
  '/config',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    res.json(createResponse(await currentConfig(req)));
  })
);

/** PUT /api/admin/config: { log_level?: 'info' | 'debug', registration_open?: boolean } */
adminRouter.put(
  '/config',
  asyncHandler(async (req: AuthRequest, res: Response) => {
    const { log_level, registration_open } = req.body as { log_level?: unknown; registration_open?: unknown };
    if (log_level !== undefined && log_level !== 'info' && log_level !== 'debug') {
      throw new BadRequestError('log_level must be "info" or "debug"');
    }
    if (registration_open !== undefined && typeof registration_open !== 'boolean') {
      throw new BadRequestError('registration_open must be true or false');
    }
    if (log_level) {
      await setInstanceSetting('log_level', log_level);
      updateAdminConfig({ log_level });
    }
    if (registration_open !== undefined) await setRegistrationOpen(registration_open);
    res.json(createResponse(await currentConfig(req)));
  })
);

const LOG_LEVEL_MAP: Record<string, LogLevel> = {
  error: LogLevel.ERROR,
  warn: LogLevel.WARN,
  info: LogLevel.INFO,
  debug: LogLevel.DEBUG,
};

/**
 * GET /api/admin/logs
 * Query: level[] (info, debug, warn, error), limit (default 100), offset (default 0).
 */
adminRouter.get('/logs', (req: Request, res: Response, next: NextFunction) => {
  try {
    const levelParam = req.query.level;
    const levels: LogLevel[] = [];
    if (levelParam !== undefined) {
      const arr = Array.isArray(levelParam) ? levelParam : [levelParam];
      for (const v of arr) {
        const s = String(v).toLowerCase();
        if (s in LOG_LEVEL_MAP) {
          levels.push(LOG_LEVEL_MAP[s]);
        }
      }
    }
    const limit = Math.min(Math.max(1, parseInt(String(req.query.limit || 100), 10) || 100), 500);
    const offset = Math.max(0, parseInt(String(req.query.offset || 0), 10) || 0);
    const { entries, total } = getLogBuffer({
      levels: levels.length > 0 ? levels : undefined,
      limit,
      offset,
    });
    res.json(
      createResponse({
        entries,
        total,
        limit,
        offset,
      })
    );
  } catch (error) {
    next(error);
  }
});
