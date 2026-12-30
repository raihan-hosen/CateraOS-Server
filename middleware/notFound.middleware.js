import { ApiError } from '../utils/ApiError.js';

/** Any request that reaches here has no matching route. */
export const notFound = (req, res, next) => {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
};
