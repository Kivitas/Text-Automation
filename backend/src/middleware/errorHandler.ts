import { Request, Response, NextFunction, RequestHandler } from 'express';
import { logger } from '../utils/logger';

/**
 * Extracts a descriptive string from any error type (safe unknown narrowing).
 */
export function formatError(err: unknown): string {
  if (err instanceof Error) {
    return err.message;
  }
  if (typeof err === 'string') {
    return err;
  }
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message: unknown }).message);
  }
  return String(err);
}

/**
 * Wraps async route handlers and passes rejections to next(err).
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

/**
 * Central Express error handler.
 * In production, hides internal messages for 5xx errors and returns a generic message,
 * while logging complete error details.
 */
export function globalErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (res.headersSent) {
    return next(err);
  }

  const malformedJson = err && typeof err === 'object' &&
    'type' in err && err.type === 'entity.parse.failed';
  const message = malformedJson ? 'Malformed JSON request body.' : formatError(err);
  const status =
    err && typeof err === 'object' && ('statusCode' in err || 'status' in err)
      ? Number((err as Record<string, unknown>).statusCode || (err as Record<string, unknown>).status)
      : 500;

  const validStatus = !isNaN(status) && status >= 400 && status < 600 ? status : 500;

  logger.error(`[HTTP Exception] ${req.method} ${req.originalUrl || req.url}: ${message}`, {
    status: validStatus,
    stack: !malformedJson && err instanceof Error ? err.stack : undefined,
  });

  const isProduction = process.env.NODE_ENV === 'production';
  const responseError =
    validStatus >= 500 && isProduction
      ? 'Internal server error'
      : (message || 'Internal server error');

  res.status(validStatus).json({
    success: false,
    error: responseError,
  });
}
