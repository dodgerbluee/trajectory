import express from 'express';
import helmet from 'helmet';
import path from 'path';
import { peopleRouter } from './routers/people.js';
import { attachmentsRouter } from './routers/attachments.js';
import { avatarFilesRouter, personAvatarRouter } from './routers/avatars.js';
import visitsRouter from './routers/visits.js';
import illnessesRouter from './routers/illnesses.js';
import { createAuthRouter } from './routers/auth.js';
import { oauthRouter } from './routers/oauth.js';
import { usersRouter } from './routers/users.js';
import { familiesRouter } from './routers/families.js';
import { invitesRouter } from './routers/invites.js';
import exportRouter from './routers/export.js';
import { adminRouter } from './routers/admin.js';
import { oauthAdminRouter } from './routers/oauth-admin.js';
import { meRouter } from './routers/me.js';
import { errorHandler } from './middleware/error-handler.js';
import { createRequestLimiter } from './middleware/rate-limit.js';
import { logRequests } from './middleware/error-logger.js';
import { authenticate } from './middleware/auth.js';
import { createResponse } from './types/api.js';
import { VERSION } from './version.js';

/**
 * TRUST_PROXY says how many reverse proxies sit in front of the app, so that
 * rate limits see the visitor's address and not the proxy's. It is off by default
 * because without a proxy anyone could forge the header it relies on.
 */
export function parseTrustProxy(value: string | undefined): number | string | false {
  const setting = value?.trim();
  if (!setting || setting === 'false' || setting === '0') return false;
  if (setting === 'true') return 1;
  return /^\d+$/.test(setting) ? Number(setting) : setting;
}

export function createApp(): express.Application {
  const app = express();
  app.set('trust proxy', parseTrustProxy(process.env.TRUST_PROXY));

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          workerSrc: ["'self'"],
          fontSrc: ["'self'", 'data:'],
          frameAncestors: ["'none'"],
          // Plain HTTP on a home network has to keep working.
          upgradeInsecureRequests: null,
        },
      },
      // HTTPS belongs to the reverse proxy, which knows about the other sites on the domain.
      strictTransportSecurity: false,
    })
  );
  // For Docker health checks and load balancers. The server only listens once the database is ready.
  app.get(['/health', '/healthz'], (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(logRequests);
  app.use(createRequestLimiter());
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.get('/api/version', authenticate, (_req, res) => {
    res.json(createResponse({ version: VERSION }));
  });
  app.use('/api/auth/oauth', oauthRouter);
  app.use('/api/auth', createAuthRouter());
  app.use('/api/me', meRouter);
  app.use('/api/users', usersRouter);
  app.use('/api/families', familiesRouter);
  app.use('/api/invites', invitesRouter);
  app.use('/api/export', exportRouter);
  app.use('/api/admin/oauth-providers', oauthAdminRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/avatars', avatarFilesRouter);
  app.use('/api/people', personAvatarRouter);
  app.use('/api/people', peopleRouter);
  app.use('/api/visits', visitsRouter);
  app.use('/api/illnesses', illnessesRouter);
  app.use('/api', attachmentsRouter);
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { message: 'Not found', type: 'NotFoundError', statusCode: 404 } });
  });

  if (process.env.FRONTEND_DIR) {
    serveFrontend(app, path.resolve(process.cwd(), process.env.FRONTEND_DIR));
  }

  app.use(errorHandler);
  return app;
}

function serveFrontend(app: express.Application, dir: string): void {
  // Everything outside /assets keeps its name between builds and must be checked for a new version.
  const revalidate = (res: express.Response) => res.setHeader('Cache-Control', 'no-cache');

  // Vite puts a content hash in these names, so a new build never reuses one.
  const assets = { maxAge: '1y', immutable: true };
  app.use('/assets', express.static(path.join(dir, 'assets'), assets));
  // A browser that kept the page of an older version asks for a main script that is gone. This
  // one makes it load the page again, where a 404 would leave it blank.
  app.get(/^\/assets\/index-[\w-]+\.js$/, (_req, res) => {
    revalidate(res);
    res.sendFile(path.join(dir, 'recover.js'));
  });
  app.use('/assets', express.static(path.join(dir, 'assets'), { ...assets, fallthrough: false }));

  app.use(express.static(dir, { setHeaders: revalidate }));
  app.get('*', (_req, res) => {
    revalidate(res);
    res.sendFile(path.join(dir, 'index.html'));
  });
}
