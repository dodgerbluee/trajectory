/**
 * Rate limits: a generous one for every request, and a strict one for endpoints
 * that can be used to guess a password or a code.
 *
 * For the strict one, failed attempts are counted per address and account, so one person's typos do
 * not lock out everyone behind the same router or proxy. A higher limit per
 * address catches someone trying many accounts.
 */

import rateLimit, { type Options } from 'express-rate-limit';
import type { Request } from 'express';
import { AppError } from './error-handler.js';

const WINDOW_MINUTES = 15;

function limiter(options: Partial<Options>) {
  return rateLimit({
    windowMs: WINDOW_MINUTES * 60 * 1000,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    handler: (_req, _res, next) => {
      next(new AppError(429, `Too many attempts. Try again in ${WINDOW_MINUTES} minutes.`));
    },
    ...options,
  });
}

/** Far above what a household needs, but it stops a script from keeping the server busy. */
export function createRequestLimiter() {
  return rateLimit({
    windowMs: 60 * 1000,
    max: 1000,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new AppError(429, 'Too many requests. Try again in a minute.'));
    },
  });
}

function account(req: Request): string {
  const body = req.body as { username?: unknown } | undefined;
  return typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
}

/** Express also matches /LOGIN and /login/, which must not each get their own attempts. */
function route(req: Request): string {
  return req.path.toLowerCase().replace(/\/+$/, '');
}

export function createAuthLimiters() {
  return [
    limiter({ max: 50 }),
    limiter({ max: 5, keyGenerator: (req) => `${req.ip}|${route(req)}|${account(req)}` }),
  ];
}
