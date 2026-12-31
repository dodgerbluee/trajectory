/**
 * Global error handling middleware
 */

import type { Request, Response, NextFunction } from 'express';
import { logError } from './error-logger.js';

export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public isOperational: boolean = true
  ) {
    super(message);
    this.name = 'AppError';
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message: string, public field?: string) {
    super(400, message);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends AppError {
  constructor(resource: string) {
    super(404, `${resource} not found`);
    this.name = 'NotFoundError';
  }
}

export class ConflictError extends AppError {
  public details?: Record<string, unknown>;
  
  constructor(message: string = 'Resource already exists', details?: Record<string, unknown>, public field?: string) {
    super(409, message);
    this.name = 'ConflictError';
    this.details = details;
  }
}

export class BadRequestError extends AppError {
  constructor(message: string = 'Bad request') {
    super(400, message);
    this.name = 'BadRequestError';
  }
}

export class UnauthorizedError extends AppError {
  constructor(message: string = 'Unauthorized') {
    super(401, message);
    this.name = 'UnauthorizedError';
  }
}

export class ForbiddenError extends AppError {
  constructor(message: string = 'Forbidden') {
    super(403, message);
    this.name = 'ForbiddenError';
  }
}

interface ErrorResponse {
  error: {
    message: string;
    type: string;
    statusCode: number;
    field?: string;
    details?: unknown;
  };
  meta: {
    timestamp: string;
    path?: string;
    method?: string;
  };
}

function createErrorResponse(
  err: Error,
  statusCode: number,
  req?: Request,
  details?: unknown
): ErrorResponse {
  return {
    error: {
      message: err.message,
      type: err.name,
      statusCode,
      ...((err instanceof ValidationError || err instanceof ConflictError) && err.field ? { field: err.field } : {}),
      ...(details ? { details } : {}),
    },
    meta: {
      timestamp: new Date().toISOString(),
      ...(req ? {
        path: req.path,
        method: req.method,
      } : {}),
    },
  };
}

/**
 * Global error handler middleware
 */
export function errorHandler(
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  // Handle known AppErrors
  if (err instanceof AppError) {
    logError(err, req, err.statusCode);
    res.status(err.statusCode).json(createErrorResponse(err, err.statusCode, req));
    return;
  }

  // Handle database errors
  if ('code' in err) {
    const dbError = err as { code: string; detail?: string; constraint?: string };
    
    // Foreign key violation
    if (dbError.code === '23503') {
      const message = 'Referenced resource does not exist';
      logError(err, req, 400);
      res.status(400).json(createErrorResponse(
        new BadRequestError(message),
        400,
        req,
        { constraint: dbError.constraint }
      ));
      return;
    }
    
    // Unique violation
    if (dbError.code === '23505') {
      const message = 'Resource already exists';
      logError(err, req, 409);
      res.status(409).json(createErrorResponse(
        new ConflictError(message),
        409,
        req,
        { constraint: dbError.constraint }
      ));
      return;
    }
    
    // Check constraint violation
    if (dbError.code === '23514') {
      const message = 'Validation failed';
      logError(err, req, 400);
      res.status(400).json(createErrorResponse(
        new ValidationError(message),
        400,
        req,
        { detail: dbError.detail }
      ));
      return;
    }
    
    // A number that does not fit its column, or text that is too long for it
    if (dbError.code === '22003' || dbError.code === '22001') {
      logError(err, req, 400);
      res.status(400).json(createErrorResponse(new ValidationError('A value is too large or too long'), 400, req));
      return;
    }

    // Text the database cannot store, or a date outside the calendar
    if (dbError.code === '22021' || dbError.code === '22007' || dbError.code === '22008') {
      logError(err, req, 400);
      res.status(400).json(createErrorResponse(new ValidationError('A value is not valid'), 400, req));
      return;
    }

    // Not null violation
    if (dbError.code === '23502') {
      const message = 'Required field is missing';
      logError(err, req, 400);
      res.status(400).json(createErrorResponse(
        new ValidationError(message),
        400,
        req
      ));
      return;
    }
  }

  // Errors raised by Express itself, such as malformed JSON or a body that is too large
  const status = (err as { status?: unknown }).status;
  if (typeof status === 'number' && status >= 400 && status < 500) {
    const message = err instanceof SyntaxError ? 'Invalid JSON in request body' : err.message;
    logError(err, req, status);
    res.status(status).json(createErrorResponse(new AppError(status, message), status, req));
    return;
  }

  // Unknown/unexpected errors
  logError(err, req, 500);
  
  // Don't expose internal error details in production
  const message = process.env.NODE_ENV === 'production'
    ? 'Internal server error'
    : err.message;
  
  res.status(500).json(createErrorResponse(
    new AppError(500, message, false),
    500,
    req
  ));
}

/**
 * Async route handler wrapper
 * Catches async errors and passes them to error handler
 */
export function asyncHandler<T>(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<T>
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
