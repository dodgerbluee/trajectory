/**
 * Logging, to the console and to the admin logs page. The level is set there too.
 */

import type { Request } from 'express';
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

/**
 * Log a failed request. Bodies and query strings are left out: they hold health data
 * and credentials. A 4xx is the client's mistake and only a warning.
 */
export function logError(error: Error, req: Request, statusCode: number): void {
  const level = statusCode >= 500 ? LogLevel.ERROR : LogLevel.WARN;
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level,
    message: error.message,
    error: { name: error.name, message: error.message, stack: level === LogLevel.ERROR ? error.stack : undefined, statusCode },
    request: { method: req.method, path: req.path, ip: req.ip },
  };
  if (process.env.NODE_ENV !== 'test' && shouldLog(level)) {
    console.error(`${entry.timestamp} ${level} ${req.method} ${req.path} ${statusCode}: ${entry.error?.stack ?? error.message}`);
    pushToBuffer(entry);
  }
}

/**
 * Log an API request to the buffer (INFO level). Use in request middleware so admin logs show activity.
 * Only call for routes you want to appear (e.g. /api/*, /health) to avoid flooding the buffer.
 */
export function logRequest(req: Request): void {
  const message = `${req.method} ${req.path}`;
  const entry: LogEntry = {
    timestamp: new Date().toISOString(),
    level: LogLevel.INFO,
    message,
    request: {
      method: req.method,
      path: req.path,
      ip: req.ip,
    },
  };

  if (process.env.NODE_ENV !== 'test' && shouldLog(LogLevel.INFO)) {
    pushToBuffer(entry);
  }
}
