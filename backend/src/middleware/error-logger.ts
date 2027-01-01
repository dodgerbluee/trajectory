/**
 * Logging, to the console and to the admin logs page. The level is set there too.
 */

import type { Request, RequestHandler } from 'express';
import { getRuntimeLogLevel } from '../features/admin/service/admin-config.js';

/**
 * Log levels (priority: error < warn < info < debug)
 */
export enum LogLevel {
  ERROR = 'ERROR',
  WARN = 'WARN',
  INFO = 'INFO',
  DEBUG = 'DEBUG',
}

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  [LogLevel.ERROR]: 0,
  [LogLevel.WARN]: 1,
  [LogLevel.INFO]: 2,
  [LogLevel.DEBUG]: 3,
};

function getConfiguredLevel(): LogLevel {
  const v = getRuntimeLogLevel().toUpperCase();
  if (v in LEVEL_PRIORITY) return v as LogLevel;
  return LogLevel.INFO;
}

/** In-memory log buffer for the admin logs page. */
const MAX_LOG_BUFFER = 2000;
const logBuffer: LogEntry[] = [];

function pushToBuffer(entry: LogEntry): void {
  logBuffer.push(entry);
  if (logBuffer.length > MAX_LOG_BUFFER) {
    logBuffer.shift();
  }
}

function shouldLog(level: LogLevel): boolean {
  const configured = getConfiguredLevel();
  return LEVEL_PRIORITY[level] <= LEVEL_PRIORITY[configured];
}

/**
 * Log entry structure (exported for admin API).
 */
export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
  /** Who was signed in, or just did. */
  user?: string;
  error?: {
    name: string;
    message: string;
    stack?: string;
    statusCode?: number;
  };
  request?: {
    method: string;
    path: string;
    ip?: string;
  };
}

/**
 * Get recent log entries for admin. Filter by level(s), paginate.
 */
export function getLogBuffer(options: {
  levels?: LogLevel[];
  limit?: number;
  offset?: number;
}): { entries: LogEntry[]; total: number } {
  const { levels, limit = 100, offset = 0 } = options;
  let slice = [...logBuffer].reverse();
  if (levels && levels.length > 0) {
    const set = new Set(levels);
    slice = slice.filter((e) => set.has(e.level));
  }
  const total = slice.length;
  slice = slice.slice(offset, offset + limit);
  return { entries: slice, total };
}

/** Lines from anything a person typed must not look like lines of our own. */
const oneLine = (text: string) => text.replace(/\p{Cc}+/gu, ' ');

function record(level: LogLevel, message: string, details: Pick<LogEntry, 'user' | 'error' | 'request'> = {}): void {
  if (process.env.NODE_ENV === 'test' || !shouldLog(level)) return;
  const entry: LogEntry = { timestamp: new Date().toISOString(), level, message: oneLine(message), ...details };
  const print = level === LogLevel.ERROR ? console.error : level === LogLevel.WARN ? console.warn : console.log;
  print(`${entry.timestamp} ${level} ${entry.message}${details.error?.stack ? `\n${details.error.stack}` : ''}`);
  pushToBuffer(entry);
}

/** For what happens outside a failed request. Never pass what people typed, medical data or secrets. */
export const log = {
  info: (message: string) => record(LogLevel.INFO, message),
  warn: (message: string) => record(LogLevel.WARN, message),
  error: (message: string) => record(LogLevel.ERROR, message),
};

/** Set once something was logged about a request, so that it does not show up twice. */
const LOGGED = 'logged';

/** Inside a router `req.path` lacks the start. The query string is left out. */
const pathOf = (req: Request): string => req.originalUrl.split('?')[0];
const about = (req: Request): LogEntry['request'] => ({ method: req.method, path: pathOf(req), ip: req.ip });
const userOf = (req: Request): string | undefined => (req as Request & { username?: string }).username;

/**
 * Log a failed request. Bodies and query strings are left out: they hold health data
 * and credentials. A 4xx is the client's mistake and only a warning.
 */
export function logError(error: Error, req: Request, statusCode: number): void {
  const level = statusCode >= 500 ? LogLevel.ERROR : LogLevel.WARN;
  const user = userOf(req);
  if (req.res) req.res.locals[LOGGED] = true;
  record(level, `${user ? `${user}: ` : ''}${req.method} ${pathOf(req)} (${statusCode}): ${error.message}`, {
    user,
    error: { name: error.name, message: error.message, stack: level === LogLevel.ERROR ? error.stack : undefined, statusCode },
    request: about(req),
  });
}

/** Someone signed in, or something else that says more than the request's address does. */
export function logAction(req: Request, user: string, did: string): void {
  if (req.res) req.res.locals[LOGGED] = true;
  record(LogLevel.INFO, `${user} ${did}`, { user, request: about(req) });
}

/** Renewing a session happens by itself, all day. */
const ROUTINE = new Set(['/api/auth/refresh']);

/** Logs each request once it is answered: changes always, and reading only with debug messages on. */
export const logRequests: RequestHandler = (req, res, next) => {
  const path = pathOf(req);
  // The Logs page asks for these every other second
  if (path.startsWith('/api') && path !== '/api/admin/logs') {
    res.on('finish', () => {
      if (res.locals[LOGGED]) return;
      const user = userOf(req);
      const reads = req.method === 'GET' || req.method === 'HEAD' || ROUTINE.has(path);
      const level = res.statusCode >= 400 ? LogLevel.WARN : reads ? LogLevel.DEBUG : LogLevel.INFO;
      record(level, `${user ? `${user}: ` : ''}${req.method} ${path} (${res.statusCode})`, { user, request: about(req) });
    });
  }
  next();
};
