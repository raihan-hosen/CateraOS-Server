/**
 * Wraps an async route handler so a rejected promise is forwarded to the
 * central error handler instead of becoming an uncaught exception.
 *
 *   router.get('/', asyncHandler(async (req, res) => { ... }))
 */
export const asyncHandler = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
