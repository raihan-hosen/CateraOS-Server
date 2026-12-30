import { ZodError } from 'zod';
import { ApiError } from '../utils/ApiError.js';

/**
 * Central error handler — the last middleware in the chain.
 * Every error leaves the API as { success: false, message, errors }.
 */
export const errorHandler = (err, req, res, next) => {
  // If headers were already sent (e.g. a stream broke), delegate upward.
  if (res.headersSent) return next(err);

  let statusCode = err.statusCode ?? err.status ?? 500;
  let message = err.message || 'Something went wrong';
  let errors = err.errors ?? null;

  if (err instanceof ZodError) {
    statusCode = 400;
    message = 'Validation failed';
    errors = err.issues.map((issue) => ({
      field: issue.path.join('.'),
      message: issue.message,
    }));
  } else if (err.type === 'entity.parse.failed') {
    statusCode = 400;
    message = 'Invalid JSON body';
    errors = null;
  } else if (err.type === 'entity.too.large') {
    statusCode = 413;
    message = 'Request body too large';
    errors = null;
  } else if (!(err instanceof ApiError)) {
    // Unknown bug → hide internals, log for the team.
    statusCode = 500;
    message = 'Internal server error';
    errors = null;
    console.error(`[ERROR] ${req.method} ${req.originalUrl}`, err);
  }

  res.status(statusCode).json({ success: false, message, errors });
};
